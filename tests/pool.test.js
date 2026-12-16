import test from 'node:test';
import assert from 'node:assert/strict';
import { AccountPool } from '../src/pool.js';

const accounts = () => [
  { id: 'a', priority: 100, costMultiplier: 1.0 },
  { id: 'b', priority: 10, costMultiplier: 0.2 },
];
const candidates = () => [
  { accountId: 'a', model: 'm' },
  { accountId: 'b', model: 'm' },
];

test('a failed account cools down and the next candidate takes over', () => {
  const pool = new AccountPool(accounts(), { cooldownMs: 1000 });
  assert.equal(pool.select(candidates(), 'priority').accountId, 'a');
  pool.recordResult('a', { ok: false, errorKind: 'rate_limit', latencyMs: 12 });
  assert.equal(pool.get('a').status, 'cooling');
  assert.equal(pool.select(candidates(), 'priority').accountId, 'b');
});

test('an expired cooldown admits one half-open probe and success closes the circuit', async () => {
  const pool = new AccountPool(accounts(), { cooldownMs: 10 });
  const onlyA = [{ accountId: 'a', model: 'm' }];
  pool.recordResult('a', { ok: false, errorKind: 'server' });
  assert.equal(pool.select(onlyA, 'priority'), null);

  await new Promise((resolve) => setTimeout(resolve, 25));
  const probe = pool.select(onlyA, 'priority');
  assert.equal(probe.accountId, 'a');
  assert.equal(probe.state.status, 'half-open');
  assert.equal(pool.select(onlyA, 'priority'), null, 'only one probe may be in flight');

  pool.recordResult('a', { ok: true, latencyMs: 20 });
  assert.equal(pool.get('a').status, 'healthy');
  assert.equal(pool.get('a').successes, 1);
});

test('quota headers and reserve floors exclude exhausted accounts', () => {
  const pool = new AccountPool(accounts(), { cooldownMs: 1000 });
  const account = { ...accounts()[0], reserve: 100 };
  pool.replaceAccounts([account, accounts()[1]]);
  pool.noteHeaders('a', { get: (name) => name === 'x-ratelimit-remaining-tokens' ? '50' : undefined });
  assert.equal(pool.select(candidates(), 'priority').accountId, 'b');
});

test('reserveRatio adds a proportional floor to the account reserve', () => {
  const pool = new AccountPool(
    [{ id: 'a', priority: 100, limits: { tpm: 1000 } }, accounts()[1]],
    { cooldownMs: 1000, reserveRatio: 0.2 }
  );
  pool.noteHeaders('a', { get: (name) => name === 'x-ratelimit-remaining-tokens' ? '150' : undefined });
  assert.equal(pool.select(candidates(), 'priority').accountId, 'b');
});

test('routing strategies pick by priority, cost or rotation', () => {
  const pool = new AccountPool(accounts(), { cooldownMs: 1000 });
  assert.equal(pool.select(candidates(), 'priority').accountId, 'a');
  assert.equal(pool.select(candidates(), 'cheapest').accountId, 'b');
  assert.equal(pool.select(candidates(), 'round-robin').accountId, 'a');
  assert.equal(pool.select(candidates(), 'round-robin').accountId, 'b');
});

test('adaptive scoring favours the healthier and faster account', () => {
  const pool = new AccountPool(accounts(), { cooldownMs: 1000 });
  pool.recordResult('b', { ok: false, errorKind: 'rate_limit' });
  let aWins = 0;
  for (let index = 0; index < 200; index++) {
    if (pool.select(candidates(), 'adaptive').accountId === 'a') aWins++;
  }
  assert.ok(aWins > 150, `expected a to win most selections, got ${aWins}/200`);
});

test('request quota and token reserves use separate units and expire independently', () => {
  const account = { id: 'a', limits: { rpm: 60, tpm: 90000 }, reserve: 50 };
  const pool = new AccountPool([account], { reserveRatio: 0.02 });
  const pick = (now) => pool.select(candidates(), 'priority', { tokens: 10, now })?.accountId;
  const now = Date.now();
  pool.noteHeaders('a', new Headers({
    'x-ratelimit-remaining-requests': '59',
    'x-ratelimit-remaining-tokens': '89000',
  }), now);
  assert.equal(pick(now), 'a');
  pool.noteHeaders('a', new Headers({
    'x-ratelimit-remaining-requests': '0',
    'x-ratelimit-reset-requests': '500ms',
    'x-ratelimit-remaining-tokens': '1859',
    'x-ratelimit-reset-tokens': '1m2s',
  }), now);
  assert.equal(pick(now + 499), undefined);
  assert.equal(pick(now + 500), undefined);
  assert.equal(pool.get('a').remainingRequests, null);
  assert.equal(pick(now + 62000), 'a');
});

test('missing or invalid reset headers cannot permanently exclude accounts', () => {
  const pool = new AccountPool([{ id: 'a', reserveRequests: 1 }]);
  const now = Date.now();
  pool.noteHeaders('a', { 'ratelimit-remaining-requests': '1', 'ratelimit-reset-requests': 'invalid' }, now);
  assert.equal(pool.select(candidates(), 'priority', { now }), null);
  assert.equal(pool.select(candidates(), 'priority', { now: now + 60000 }).accountId, 'a');
  pool.recordResult('a', { ok: true, remainingTokens: 0 });
  assert.equal(pool.select(candidates(), 'priority'), null);
  assert.equal(pool.select(candidates(), 'priority', { now: now + 120000 }).accountId, 'a');
});
