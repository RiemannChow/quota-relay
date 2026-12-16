import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AccountPool } from '../src/pool.js';
import { Router } from '../src/router.js';
import { Ledger } from '../src/ledger.js';
import { Metrics } from '../src/metrics.js';
import { IdempotencyStore } from '../src/idempotency.js';
import { createLogger } from '../src/logger.js';
import { createRelayServer } from '../src/server.js';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function rateLimitedUpstream() {
  return createServer((req, res) => {
    res.writeHead(429, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'rate limited' } }));
  });
}

function healthyUpstream(counter, { stream = false } = {}) {
  return createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      counter.count++;
      const payload = JSON.parse(raw);
      if (stream) {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`data: ${JSON.stringify({ id: 'chunk-1', model: payload.model })}\n\n`);
        setTimeout(() => {
          res.write(`data: ${JSON.stringify({ id: 'chunk-2' })}\n\n`);
          if (payload.stream_options?.include_usage) {
            res.write('data: {"usage":{"prompt_tokens":5,"completion_tokens":7}}\n\n');
          }
          res.end('data: [DONE]\n\n');
        }, 10);
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json', 'x-ratelimit-remaining-requests': '42' });
      res.end(JSON.stringify({ id: 'ok', model: payload.model, usage: { prompt_tokens: 5, completion_tokens: 7 } }));
    });
  });
}

async function startRelay({ portA, portB, stream = false, token = '' }) {
  const counter = { count: 0 };
  const upstreamA = rateLimitedUpstream();
  const upstreamB = healthyUpstream(counter, { stream });
  const portUpA = await listen(upstreamA);
  const portUpB = await listen(upstreamB);

  const config = {
    server: { host: '127.0.0.1', port: 0, token },
    dataDir: mkdtempSync(join(tmpdir(), 'qr-server-')),
    relay: { strategy: 'priority', cooldownMs: 1000, maxCooldownMs: 5000, maxAttempts: 2, timeoutMs: 5000 },
    accounts: [
      { id: 'a', baseUrl: `http://127.0.0.1:${portUpA}/v1`, apiKey: 'key-a', priority: 100, models: ['m'] },
      { id: 'b', baseUrl: `http://127.0.0.1:${portUpB}/v1`, apiKey: 'key-b', priority: 10, models: ['m'] },
    ],
    models: [{ name: 'auto', strategy: 'priority', candidates: [{ accountId: 'a', model: 'm' }, { accountId: 'b', model: 'm' }] }],
  };

  const logger = createLogger('error');
  const pool = new AccountPool(config.accounts, config.relay);
  const router = new Router(config, pool);
  const relay = createRelayServer({
    config,
    pool,
    router,
    ledger: new Ledger(config.dataDir),
    metrics: new Metrics(),
    idem: new IdempotencyStore(),
    logger,
  });
  const port = await listen(relay.server);
  return {
    port,
    counter,
    async stop() {
      await close(relay.server);
      await close(upstreamA);
      await close(upstreamB);
    },
  };
}

test('chat completions fail over from a 429 account and count the rescue', async () => {
  const relay = await startRelay({});
  try {
    const response = await fetch(`http://127.0.0.1:${relay.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-relay-account'), 'b');
    assert.equal(response.headers.get('x-relay-rescued'), 'true');
    const body = await response.json();
    assert.equal(body.id, 'ok');
    assert.equal(body.model, 'm');
    assert.equal(relay.counter.count, 1);

    const stats = await (await fetch(`http://127.0.0.1:${relay.port}/stats`)).json();
    assert.equal(stats.ledger.rescues, 1);
    assert.equal(stats.accounts.find((account) => account.id === 'a').lastError, 'rate_limit');
    assert.equal(stats.accounts.find((account) => account.id === 'b').remainingRequests, 42);
  } finally {
    await relay.stop();
  }
});

test('idempotency keys replay the same response without a second upstream call', async () => {
  const relay = await startRelay({});
  try {
    const options = {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'same-key' },
      body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'hi' }] }),
    };
    const first = await fetch(`http://127.0.0.1:${relay.port}/v1/chat/completions`, options);
    const second = await fetch(`http://127.0.0.1:${relay.port}/v1/chat/completions`, options);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('x-relay-replay'), '1');
    assert.deepEqual(await second.json(), await first.json());
    assert.equal(relay.counter.count, 1);
  } finally {
    await relay.stop();
  }
});

test('dashboard is served as HTML and honors the configured token', async () => {
  const relay = await startRelay({ token: 'secret-token' });
  try {
    const denied = await fetch(`http://127.0.0.1:${relay.port}/dashboard`);
    assert.equal(denied.status, 401);

    const response = await fetch(`http://127.0.0.1:${relay.port}/dashboard?token=secret-token`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    const html = await response.text();
    assert.ok(html.includes('Quota Relay'));
    assert.ok(html.includes('账号池'));
    assert.ok(html.includes('secret-token'));

    const metrics = await fetch(`http://127.0.0.1:${relay.port}/metrics?token=secret-token`);
    assert.equal(metrics.status, 200);
    assert.match(await metrics.text(), /quota_relay_uptime_ms/);
  } finally {
    await relay.stop();
  }
});

test('streaming requests can fail over before the first byte and expose model listing', async () => {
  const relay = await startRelay({ stream: true });
  try {
    const models = await (await fetch(`http://127.0.0.1:${relay.port}/v1/models`)).json();
    assert.ok(models.data.some((model) => model.id === 'auto'));

    const response = await fetch(`http://127.0.0.1:${relay.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'auto', stream: true, messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-relay-account'), 'b');
    const text = await response.text();
    assert.ok(text.includes('chunk-1'));
    assert.ok(text.includes('chunk-2'));
    assert.ok(text.includes('[DONE]'));
    const { ledger } = await (await fetch(`http://127.0.0.1:${relay.port}/stats`)).json();
    assert.deepEqual(ledger.tokens, { prompt: 5, completion: 7 });
    assert.equal(ledger.turns, 1);
    assert.equal(ledger.rescues, 1);
  } finally {
    await relay.stop();
  }
});
