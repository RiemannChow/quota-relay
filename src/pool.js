const WINDOW_MS = 60_000;

// Providers send durations such as 1m2.5s, seconds, or an epoch timestamp.
function resetTime(value, now) {
  const raw = String(value ?? '').trim();
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    const at = n >= 1e12 ? n : n >= 1e9 ? n * 1000 : now + n * 1000;
    if (Number.isFinite(at)) return at;
  }
  if (/^(?:\d+(?:\.\d+)?(?:ms|s|m|h|d))+$/.test(raw)) {
    const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
    let duration = 0;
    for (const [, n, unit] of raw.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)) duration += Number(n) * units[unit];
    if (Number.isFinite(duration)) return now + duration;
  }
  return now + WINDOW_MS;
}

function newState(account) {
  return {
    id: account.id,
    config: account,
    status: 'healthy',
    cooldownUntil: 0,
    failures: 0,
    successes: 0,
    requests: 0,
    ewmaLatencyMs: 0,
    successRate: 1,
    halfOpen: false,
    remainingRequests: null,
    remainingTokens: null,
    requestsResetAt: 0,
    tokensResetAt: 0,
    lastError: null,
    windowStart: Date.now(),
    usedRequests: 0,
    usedTokens: 0,
  };
}

export class AccountPool {
  constructor(accounts = [], options = {}) {
    this.options = {
      cooldownMs: 60_000,
      maxCooldownMs: 600_000,
      ewmaAlpha: 0.3,
      reserveRatio: 0.02,
      ...options,
    };
    this.states = new Map();
    this.cursor = 0;
    this.replaceAccounts(accounts);
  }

  replaceAccounts(accounts) {
    const next = new Map();
    for (const account of accounts) {
      const previous = this.states.get(account.id);
      next.set(account.id, previous ? { ...previous, config: account } : newState(account));
    }
    this.states = next;
  }

  get(id) {
    return this.states.get(id);
  }

  static classifyError(error) {
    if (error?.kind) return error.kind;
    const status = error?.status;
    if (status === 429) return 'rate_limit';
    if (status === 401 || status === 403) return 'auth';
    if (status >= 500) return 'server';
    if (status >= 400) return 'client';
    if (error?.name === 'TimeoutError' || error?.code === 'ETIMEDOUT') return 'timeout';
    return 'network';
  }

  cooldownFor(kind, failures) {
    const base = this.options.cooldownMs;
    if (kind === 'auth') return Math.max(base * 10, 10 * 60_000);
    if (kind === 'client') return Math.min(base, 5_000);
    const multiplier = kind === 'rate_limit' ? 1 : kind === 'server' ? 0.5 : 0.75;
    const backoff = Math.pow(1.6, Math.min(Math.max(failures - 1, 0), 5));
    return Math.min(this.options.maxCooldownMs, Math.round(base * multiplier * backoff));
  }

  noteHeaders(id, headers, now = Date.now()) {
    const state = this.states.get(id);
    if (!state) return;
    const get = (name) => headers?.get?.(name) ?? headers?.[name];
    const read = (name) => get('x-ratelimit-' + name) ?? get('ratelimit-' + name);
    for (const [unit, field] of [['requests', 'remainingRequests'], ['tokens', 'remainingTokens']]) {
      const value = read('remaining-' + unit);
      if (value == null || value === '' || !Number.isFinite(Number(value))) continue;
      state[field] = Number(value);
      state[unit + 'ResetAt'] = resetTime(read('reset-' + unit), now);
    }
  }

  recordResult(id, result = {}) {
    const state = this.states.get(id);
    if (!state) return;
    const { ok = false, latencyMs = 0, errorKind = null, error = null } = result;
    state.requests++;

    if (result.remainingRequests !== undefined && result.remainingRequests !== null) {
      state.remainingRequests = Number(result.remainingRequests);
      state.requestsResetAt = Date.now() + WINDOW_MS;
    }
    if (result.remainingTokens !== undefined && result.remainingTokens !== null) {
      state.remainingTokens = Number(result.remainingTokens);
      state.tokensResetAt = Date.now() + WINDOW_MS;
    }

    const alpha = this.options.ewmaAlpha;
    if (ok) {
      state.failures = 0;
      state.successes++;
      state.successRate += alpha * (1 - state.successRate);
      state.ewmaLatencyMs = state.ewmaLatencyMs
        ? state.ewmaLatencyMs + alpha * (latencyMs - state.ewmaLatencyMs)
        : latencyMs;
      if (state.halfOpen || state.status === 'half-open') {
        state.halfOpen = false;
        state.status = 'healthy';
        state.cooldownUntil = 0;
      }
      state.lastError = null;
      return;
    }

    state.failures++;
    state.successRate += alpha * (0 - state.successRate);
    state.lastError = errorKind ?? error ?? 'unknown';
    state.cooldownUntil = Date.now() + this.cooldownFor(errorKind ?? 'network', state.failures);
    state.status = 'cooling';
    state.halfOpen = false;
  }

