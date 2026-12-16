import { AccountPool } from './pool.js';

const STATE_PREFIX = 'pool:';
const LEDGER_PREFIX = 'ledger:';
const IDEM_PREFIX = 'idem:';

/**
 * Cloudflare Workers have no shared memory and no writable filesystem.
 * This layer keeps account health in KV and appends ledger entries as
 * individual KV keys, which is enough for a small gateway deployment.
 */
export class WorkerState {
  constructor(kv) {
    this.kv = kv;
    this.pool = null;
    this.metrics = null;
  }

  async init(config, metrics) {
    this.metrics = metrics;
    const stored = await this.kv.list({ prefix: STATE_PREFIX });
    const states = new Map();
    for (const key of stored.keys) {
      try {
        const data = await this.kv.get(key.name, 'json');
        if (data?.id) states.set(data.id, data);
      } catch {
        // ignore malformed entries
      }
    }
    this.pool = new AccountPool(config.accounts, config.relay);
    for (const [id, state] of states) {
      const current = this.pool.get(id);
      if (!current) continue;
      Object.assign(current, {
        status: state.status ?? 'healthy',
        cooldownUntil: state.cooldownUntil ?? 0,
        failures: state.failures ?? 0,
        successes: state.successes ?? 0,
        requests: state.requests ?? 0,
        ewmaLatencyMs: state.ewmaLatencyMs ?? 0,
        successRate: state.successRate ?? 1,
        remainingRequests: state.remainingRequests ?? null,
        remainingTokens: state.remainingTokens ?? null,
        requestsResetAt: state.requestsResetAt ?? 0,
        tokensResetAt: state.tokensResetAt ?? 0,
        lastError: state.lastError ?? null,
      });
      if (current.status === 'cooling' && Date.now() >= current.cooldownUntil) {
        current.status = 'healthy';
        current.cooldownUntil = 0;
      }
    }
    return this.pool;
  }

  async persistState() {
    if (!this.pool) return;
    await Promise.all(
      this.pool.snapshot().map((state) =>
        this.kv.put(
          `${STATE_PREFIX}${state.id}`,
          JSON.stringify({
            id: state.id,
            status: state.status,
            cooldownUntil: this.pool.get(state.id)?.cooldownUntil ?? 0,
            failures: state.failures,
            successes: this.pool.get(state.id)?.successes ?? 0,
            requests: state.requests,
            ewmaLatencyMs: state.ewmaLatencyMs,
            successRate: state.successRate,
            remainingRequests: state.remainingRequests,
            remainingTokens: state.remainingTokens,
            requestsResetAt: this.pool.get(state.id).requestsResetAt,
            tokensResetAt: this.pool.get(state.id).tokensResetAt,
            lastError: state.lastError,
          })
        )
      )
    );
  }

  async recordLedger(entry) {
    const date = new Date().toISOString().slice(0, 10);
    const key = `${LEDGER_PREFIX}${date}:${Date.now()}:${crypto.randomUUID()}`;
    await this.kv.put(key, JSON.stringify({ ts: new Date().toISOString(), ...entry }));
  }

  async getLedgerSummary() {
    const date = new Date().toISOString().slice(0, 10);
    const listed = await this.kv.list({ prefix: `${LEDGER_PREFIX}${date}:` });
    const summary = {
      date,
      turns: 0,
      calls: 0,
      failures: 0,
      rescues: 0,
      tokens: { prompt: 0, completion: 0 },
      avgLatencyMs: 0,
      accounts: {},
      models: {},
    };
    let latencySum = 0;
    let latencyCount = 0;
    for (const key of listed.keys.slice(0, 1000)) {
      const entry = await this.kv.get(key.name, 'json');
      if (!entry) continue;
      summary.calls++;
      if (entry.success) summary.turns++;
      else summary.failures++;
      if (entry.rescued) summary.rescues++;
      summary.tokens.prompt += entry.promptTokens ?? 0;
      summary.tokens.completion += entry.completionTokens ?? 0;
      if (entry.latencyMs) {
        latencySum += entry.latencyMs;
        latencyCount++;
      }
      const account = (summary.accounts[entry.account] ??= { calls: 0, failures: 0, tokens: 0 });
      account.calls++;
      if (!entry.success) account.failures++;
      account.tokens += (entry.promptTokens ?? 0) + (entry.completionTokens ?? 0);
      const model = (summary.models[entry.model] ??= { calls: 0, failures: 0 });
      model.calls++;
      if (!entry.success) model.failures++;
    }
    summary.avgLatencyMs = latencyCount ? Math.round(latencySum / latencyCount) : 0;
    return summary;
  }

  async getIdempotent(key) {
    if (!key) return null;
    const data = await this.kv.get(`${IDEM_PREFIX}${key}`, 'json');
    if (!data || data.expiresAt < Date.now()) return null;
    return data.value;
  }

  async setIdempotent(key, value, ttlMs = 300_000) {
    if (!key) return;
    await this.kv.put(
      `${IDEM_PREFIX}${key}`,
      JSON.stringify({ value, expiresAt: Date.now() + ttlMs }),
      { expirationTtl: Math.ceil(ttlMs / 1000) }
    );
  }
}
