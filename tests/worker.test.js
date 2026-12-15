import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

function mockKV() {
  const map = new Map();
  return {
    map,
    async get(key, type) {
      const value = map.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) {
      map.set(key, value);
    },
    async list({ prefix } = {}) {
      return {
        keys: [...map.keys()]
          .filter((key) => !prefix || key.startsWith(prefix))
          .map((name) => ({ name })),
      };
    },
  };
}

function env(config, kv = mockKV()) {
  return { RELAY_CONFIG: JSON.stringify(config), QUOTA_RELAY_KV: kv };
}

const config = () => ({
  server: { token: '' },
  relay: { strategy: 'priority', cooldownMs: 1000, maxAttempts: 2, timeoutMs: 5000 },
  accounts: [
    { id: 'a', baseUrl: 'https://a.test/v1', apiKey: 'k1', models: ['m'], priority: 100 },
    { id: 'b', baseUrl: 'https://b.test/v1', apiKey: 'k2', models: ['m'], priority: 10 },
  ],
  models: [{ name: 'auto', strategy: 'priority', candidates: [{ accountId: 'a', model: 'm' }, { accountId: 'b', model: 'm' }] }],
});

function ctx() {
  return { waitUntil() {} };
}

test('worker serves health, models and dashboard', async () => {
  const environment = env(config());
  const health = await worker.fetch(new Request('http://localhost/health'), environment, ctx());
  assert.equal(health.status, 200);
  assert.equal((await health.json()).runtime, 'cloudflare-workers');

  const models = await worker.fetch(new Request('http://localhost/v1/models'), environment, ctx());
  assert.ok((await models.json()).data.some((model) => model.id === 'auto'));

  const dashboard = await worker.fetch(new Request('http://localhost/dashboard'), environment, ctx());
  assert.match(dashboard.headers.get('content-type'), /text\/html/);
  assert.ok((await dashboard.text()).includes('Quota Relay'));
});

test('worker enforces token when configured', async () => {
  const cfg = config();
  cfg.server.token = 'secret';
  const environment = env(cfg);
  const denied = await worker.fetch(new Request('http://localhost/v1/models'), environment, ctx());
  assert.equal(denied.status, 401);
  const allowed = await worker.fetch(new Request('http://localhost/v1/models?token=secret'), environment, ctx());
  assert.equal(allowed.status, 200);
  const bearer = await worker.fetch(new Request('http://localhost/v1/models', {
    headers: { authorization: 'Bearer secret' },
  }), environment, ctx());
  assert.equal(bearer.status, 200);
  const adminHeader = await worker.fetch(new Request('http://localhost/admin/status', {
    headers: { 'x-admin-token': 'secret' },
  }), environment, ctx());
  assert.equal(adminHeader.status, 200);
});

test('worker fails over and persists pool state to KV', async () => {
  const kv = mockKV();
  const environment = env(config(), kv);
  const originalFetch = globalThis.fetch;
  let call = 0;
  globalThis.fetch = async () => {
    call++;
    if (call === 1) return new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 });
    return new Response(JSON.stringify({ id: 'ok', usage: { prompt_tokens: 3, completion_tokens: 1 } }), { status: 200 });
  };
  try {
    const response = await worker.fetch(
      new Request('http://localhost/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'hi' }] }),
      }),
      environment,
      ctx()
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-relay-account'), 'b');
    assert.equal(response.headers.get('x-relay-rescued'), 'true');
    assert.equal((await response.json()).id, 'ok');
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok([...kv.map.keys()].some((key) => key.startsWith('pool:a')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
