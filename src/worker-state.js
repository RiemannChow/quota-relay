import { emptyStats, applyEntry, summarize } from './usage.js';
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

  // Only a fresh installation can have pre-migration KV entries. Once a
  // rollup exists, every later UTC day starts empty without a KV scan.
  async restoreDay(date) {
    const saved = this.store.get('daily:v1');
    if (saved) return saved.date === date ? saved : emptyStats(date);
    try {
      return await this.importLegacyDay(date);
    } catch (error) {
      // Discard incomplete pages. Never present a truncated import as a
      // complete total, or let a list quota error fail a billable chat.
      if (!/limit exceeded for the day/i.test(error.message)) throw error;
      return { ...emptyStats(date), partial: true };
    }
  }

  async importLegacyDay(date) {
    const stats = emptyStats(date);
    let cursor;
    do {
      const page = await this.kv.list({ prefix: `${LEDGER_PREFIX}${date}:`, cursor });
      for (let i = 0; i < page.keys.length; i += 100) {
        const batch = page.keys.slice(i, i + 100).map(key => key.name);
        const values = await this.kv.get(batch, 'json');
        for (const entry of values.values()) {
          if (entry) applyEntry(stats, entry);
        }
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return stats;
  }

  day(date) {
    if (this.currentDay?.date !== date) {
      const ready = this.restoreDay(date).then(stats => {
        // Persist even empty or partial imports, including read-only sessions.
        if (this.currentDay?.ready === ready) this.store.put('daily:v1', stats);
        return stats;
      }).catch(error => {
        if (this.currentDay?.ready === ready) this.currentDay = null;
        throw error;
      });
      this.currentDay = { date, ready };
    }
    return this.currentDay.ready;
  }

  async recordLedger(entry, ctx) {
    const ts = new Date().toISOString();
    const date = ts.slice(0, 10);
    const stats = await this.day(date);
    applyEntry(stats, entry);
    if (this.currentDay?.date === date) this.store.put('daily:v1', stats);
    const key = `${LEDGER_PREFIX}${date}:${Date.now()}:${crypto.randomUUID()}`;
    ctx.waitUntil(this.kv.put(key, JSON.stringify({ ts, ...entry })));
  }

  async getLedgerSummary() {
    return summarize(await this.day(new Date().toISOString().slice(0, 10)));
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
