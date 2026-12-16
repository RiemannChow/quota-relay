import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ledger } from '../src/ledger.js';

test('ledger aggregates entries and rebuilds state from disk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qr-ledger-'));
  const ledger = new Ledger(dir);
  await ledger.record({ account: 'a', model: 'm', success: true, latencyMs: 100, promptTokens: 10, completionTokens: 5 });
  await ledger.record({ account: 'a', model: 'm', success: false, latencyMs: 30, error: 'rate_limit', rescued: true });
  await ledger.record({ account: 'b', model: 'm', success: true, latencyMs: 70 });

  const summary = ledger.summary();
  assert.equal(summary.calls, 3);
  assert.equal(summary.turns, 2);
  assert.equal(summary.failures, 1);
  assert.equal(summary.rescues, 1);
  assert.equal(summary.tokens.prompt, 10);
  assert.equal(summary.tokens.completion, 5);
  assert.equal(summary.avgLatencyMs, 67);
  assert.equal(summary.accounts.a.calls, 2);
  assert.equal(summary.models.m.failures, 1);

  const restored = new Ledger(dir).summary();
  assert.deepEqual(restored, summary);
});

test('concurrent async appends retain order and survive a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qr-ledger-'));
  const ledger = new Ledger(dir);
  const entries = Array.from({ length: 150 }, (_, i) => ({
    account: 'a', model: 'm', success: true, promptTokens: i,
  }));
  await Promise.all(entries.map(entry => ledger.record(entry)));
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(join(dir, ledger.today + '.jsonl'), 'utf8');
  assert.deepEqual(raw.trim().split('\n').map(line => JSON.parse(line).promptTokens), entries.map(e => e.promptTokens));
  assert.deepEqual(new Ledger(dir).summary(), ledger.summary());
});
