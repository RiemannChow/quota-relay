export class IdempotencyStore {
  constructor(ttlMs = 300_000) {
    this.ttlMs = ttlMs;
    this.entries = new Map();
    this.inflight = new Map();
  }

  async run(key, operation) {
    if (!key) return { ...await operation(), replayed: false, replayCount: 0 };

    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      cached.replays++;
      return { ...cached.value, replayed: true, replayCount: cached.replays };
    }
    if (cached) this.entries.delete(key);

    if (this.inflight.has(key)) {
      const shared = await this.inflight.get(key);
      return { ...shared, replayed: true, replayCount: 1 };
    }

    const promise = (async () => {
      const result = await operation();
      if (result.status >= 200 && result.status < 300) {
        this.entries.set(key, { value: result, expiresAt: Date.now() + this.ttlMs, replays: 0 });
      }
      return result;
    })();

    this.inflight.set(key, promise);
    try {
      return { ...await promise, replayed: false, replayCount: 0 };
    } finally {
      this.inflight.delete(key);
    }
  }

  get size() {
    return this.entries.size;
  }

  clear() {
    this.entries.clear();
  }
}
