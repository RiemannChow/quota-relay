import { validateConfig } from './config.js';
import { buildModelRoutes } from './model-routes.js';
import { AccountPool } from './pool.js';
import { callUpstream } from './upstream.js';
import { Metrics } from './metrics.js';
import { renderDashboard } from './dashboard.js';
import { redact } from './logger.js';
import { WorkerState } from './worker-state.js';

const VERSION = '0.1.0-worker';
const MAX_BODY = 10 * 1024 * 1024;

function openAiError(status, message, type = 'server_error') {
  return { error: { message, type, code: null, param: null } };
}

function json(payload, status = 200, headers = {}) {
  const body = JSON.stringify(payload);
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': String(body.length), ...headers },
  });
}

function unauthorized() {
  return json(openAiError(401, 'Invalid or missing bearer token', 'authentication_error'), 401);
}

function authorize(request, config, url) {
  if (!config.server.token) return true;
  const header = request.headers.get('authorization') ?? '';
  const adminToken = request.headers.get('x-admin-token') ?? '';
  const query = url.searchParams.get('token') ?? '';
  return header === `Bearer ${config.server.token}`
    || adminToken === config.server.token
    || query === config.server.token;
}

function loadConfig(env) {
  if (!env.RELAY_CONFIG) throw new Error('RELAY_CONFIG secret is not set');
  const config = JSON.parse(env.RELAY_CONFIG);
  config.server = { host: '127.0.0.1', port: 8787, token: '', ...config.server };
  config.relay = {
    strategy: 'adaptive',
    cooldownMs: 60_000,
    maxCooldownMs: 600_000,
    maxAttempts: 3,
    timeoutMs: 120_000,
    reserveRatio: 0.02,
    ...config.relay,
  };
  config.accounts ??= [];
  config.models ??= [];
  const errors = validateConfig(config);
  if (errors.length) throw new Error(`Invalid RELAY_CONFIG: ${errors.join('; ')}`);
  return config;
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) {
    const error = new Error('Request body too large');
    error.status = 413;
    throw error;
  }
  if (!text) {
    const error = new Error('Empty request body');
    error.status = 400;
    throw error;
  }
  return JSON.parse(text);
}

export default {
  fetch(request, env) {
    return env.RELAY_GATEWAY.getByName('default').fetch(request);
  },
};

