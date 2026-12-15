import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ledger } from '../src/ledger.js';

test('ledger aggregates entries and rebuilds state from disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qr-ledger-'));
  const ledger = new Ledger(dir);
  ledger.record({ account: 'a', model: 'm', success: true, latencyMs: 100, promptTokens: 10, completionTokens: 5 });
  ledger.record({ account: 'a', model: 'm', success: false, latencyMs: 30, error: 'rate_limit', rescued: true });
  ledger.record({ account: 'b', model: 'm', success: true, latencyMs: 70 });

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
