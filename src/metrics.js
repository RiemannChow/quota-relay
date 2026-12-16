function escapeLabel(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

export class Metrics {
  constructor(saved = {}) {
    this.started = Date.now();
    this.requests = new Map(saved.requests);
    this.rescues = saved.rescues ?? 0;
    this.latency = saved.latency ?? { sum: 0, count: 0 };
    this.tokens = saved.tokens ?? { prompt: 0, completion: 0 };
    this.health = new Map();
    this.idempotentReplays = saved.idempotentReplays ?? 0;
  }

  counters() {
    return {
      requests: [...this.requests],
      rescues: this.rescues,
      latency: this.latency,
      tokens: this.tokens,
      idempotentReplays: this.idempotentReplays,
    };
  }

  incRequest(account, model, outcome) {
    const key = `${account}|${model}|${outcome}`;
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
  }

  incRescue() {
    this.rescues++;
  }

  incReplay() {
    this.idempotentReplays++;
  }

  observeLatency(ms) {
    this.latency.sum += ms;
    this.latency.count++;
  }

  addTokens(prompt, completion) {
    this.tokens.prompt += prompt;
    this.tokens.completion += completion;
  }

  setHealth(snapshots) {
    for (const snapshot of snapshots) {
      this.health.set(snapshot.id, snapshot.status === 'healthy' ? 1 : 0);
    }
  }

  render() {
    const lines = [
      '# HELP quota_relay_requests_total Upstream attempts by account, model and outcome.',
      '# TYPE quota_relay_requests_total counter',
    ];
    for (const [key, value] of this.requests) {
      const [account, model, outcome] = key.split('|');
      lines.push(`quota_relay_requests_total{account="${escapeLabel(account)}",model="${escapeLabel(model)}",outcome="${escapeLabel(outcome)}"} ${value}`);
    }
    lines.push(
      '# HELP quota_relay_failover_total Number of requests rescued by a later account.',
      '# TYPE quota_relay_failover_total counter',
      `quota_relay_failover_total ${this.rescues}`,
      '# HELP quota_relay_idempotent_replays_total Number of requests served from the idempotency cache.',
      '# TYPE quota_relay_idempotent_replays_total counter',
      `quota_relay_idempotent_replays_total ${this.idempotentReplays}`,
      '# HELP quota_relay_latency_ms_sum Sum of upstream latencies in milliseconds.',
      '# TYPE quota_relay_latency_ms_sum counter',
      `quota_relay_latency_ms_sum ${this.latency.sum}`,
      '# HELP quota_relay_latency_ms_count Number of observed latencies.',
      '# TYPE quota_relay_latency_ms_count counter',
      `quota_relay_latency_ms_count ${this.latency.count}`,
      '# HELP quota_relay_tokens_total Token usage by kind.',
      '# TYPE quota_relay_tokens_total counter',
      `quota_relay_tokens_total{kind="prompt"} ${this.tokens.prompt}`,
      `quota_relay_tokens_total{kind="completion"} ${this.tokens.completion}`,
      '# HELP quota_relay_account_healthy 1 when the account is healthy.',
      '# TYPE quota_relay_account_healthy gauge',
    );
    for (const [id, healthy] of this.health) {
      lines.push(`quota_relay_account_healthy{account="${escapeLabel(id)}"} ${healthy}`);
    }
    lines.push('# HELP quota_relay_uptime_ms Time since process start.', '# TYPE quota_relay_uptime_ms gauge', `quota_relay_uptime_ms ${Date.now() - this.started}`);
    return lines.join('\n') + '\n';
  }
}
