import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { GatewayHandler } from '../src/worker.js';

function mockKV() {
  const map = new Map();
  return {
    map,
    async get(key, type) {
      if (Array.isArray(key)) {
        assert.ok(key.length <= 100);
        return new Map(key.map(id => [id, JSON.parse(map.get(id) ?? 'null')]));
      }
      const value = map.get(key);
      if (value === undefined) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) {
      map.set(key, value);
    },
    async list({ prefix, cursor } = {}) {
      const start = Number(cursor ?? 0);
      const names = [...map.keys()].filter(key => !prefix || key.startsWith(prefix));
      return {
        keys: names.slice(start, start + 1000).map(name => ({ name })),
        list_complete: start + 1000 >= names.length,
        cursor: String(start + 1000),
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

async function stats(environment) {
  return (await (await worker.fetch(new Request('http://localhost/stats'), environment)).json()).ledger;
}

test('daily rollup imports all KV pages once, then persists new attempts', async (t) => {
  const kv = mockKV();
  const date = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 1107; i++) {
    await kv.put(`ledger:${date}:${i}`, JSON.stringify({
      account: 'a', model: 'm', success: i !== 0, promptTokens: 2, completionTokens: 3,
    }));
  }
  const list = t.mock.method(kv, 'list');
  const environment = env(config(), kv);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ usage: { prompt_tokens: 7 } }));
  await Promise.all([chat(environment), chat(environment)]);
  environment.restart();
  const summary = await stats(environment);
  assert.equal(summary.calls, 1109);
  assert.equal(summary.turns, 1108);
  assert.deepEqual(summary.tokens, { prompt: 2228, completion: 3321 });
  assert.equal(summary.accounts.a.calls, 1109);
  assert.equal(list.mock.callCount(), 2);
});

test('SSE usage, failover and replay counters survive a separate metrics request and restart', async (t) => {
  const environment = env(config());
  const raw = 'data: {"text":"你好"}\r\n\r\ndata: {"usage":{"prompt_tokens":4,"completion_tokens":9}}\r\n\r\ndata: [DONE]\n\n';
  const bytes = new TextEncoder().encode(raw);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.includes('a.test')) return new Response('', { status: 429 });
    if (!JSON.parse(init.body).stream) return Response.json({ id: 'ok' });
    assert.equal(JSON.parse(init.body).stream_options.include_usage, true);
    return new Response(new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  });
  assert.equal(await (await chat(environment, { stream: true })).text(), raw);
  for (let i = 0; i < 2; i++) {
    await worker.fetch(new Request('http://localhost/v1/chat/completions', {
      method: 'POST', headers: { 'Idempotency-Key': 'metrics' }, body: JSON.stringify({ model: 'auto' }),
    }), environment);
  }
  environment.restart();
  const summary = await stats(environment);
  assert.deepEqual(summary.tokens, { prompt: 4, completion: 9 });
  assert.equal(summary.calls, 3);
  const metrics = await (await worker.fetch(new Request('http://localhost/metrics'), environment)).text();
  assert.match(metrics, /quota_relay_tokens_total\{kind="prompt"\} 4/);
  assert.match(metrics, /quota_relay_tokens_total\{kind="completion"\} 9/);
  assert.match(metrics, /quota_relay_failover_total 1/);
  assert.match(metrics, /quota_relay_latency_ms_count 3/);
  assert.match(metrics, /quota_relay_idempotent_replays_total 1/);
});

test('stream usage opt-outs are respected and absent usage is never estimated in the ledger', async (t) => {
  const cfg = config();
  cfg.accounts[0].streamUsage = false;
  const environment = env(cfg);
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    requests.push(JSON.parse(init.body));
    return new Response('data: [DONE]\n\n');
  });
  await (await chat(environment, { stream: true })).text();
  await (await chat(env(config()), { stream: true, stream_options: { include_usage: false } })).text();
  assert.equal(requests[0].stream_options, undefined);
  assert.equal(requests[1].stream_options.include_usage, false);
  assert.deepEqual((await stats(environment)).tokens, { prompt: 0, completion: 0 });
});