export class RelayGateway {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.state = new WorkerState(env.QUOTA_RELAY_KV, ctx.storage.kv);
    this.config = loadConfig(env);
    this.routes = buildModelRoutes(this.config);
    this.ready = ctx.blockConcurrencyWhile(() => this.state.init(this.config));
  }

  async fetch(request) {
    const { ctx, state, config, routes } = this;
    const url = new URL(request.url);
    try {
      const metrics = new Metrics();
      const pool = await this.ready;

      if (url.pathname === '/health' && request.method === 'GET') {
        return json({ ok: true, service: 'quota-relay', version: VERSION, runtime: 'cloudflare-workers' });
      }
      if (url.pathname === '/' && request.method === 'GET') {
        const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>Quota Relay</title>
<style>body{font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:720px;margin:60px auto;padding:0 20px;color:#222}
code{background:#f4f4f4;padding:2px 6px;border-radius:4px}h1{margin-bottom:8px}li{margin:6px 0}</style></head><body>
<h1>Quota Relay</h1><p>OpenAI-compatible multi-account gateway · Cloudflare Workers · ${VERSION}</p>
<p>This endpoint is protected by <code>server.token</code>. Add it as <code>Authorization: Bearer &lt;token&gt;</code> or <code>?token=&lt;token&gt;</code>.</p>
<ul><li><a href="/health">/health</a> — public liveness probe</li>
<li><code>/dashboard?token=&lt;token&gt;</code> — web dashboard</li>
<li><code>/v1/models</code>, <code>/v1/chat/completions</code> — OpenAI-compatible API</li>
<li><code>/stats</code>, <code>/admin/status</code>, <code>/metrics</code> — operations endpoints</li></ul>
</body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (!authorize(request, config, url)) return unauthorized();

      if (url.pathname === '/dashboard' && request.method === 'GET') {
        return new Response(renderDashboard({ token: config.server.token ? url.searchParams.get('token') ?? '' : '', version: VERSION }), {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }

      if (url.pathname === '/v1/models' && request.method === 'GET') {
        return json({
          object: 'list',
          data: [...routes.values()].map((route) => ({
            id: route.name,
            object: 'model',
            created: 0,
            owned_by: 'quota-relay',
            candidates: route.candidates.length,
          })),
        });
      }

      if (url.pathname === '/v1/chat/completions' && request.method === 'POST') {
        const payload = await readJson(request);
        if (!payload.model || typeof payload.model !== 'string') {
          return json(openAiError(400, '`model` is required', 'invalid_request_error'), 400);
        }
        const route = routes.get(payload.model);
        if (!route?.candidates.length) {
          return json(openAiError(404, `Unknown model "${payload.model}"`, 'invalid_request_error'), 404);
        }

        const idemKey = request.headers.get('idempotency-key') ?? '';
        if (idemKey && !payload.stream) {
          const cached = await state.getIdempotent(idemKey);
          if (cached) {
            return json(cached.body ?? cached, cached.status ?? 200, { 'x-relay-replay': '1', ...(cached.headers ?? {}) });
          }
        }

        const tokens = Math.max(1, Math.ceil(JSON.stringify(payload.messages ?? []).length / 4));
        const attempts = Math.min(config.relay.maxAttempts, route.candidates.length);
        const exclude = new Set();
        let lastError = null;

        for (let attempt = 0; attempt < attempts; attempt++) {
          const picked = pool.select(route.candidates, route.strategy ?? config.relay.strategy, {
            tokens,
            exclude,
          });
          if (!picked) break;
          // Reserve capacity before the first await so overlapping requests see it.
          state.persistState();
          exclude.add(picked.accountId);
          const started = Date.now();

          try {
            const upstream = await callUpstream({
              account: picked.state.config,
              payload: { ...payload, model: picked.model },
              timeoutMs: config.relay.timeoutMs,
              stream: Boolean(payload.stream),
            });
            const latencyMs = Date.now() - started;
            pool.noteHeaders(picked.accountId, upstream.headers);
            pool.recordResult(picked.accountId, { ok: true, latencyMs });
            metrics.incRequest(picked.accountId, picked.model, 'success');
            metrics.observeLatency(latencyMs);
            state.persistState();

            if (payload.stream) {
              ctx.waitUntil(state.recordLedger({
                account: picked.accountId,
                model: picked.model,
                success: true,
                rescued: attempt > 0,
                latencyMs,
              }));
              if (attempt > 0) metrics.incRescue();
              return new Response(upstream.stream, {
                status: 200,
                headers: {
                  'content-type': upstream.headers.get('content-type') ?? 'text/event-stream',
                  'x-relay-account': picked.accountId,
                  'x-relay-rescued': String(attempt > 0),
                },
              });
            }

            const body = JSON.parse(upstream.text);
            const usage = body?.usage ?? {};
            const promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
            const completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
            const ledgerEntry = {
              account: picked.accountId,
              model: picked.model,
              success: true,
              rescued: attempt > 0,
              latencyMs,
              promptTokens,
              completionTokens,
            };
            ctx.waitUntil(state.recordLedger(ledgerEntry));
            metrics.addTokens(promptTokens, completionTokens);
            if (attempt > 0) metrics.incRescue();

            const response = json(body, 200, {
              'x-relay-account': picked.accountId,
              'x-relay-rescued': String(attempt > 0),
            });
            if (idemKey) ctx.waitUntil(state.setIdempotent(idemKey, { status: 200, body }));
            return response;
          } catch (error) {
            const latencyMs = Date.now() - started;
            const kind = AccountPool.classifyError(error);
            pool.recordResult(picked.accountId, { ok: false, latencyMs, errorKind: kind, error: error.body });
            metrics.incRequest(picked.accountId, picked.model, 'failure');
            state.persistState();
            ctx.waitUntil(state.recordLedger({
              account: picked.accountId,
              model: picked.model,
              success: false,
              latencyMs,
              error: kind,
            }));
            lastError = error;
          }
        }

        const status = lastError?.status === 401 || lastError?.status === 403 ? 401 : 503;
        const message = lastError
          ? `All ${attempts} upstream attempt(s) failed. Last error: ${lastError.message}`
          : 'No healthy account available';
        return json(openAiError(status, message), status);
      }

      if (url.pathname === '/stats' && request.method === 'GET') {
        return json({ ledger: await state.getLedgerSummary(), accounts: pool.snapshot() });
      }

      if (url.pathname === '/admin/status' && request.method === 'GET') {
        return json({
          service: 'quota-relay',
          version: VERSION,
          runtime: 'cloudflare-workers',
          health: pool.snapshot(),
          models: [...routes.values()].map((route) => ({ name: route.name, strategy: route.strategy, candidates: route.candidates.length })),
          accounts: config.accounts.map((account) => ({
            id: account.id,
            name: account.name ?? account.id,
            baseUrl: account.baseUrl,
            apiKey: redact(account.apiKey),
            models: account.models ?? [],
            priority: account.priority ?? 0,
            costMultiplier: account.costMultiplier ?? 1,
          })),
        });
      }

      if (url.pathname === '/metrics' && request.method === 'GET') {
        metrics.setHealth(pool.snapshot());
        return new Response(metrics.render(), { headers: { 'content-type': 'text/plain; version=0.0.4' } });
      }

      return json(openAiError(404, 'Not found', 'invalid_request_error'), 404);
    } catch (error) {
      return json(openAiError(error.status ?? 500, error.message), error.status ?? 500);
    }
  }
}
