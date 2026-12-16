import { validateConfig, applyRelayDefaults } from './config-schema.js';
import { Router } from './router.js';
import { relayChat, relayHeaders } from './relay-engine.js';
import { IdempotencyStore } from './idempotency.js';
import { Metrics } from './metrics.js';
import { renderDashboard, renderDashboardLogin } from './dashboard.js';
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
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

function unauthorized() {
  return json(openAiError(401, 'Invalid or missing bearer token', 'authentication_error'), 401);
}

const dashboardHeaders = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

async function dashboard(request, config, url) {
  const submitted = request.method === 'POST';
  let token = url.searchParams.get('token') ?? '';
  if (submitted) {
    const type = request.headers.get('content-type')?.split(';')[0];
    if (type !== 'application/x-www-form-urlencoded') return unauthorized();
    const size = Number(request.headers.get('content-length'));
    if (!size || size > 16384) return unauthorized();
    token = (await request.formData()).get('token');
  }
  const expected = config.server.token;
  if (expected && !(submitted ? token === expected : authorize(request, config, url))) {
    if (!request.headers.get('accept')?.includes('text/html')) return unauthorized();
    return new Response(renderDashboardLogin(submitted || Boolean(token)), {
      status: 401, headers: dashboardHeaders,
    });
  }
  return new Response(renderDashboard({
    token: expected && token === expected ? token : '', version: VERSION,
  }), { headers: dashboardHeaders });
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
  applyRelayDefaults(config);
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

export class GatewayHandler {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.state = new WorkerState(env.QUOTA_RELAY_KV, ctx.storage.kv);
    this.config = loadConfig(env);
    this.metrics = new Metrics(ctx.storage.kv.get('metrics:v1'));
    this.idem = new IdempotencyStore(300_000, {
      get: (key) => this.state.getIdempotent(key),
      set: (key, value, ttl) => ctx.waitUntil(this.state.setIdempotent(key, value, ttl)),
    });
  }

  async initRouter() {
    try {
      return new Router(this.config, await this.state.init(this.config));
    } catch (error) {
      this.ready = undefined;
      throw error;
    }
  }

  async fetch(request) {
    const { ctx, state, config, idem, metrics } = this;
    const url = new URL(request.url);
    try {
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
<li><a href="/dashboard">/dashboard</a> — web dashboard</li>
<li><code>/v1/models</code>, <code>/v1/chat/completions</code> — OpenAI-compatible API</li>
<li><code>/stats</code>, <code>/admin/status</code>, <code>/metrics</code> — operations endpoints</li></ul>
</body></html>`;
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      if (url.pathname === '/dashboard' && ['GET', 'POST'].includes(request.method)) {
        return await dashboard(request, config, url);
      }
      if (!authorize(request, config, url)) return unauthorized();

      // The shell and authentication never depend on a KV read. Concurrent
      // data requests await one initialization of the shared scheduler.
      const router = await (this.ready ??= this.initRouter());
      const pool = router.pool;

      if (url.pathname === '/v1/models' && request.method === 'GET') {
        return json(router.toOpenAIModels());
      }

      if (url.pathname === '/v1/chat/completions' && request.method === 'POST') {
        const payload = await readJson(request);
        const result = await relayChat({
          config, router, pool, metrics, idem,
          ledger: { record: (entry) => state.recordLedger(entry, ctx) },
          persistState: () => state.persistState(),
          persistMetrics: () => ctx.storage.kv.put('metrics:v1', metrics.counters()),
        }, payload, request.headers.get('idempotency-key'));
        const headers = relayHeaders(result);
        if (!result.stream) return json(result.body, result.status, headers);
        return new Response(result.stream, {
          status: result.status,
          headers: { ...headers, ...result.headers, 'cache-control': 'no-cache' },
        });
      }

      if (url.pathname === '/stats' && request.method === 'GET') {
        return json({ ledger: await state.getLedgerSummary(), accounts: pool.snapshot() });
      }

      if (url.pathname === '/admin/status' && request.method === 'GET') {
        return json({
          service: 'quota-relay',
          version: VERSION,
          runtime: 'cloudflare-workers',
          uptimeMs: Date.now() - metrics.started,
          server: { tokenConfigured: Boolean(config.server.token) },
          health: pool.snapshot(),
          models: router.list().map((route) => ({ name: route.name, strategy: route.strategy, candidates: route.candidates.length })),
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
      const status = error.status ?? (error instanceof SyntaxError ? 400 : 500);
      return json(openAiError(status, error.message), status);
    }
  }
}
