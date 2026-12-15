import { createServer } from 'node:http';
import { AccountPool } from './pool.js';
import { UpstreamError, callUpstream } from './upstream.js';
import { redact } from './logger.js';
import { renderDashboard } from './dashboard.js';

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const VERSION = '0.1.0';

function openAiError(status, message, type = 'server_error', code = null) {
  return { error: { message, type, code, param: null } };
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function unauthorized(res) {
  return sendJson(res, 401, openAiError(401, 'Invalid or missing bearer token', 'authentication_error'));
}

function authorized(req, config) {
  if (!config.server.token) return true;
  const auth = req.headers.authorization ?? '';
  return auth === `Bearer ${config.server.token}` || req.headers['x-admin-token'] === config.server.token;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error('Request body too large');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!chunks.length) {
    const error = new Error('Empty request body');
    error.status = 400;
    throw error;
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function estimateTokens(payload) {
  return Math.max(1, Math.ceil(JSON.stringify(payload.messages ?? []).length / 4));
}

function sendResult(res, result, logger) {
  if (result.stream) {
    res.writeHead(result.status, {
      'content-type': result.headers?.['content-type'] ?? 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
      'x-relay-account': result.meta?.account ?? '',
      'x-relay-rescued': String(Boolean(result.meta?.rescued)),
    });
    const reader = result.stream.getReader();
    (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
        result.onComplete?.();
      } catch (error) {
        logger?.warn('upstream stream interrupted', { account: result.meta?.account, error: error.message });
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ error: { message: 'Upstream stream interrupted', type: 'server_error' } })}\n\n`);
        }
      } finally {
        if (!res.writableEnded) res.end();
      }
    })();
    return;
  }

  sendJson(res, result.status, result.body, {
    'x-relay-account': result.meta?.account ?? '',
    'x-relay-rescued': String(Boolean(result.meta?.rescued)),
    ...(result.replayed ? { 'x-relay-replay': String(result.replayCount ?? 1) } : {}),
  });
}

export function createRelayServer(context) {
  const { config, pool, router, ledger, metrics, idem, logger } = context;
  let current = config;

  async function attemptRelay(req, payload, route, tokens) {
    const model = payload.model;
    const isStream = Boolean(payload.stream);
    const attempts = Math.min(current.relay.maxAttempts, route.candidates.length);
    const exclude = new Set();
    let lastError = null;

    if (!attempts) {
      return {
        status: 503,
        body: openAiError(503, `No upstream candidate is configured for model "${model}"`),
        meta: { failed: true },
      };
    }

    for (let attempt = 0; attempt < attempts; attempt++) {
      const picked = router.select(model, { tokens, exclude });
      if (!picked) break;
      exclude.add(picked.accountId);

      const accountId = picked.accountId;
      const started = Date.now();
      try {
        const upstream = await callUpstream({
          account: picked.state.config,
          payload: { ...payload, model: picked.model },
          timeoutMs: current.relay.timeoutMs,
          stream: isStream,
          fetchImpl: context.fetchImpl,
        });
        const latencyMs = Date.now() - started;
        pool.noteHeaders(accountId, upstream.headers);
        pool.recordResult(accountId, { ok: true, latencyMs });
        const rescued = attempt > 0;
        if (rescued) metrics.incRescue();

        const meta = { account: accountId, model: picked.model, rescued, latencyMs };

        if (isStream) {
          return {
            status: 200,
            headers: { 'content-type': upstream.headers.get('content-type') ?? 'text/event-stream' },
            stream: upstream.stream,
            meta,
            onComplete: () => {
              ledger.record({ account: accountId, model: picked.model, success: true, rescued, latencyMs });
              metrics.incRequest(accountId, picked.model, 'success');
              metrics.observeLatency(latencyMs);
            },
          };
        }

        let body;
        try {
          body = JSON.parse(upstream.text);
        } catch {
          body = { raw: upstream.text.slice(0, 2000) };
        }
        const usage = body?.usage ?? {};
        const promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
        const completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);

        ledger.record({
          account: accountId,
          model: picked.model,
          success: true,
          rescued,
          latencyMs,
          promptTokens,
          completionTokens,
        });
        metrics.incRequest(accountId, picked.model, 'success');
        metrics.observeLatency(latencyMs);
        metrics.addTokens(promptTokens, completionTokens);
        logger.info('relay success', { account: accountId, model: picked.model, latencyMs, rescued });
        return { status: 200, body, meta };
      } catch (error) {
        const latencyMs = Date.now() - started;
        const kind = AccountPool.classifyError(error);
        const detail = error instanceof UpstreamError ? error.body : error.message;
        pool.recordResult(accountId, { ok: false, latencyMs, errorKind: kind, error: detail });
        ledger.record({ account: accountId, model: picked.model, success: false, latencyMs, error: kind });
        metrics.incRequest(accountId, picked.model, 'failure');
        metrics.observeLatency(latencyMs);
        logger.warn('upstream attempt failed', {
          account: accountId,
          model: picked.model,
          kind,
          status: error.status ?? 0,
          attempt: attempt + 1,
        });
        lastError = error;
      }
    }

    const status = lastError?.status === 401 || lastError?.status === 403 ? 401 : 503;
    const message = lastError
      ? `All ${attempts} upstream attempt(s) failed. Last error: ${lastError.message}`
      : 'No healthy account available (all candidates are cooling down or out of quota)';
    return { status, body: openAiError(status, message), meta: { failed: true, account: '', rescued: false } };
  }

  const server = createServer(async (req, res) => {
    let pathname = '/';
    let url = new URL('/', 'http://localhost');
    try {
      url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      pathname = url.pathname;

      if (pathname === '/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, service: 'quota-relay', version: VERSION, uptimeMs: Date.now() - metrics.started });
      }

      const queryToken = url.searchParams.get('token') ?? '';
      const queryAuthorized = Boolean(current.server.token && queryToken === current.server.token);
      if (!queryAuthorized && !authorized(req, current)) return unauthorized(res);

      if (pathname === '/dashboard' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(renderDashboard({
          token: current.server.token ? queryToken : '',
          version: VERSION,
        }));
      }

      if (pathname === '/v1/models' && req.method === 'GET') {
        return sendJson(res, 200, router.toOpenAIModels());
      }

      if (pathname === '/v1/chat/completions' && req.method === 'POST') {
        const payload = await readJson(req);
        if (!payload.model || typeof payload.model !== 'string') {
          return sendJson(res, 400, openAiError(400, '`model` is required', 'invalid_request_error'));
        }
        const route = router.resolve(payload.model);
        if (!route) {
          return sendJson(res, 404, openAiError(404, `Unknown model "${payload.model}"`, 'invalid_request_error'));
        }

        const tokens = estimateTokens(payload);
        const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : '';

        if (payload.stream) {
          return sendResult(res, await attemptRelay(req, payload, route, tokens), logger);
        }

        const result = await idem.run(idemKey, () => attemptRelay(req, payload, route, tokens));
        if (result.replayed) metrics.incReplay();
        return sendResult(res, result, logger);
      }

      if (pathname === '/stats' && req.method === 'GET') {
        return sendJson(res, 200, { ledger: ledger.summary(), accounts: pool.snapshot(), idempotentEntries: idem.size });
      }

      if (pathname === '/admin/status' && req.method === 'GET') {
        return sendJson(res, 200, {
          service: 'quota-relay',
          version: VERSION,
          uptimeMs: Date.now() - metrics.started,
          server: { host: current.server.host, port: current.server.port, tokenConfigured: Boolean(current.server.token) },
          relay: current.relay,
          health: pool.snapshot(),
          models: router.list().map((route) => ({ name: route.name, strategy: route.strategy, candidates: route.candidates.length })),
          accounts: current.accounts.map((account) => ({
            id: account.id,
            name: account.name ?? account.id,
            baseUrl: account.baseUrl,
            apiKey: redact(account.apiKey),
            models: account.models ?? [],
            priority: account.priority ?? 0,
            costMultiplier: account.costMultiplier ?? 1,
            limits: account.limits ?? {},
          })),
        });
      }

      if (pathname === '/metrics' && req.method === 'GET') {
        metrics.setHealth(pool.snapshot());
        res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
        return res.end(metrics.render());
      }

      return sendJson(res, 404, openAiError(404, 'Not found', 'invalid_request_error'));
    } catch (error) {
      logger.error('request failed', { pathname, error: error.message, status: error.status ?? 500 });
      if (res.headersSent) return res.end();
      const status = error.status ?? (error instanceof SyntaxError ? 400 : 500);
      return sendJson(res, status, openAiError(status, error.message));
    }
  });

  function updateConfig(next) {
    current = next;
    pool.replaceAccounts(next.accounts);
    router.update(next);
    logger.info('configuration reloaded', { accounts: next.accounts.length, models: router.list().length });
  }

  return { server, updateConfig, getConfig: () => current };
}
