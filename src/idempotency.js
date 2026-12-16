export class IdempotencyStore {
  constructor(ttlMs = 300_000, backing = null) {
    this.backing = backing;
    this.ttlMs = ttlMs;
    this.entries = new Map();
    this.inflight = new Map();
  }

  async run(key, operation) {
    if (!key) return { ...await operation(), replayed: false, replayCount: 0 };

    // Fixed TTL keeps entries in expiration order, including one-off keys.
    const now = Date.now();
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt > now) break;
      this.entries.delete(id);
    }
    const cached = this.entries.get(key);
    if (cached) {
      cached.replays++;
      return { ...cached.value, replayed: true, replayCount: cached.replays };
    }

    if (this.inflight.has(key)) {
      const shared = await this.inflight.get(key);
      return { ...shared, replayed: true, replayCount: 1 };
    }

    const promise = (async () => {
      if (this.backing) {
        const saved = await this.backing.get(key);
        if (saved) return { ...saved, replayed: true, replayCount: 1 };
      }
      const result = await operation();
      if (result.status >= 200 && result.status < 300) {
        this.backing?.set(key, result, this.ttlMs);
        this.entries.set(key, { value: result, expiresAt: Date.now() + this.ttlMs, replays: 0 });
      }
      return result;
    })();

    this.inflight.set(key, promise);
    try {
      return { replayed: false, replayCount: 0, ...await promise };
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
