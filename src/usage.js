export function emptyStats(date) {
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

export function applyEntry(stats, entry) {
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

  if (!Object.hasOwn(stats.accounts, entry.account)) {
    Object.defineProperty(stats.accounts, entry.account, { value: { calls: 0, failures: 0, tokens: 0 }, enumerable: true });
  }
  const account = stats.accounts[entry.account];
  account.calls++;
  if (!entry.success) account.failures++;
  account.tokens += (entry.promptTokens ?? 0) + (entry.completionTokens ?? 0);

  if (!Object.hasOwn(stats.models, entry.model)) {
    Object.defineProperty(stats.models, entry.model, { value: { calls: 0, failures: 0 }, enumerable: true });
  }
  const model = stats.models[entry.model];
  model.calls++;
  if (!entry.success) model.failures++;
}

export function summarize(stats) {
  return {
    date: stats.date,
    ...(stats.partial ? { partial: true } : {}),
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