test('KV list exhaustion keeps stats, dashboard and chat available across restarts', async (t) => {
  const kv = mockKV();
  const list = t.mock.method(kv, 'list', async () => {
    throw new Error('KV list() limit exceeded for the day.');
  });
  const environment = env(config(), kv);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ usage: { prompt_tokens: 7 } }));
  const read = path => worker.fetch(new Request('https://localhost' + path), environment);
  assert.equal((await read('/dashboard')).status, 200);
  assert.equal((await read('/admin/status')).status, 200);
  assert.equal(list.mock.callCount(), 0);
  const initial = await stats(environment);
  assert.equal(initial.partial, true);
  assert.equal(initial.calls, 0);
  environment.restart();
  const [one, two] = await Promise.all([chat(environment), chat(environment)]);
  assert.deepEqual([one.status, two.status], [200, 200]);
  environment.restart();
  const current = await stats(environment);
  assert.equal(current.partial, true);
  assert.equal(current.calls, 2);
  assert.equal(current.tokens.prompt, 14);
  assert.equal(list.mock.callCount(), 1);
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test('a partial KV import never double counts a page, and new days skip legacy scans', async (t) => {
  const date = new Date().toISOString().slice(0, 10);
  const kv = mockKV();
  const id = 'ledger:' + date + ':old';
  await kv.put(id, JSON.stringify({ account: 'a', model: 'm', success: true }));
  const list = t.mock.method(kv, 'list', async ({ cursor }) => {
    if (cursor) throw new Error('KV list() limit exceeded for the day.');
    return { keys: [{ name: id }], list_complete: false, cursor: 'next' };
  });
  const environment = env(config(), kv);
  const summary = await stats(environment);
  assert.equal(summary.partial, true);
  assert.equal(summary.calls, 0);
  environment.map.get('daily:v1').date = '2000-01-01';
  environment.restart();
  const next = await stats(environment);
  assert.equal(next.calls, 0);
  assert.ok(!next.partial);
  assert.equal(list.mock.callCount(), 2);
});

test('health, dashboard and authentication do not require any KV operation', async (t) => {
  const kv = mockKV();
  const get = t.mock.method(kv, 'get');
  const list = t.mock.method(kv, 'list');
  const cfg = config();
  cfg.server.token = 'test-gateway-token';
  const environment = env(cfg, kv);
  const read = path => worker.fetch(new Request('https://localhost' + path), environment);
  assert.equal((await read('/health')).status, 200);
  assert.equal((await read('/dashboard')).status, 401);
  assert.equal((await read('/dashboard?token=test-gateway-token')).status, 200);
  assert.equal((await read('/stats')).status, 401);
  assert.equal(get.mock.callCount(), 0);
  assert.equal(list.mock.callCount(), 0);
});

test('browser login keeps the token out of the URL and protected APIs still require auth', async () => {
  const cfg = config();
  cfg.server.token = 'valid + & <token>';
  const environment = env(cfg);
  const open = (token) => {
    const headers = { accept: 'text/html' };
    const init = { headers };
    if (token !== undefined) {
      init.method = 'POST';
      init.body = new URLSearchParams({ token });
      headers['content-length'] = String(init.body.toString().length);
    }
    return worker.fetch(new Request('https://localhost/dashboard', init), environment);
  };
  const prompt = await open();
  assert.equal(prompt.status, 401);
  assert.match(await prompt.text(), /type="password"/);
  const denied = await open('wrong');
  assert.equal(denied.status, 401);
  assert.match(await denied.text(), /令牌无效/);
  const page = await open(cfg.server.token);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.match(html, /账号池/);
  assert.doesNotMatch(html, /\?token=/);
  assert.equal((await worker.fetch(new Request('https://localhost/stats'), environment)).status, 401);
});
