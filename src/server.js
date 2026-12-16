import { createServer } from 'node:http';
import { relayChat, relayHeaders } from './relay-engine.js';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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

async function sendResult(res, result) {
  const headers = relayHeaders(result);
  if (!result.stream) return sendJson(res, result.status, result.body, headers);
  res.writeHead(result.status, { ...headers, ...result.headers, 'cache-control': 'no-cache' });
  await pipeline(Readable.fromWeb(result.stream), res);
}

export function createRelayServer(context) {
  const { config, pool, router, ledger, metrics, idem, logger } = context;
  let current = config;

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
        const key = req.headers['idempotency-key'] ?? '';
        const result = await relayChat({ ...context, config: current }, payload, key);
        await sendResult(res, result);
        return;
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
    Object.assign(pool.options, next.relay);
    pool.replaceAccounts(next.accounts);
    router.update(next);
    logger.info('configuration reloaded', { accounts: next.accounts.length, models: router.list().length });
  }

  return { server, updateConfig, getConfig: () => current };
}
