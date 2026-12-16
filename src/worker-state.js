import { AccountPool } from './pool.js';

const POOL_KEY = 'scheduler:v1';
const LEDGER_PREFIX = 'ledger:';
const IDEM_PREFIX = 'idem:';

// One Durable Object owns all scheduling decisions. Only runtime counters go
// into its synchronous SQLite-backed KV store. Provider credentials stay in env.
export class WorkerState {
  constructor(kv, store) {
    this.kv = kv;
    this.store = store;
  }

  async init(config) {
    const pool = new AccountPool(config.accounts, config.relay);
    this.pool = pool;
    const saved = this.store.get(POOL_KEY);
    // Import existing installations once. Old KV keys remain untouched.
    const accounts = saved?.accounts ?? await Promise.all(config.accounts.map(
      ({ id }) => this.kv.get('pool:' + id, 'json')
    ));
    pool.cursor = saved?.cursor ?? 0;
    for (const state of accounts) {
      const current = pool.get(state?.id);
      if (!current) continue;
      for (const key of Object.keys(current)) {
        if (key !== 'config' && state[key] !== undefined) current[key] = state[key];
      }
      // No probe survives object eviction. A restored half-open slot can be reused.
      current.halfOpen = current.status === 'half-open';
      pool.refresh(current.id, Date.now());
    }
    if (!saved) this.persistState();
    return pool;
  }

  persistState() {
    const accounts = [...this.pool.states.values()].map(({ config, ...runtime }) => runtime);
    this.store.put(POOL_KEY, { accounts, cursor: this.pool.cursor });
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
