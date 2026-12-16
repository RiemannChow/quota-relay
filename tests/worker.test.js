import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { GatewayHandler } from '../src/worker.js';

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
  const map = new Map();
  const storage = { kv: {
    get: (key) => structuredClone(map.get(key)),
    put: (key, value) => map.set(key, structuredClone(value)),
  } };
  let gateway;
  const environment = {
    RELAY_CONFIG: JSON.stringify(config), QUOTA_RELAY_KV: kv, map,
    restart() { gateway = undefined; },
    RELAY_GATEWAY: {
      getByName(name) {
        assert.equal(name, 'default');
        gateway ??= new GatewayHandler({ ...ctx(), storage, blockConcurrencyWhile: (fn) => fn() }, environment);
        return gateway;
      },
    },
  };
  return environment;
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

test('worker fails over and persists cooldowns across restarts', async () => {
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
    environment.restart();
    const status = await worker.fetch(new Request('http://localhost/admin/status'), environment);
    assert.equal((await status.json()).health[0].status, 'cooling');
    assert.ok(!JSON.stringify([...environment.map]).includes('k1'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function chat(environment, params = {}) {
  return worker.fetch(new Request('http://localhost/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ model: 'auto', messages: [], ...params }),
  }), environment);
}

test('round-robin position and minute budgets survive object eviction', async (t) => {
  const cfg = config();
  cfg.models[0].strategy = 'round-robin';
  for (const account of cfg.accounts) account.limits = { rpm: 2, tpm: 2 };
  const environment = env(cfg);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'ok' }));
  for (const id of ['a', 'b', 'a', 'b']) {
    assert.equal((await chat(environment)).headers.get('x-relay-account'), id);
    environment.restart();
  }
  assert.equal((await chat(environment)).status, 503);
  assert.equal(globalThis.fetch.mock.callCount(), 4);
});

test('overlapping requests reserve their slot before the upstream completes', async (t) => {
  const cfg = config();
  for (const account of cfg.accounts) account.limits = { rpm: 1 };
  const environment = env(cfg);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'ok' }));
  const responses = await Promise.all([chat(environment), chat(environment), chat(environment)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 503]);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test('an expired legacy cooldown admits one probe alongside a healthy backup', async (t) => {
  const kv = mockKV();
  await kv.put('pool:a', JSON.stringify({ id: 'a', status: 'cooling', cooldownUntil: Date.now() - 1 }));
  const environment = env(config(), kv);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      if (url.includes('a.test')) {
        resolve();
        await pending;
      }
      return Response.json({ id: 'ok' });
    });
  });
  const first = chat(environment);
  await started;
  try {
    assert.equal((await chat(environment)).headers.get('x-relay-account'), 'b');
  } finally {
    release();
  }
  assert.equal((await first).headers.get('x-relay-account'), 'a');
});

test('Worker shares in-flight calls and replays the relay metadata after eviction', async (t) => {
  const environment = env(config());
  t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'answer' }));
  const run = () => worker.fetch(new Request('http://localhost/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ model: 'auto' }),
    headers: { 'Idempotency-Key': 'worker-test' },
  }), environment);
  const pair = await Promise.all([run(), run()]);
  assert.equal(pair.filter(r => r.headers.has('x-relay-replay')).length, 1);
  environment.restart();
  const replay = await run();
  assert.equal(replay.headers.get('x-relay-account'), 'a');
  assert.equal(replay.headers.get('x-relay-replay'), '1');
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test('invalid upstream JSON fails over without double counting', async (t) => {
  const environment = env(config());
  t.mock.method(globalThis, 'fetch', async url => url.includes('a.test')
    ? new Response('<html>unavailable</html>') : Response.json({ id: 'ok' }));
  const response = await chat(environment);
  assert.equal(response.headers.get('x-relay-account'), 'b');
  const { ledger } = await (await worker.fetch(new Request('http://localhost/stats'), environment)).json();
  assert.equal(ledger.calls, 2);
  assert.equal(ledger.failures, 1);
  assert.equal(ledger.rescues, 1);
});

test('an interrupted stream reports an SSE error once and never tries a second provider', async (t) => {
  const environment = env(config());
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode('data: {"id":"chunk"}\n\n')); },
    pull(c) { c.error(new Error('interrupted')); },
  })));
  const response = await chat(environment, { stream: true });
  const text = await response.text();
  assert.match(text, /"id":"chunk"/);
  assert.match(text, /Upstream stream interrupted/);
  assert.equal(globalThis.fetch.mock.callCount(), 1);
  const { ledger } = await (await worker.fetch(new Request('http://localhost/stats'), environment)).json();
  assert.equal(ledger.failures, 1);
  assert.equal(ledger.turns, 0);
});