  refresh(id, now) {
    const state = this.states.get(id);
    if (!state) return null;
    if (state.status === 'cooling' && now >= state.cooldownUntil) {
      state.status = 'half-open';
      state.halfOpen = true;
    }
    if (now >= state.requestsResetAt) state.remainingRequests = null;
    if (now >= state.tokensResetAt) state.remainingTokens = null;
    if (now - state.windowStart >= WINDOW_MS) {
      state.windowStart = now;
      state.usedRequests = 0;
      state.usedTokens = 0;
    }
    return state;
  }

  eligible(state, now, tokens) {
    if (!state) return false;
    if (state.status === 'cooling') return false;
    if (state.status === 'half-open' && !state.halfOpen) return false;

    const limits = state.config.limits ?? {};
    if (limits.rpm && state.usedRequests + 1 > limits.rpm) return false;
    if (limits.tpm && state.usedTokens + tokens > limits.tpm) return false;

    const ratioReserve = (limits.tpm ?? 0) * this.options.reserveRatio;
    const reserve = (state.config.reserve ?? 0) + ratioReserve;
    if (state.remainingRequests !== null && state.remainingRequests < 1 + (state.config.reserveRequests ?? 0)) return false;
    if (state.remainingTokens !== null && state.remainingTokens < Math.max(1, tokens) + reserve) return false;
    return true;
  }

  score(state) {
    const priority = state.config.priority ?? 0;
    const cost = state.config.costMultiplier ?? 1;
    const health = Math.max(0, state.successRate);
    const latencyPenalty = Math.min(1000, state.ewmaLatencyMs / 10);
    return Math.max(1, priority * 10 + health * 1000 - latencyPenalty - cost * 50);
  }

  select(candidates, strategy = 'adaptive', options = {}) {
    const { tokens = 0, exclude = new Set(), now = Date.now() } = options;
    const eligible = [];
    for (const candidate of candidates) {
      if (exclude.has(candidate.accountId)) continue;
      const state = this.refresh(candidate.accountId, now);
      if (this.eligible(state, now, tokens)) eligible.push({ candidate, state });
    }
    if (!eligible.length) return null;

    // Give recovered accounts one probe even if a backup is always healthy.
    const probes = eligible.filter((entry) => entry.state.status === 'half-open');
    const pool = probes.length ? probes : eligible;
    let chosen;

    switch (strategy) {
      case 'round-robin':
        chosen = pool[this.cursor++ % pool.length];
        break;
      case 'priority':
        chosen = [...pool].sort((a, b) => (b.state.config.priority ?? 0) - (a.state.config.priority ?? 0))[0];
        break;
      case 'cheapest':
        chosen = [...pool].sort((a, b) => (a.state.config.costMultiplier ?? 1) - (b.state.config.costMultiplier ?? 1))[0];
        break;
      default: {
        const weights = pool.map((entry) => this.score(entry.state));
        const total = weights.reduce((sum, weight) => sum + weight, 0);
        let cursor = Math.random() * total;
        chosen = pool[pool.length - 1];
        for (let index = 0; index < pool.length; index++) {
          cursor -= weights[index];
          if (cursor <= 0) {
            chosen = pool[index];
            break;
          }
        }
      }
    }

    if (chosen.state.status === 'half-open') chosen.state.halfOpen = false;
    chosen.state.usedRequests++;
    chosen.state.usedTokens += tokens;
    return { ...chosen.candidate, state: chosen.state };
  }

  snapshot() {
    return [...this.states.values()].map((state) => ({
      id: state.id,
      name: state.config.name ?? state.id,
      status: state.status,
      requests: state.requests,
      failures: state.failures,
      successRate: Number(state.successRate.toFixed(3)),
      ewmaLatencyMs: Math.round(state.ewmaLatencyMs),
      cooldownRemainingMs: Math.max(0, state.cooldownUntil - Date.now()),
      remainingRequests: state.remainingRequests,
      remainingTokens: state.remainingTokens,
      lastError: state.lastError,
      models: state.config.models ?? [],
    }));
  }
}
