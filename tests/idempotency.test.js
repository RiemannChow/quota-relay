import test from 'node:test';
import assert from 'node:assert/strict';
import { IdempotencyStore } from '../src/idempotency.js';

test('replays a completed response for the same key', async () => {
  const store = new IdempotencyStore();
  let calls = 0;
  const operation = async () => {
    calls++;
    return { status: 200, body: { id: 'answer' } };
  };
  const first = await store.run('key-1', operation);
  const second = await store.run('key-1', operation);
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.deepEqual(second.body, { id: 'answer' });
  assert.equal(calls, 1);
});

test('concurrent requests with the same key share one operation', async () => {
  const store = new IdempotencyStore();
  let calls = 0;
  const operation = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { status: 200, body: { ok: true } };
  };
  const [first, second] = await Promise.all([store.run('key-2', operation), store.run('key-2', operation)]);
  assert.equal(calls, 1);
  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
});

test('failed responses are not cached', async () => {
  const store = new IdempotencyStore();
  await store.run('key-3', async () => ({ status: 503, body: { error: 'down' } }));
  assert.equal(store.size, 0);
  const retry = await store.run('key-3', async () => ({ status: 200, body: { ok: true } }));
  assert.equal(retry.replayed, false);
  assert.equal(store.size, 1);
});
