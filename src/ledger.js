import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function dateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function emptyStats(date) {
  return {
    date,
    turns: 0,
    calls: 0,
    failures: 0,
    rescues: 0,
    tokens: { prompt: 0, completion: 0 },
    latencyMs: { sum: 0, count: 0 },
    accounts: {},
    models: {},
  };
}

export class Ledger {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
    this.today = dateKey();
    this.stats = emptyStats(this.today);
    this.rebuild();
  }

  rebuild() {
    const file = join(this.dir, `${this.today}.jsonl`);
    if (!existsSync(file)) return;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        this.apply(JSON.parse(line));
      } catch {
        // A partially written final line is ignored.
      }
    }
  }

  apply(entry) {
    const stats = this.stats;
    stats.calls++;
    if (entry.success) stats.turns++;
    else stats.failures++;
    if (entry.rescued) stats.rescues++;
    stats.tokens.prompt += entry.promptTokens ?? 0;
    stats.tokens.completion += entry.completionTokens ?? 0;
    if (entry.latencyMs) {
      stats.latencyMs.sum += entry.latencyMs;
      stats.latencyMs.count++;
    }

    const account = (stats.accounts[entry.account] ??= { calls: 0, failures: 0, tokens: 0 });
    account.calls++;
    if (!entry.success) account.failures++;
    account.tokens += (entry.promptTokens ?? 0) + (entry.completionTokens ?? 0);

    const model = (stats.models[entry.model] ??= { calls: 0, failures: 0 });
    model.calls++;
    if (!entry.success) model.failures++;
  }

  record(entry) {
    const date = dateKey();
    if (date !== this.today) {
      this.today = date;
      this.stats = emptyStats(date);
    }
    const record = { ts: new Date().toISOString(), ...entry };
    appendFileSync(join(this.dir, `${date}.jsonl`), JSON.stringify(record) + '\n');
    this.apply(record);
  }

  summary() {
    const stats = this.stats;
    return {
      date: stats.date,
      turns: stats.turns,
      calls: stats.calls,
      failures: stats.failures,
      rescues: stats.rescues,
      tokens: { ...stats.tokens },
      avgLatencyMs: stats.latencyMs.count ? Math.round(stats.latencyMs.sum / stats.latencyMs.count) : 0,
      accounts: stats.accounts,
      models: stats.models,
    };
  }
}
