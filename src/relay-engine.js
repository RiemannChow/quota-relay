import { StreamUsage } from './stream-usage.js';
import { AccountPool } from './pool.js';
import { callUpstream, UpstreamError } from './upstream.js';

function errorResult(status, message, type = 'server_error') {
  return { status, body: { error: { message, type, code: null, param: null } } };
}

export function relayHeaders(result) {
  return {
    'x-relay-account': result.meta?.account ?? '',
    'x-relay-rescued': String(Boolean(result.meta?.rescued)),
    ...(result.replayed ? { 'x-relay-replay': String(result.replayCount ?? 1) } : {}),
  };
}

export async function relayChat(context, payload, key) {
  const { router, idem, metrics } = context;
  if (!payload?.model || typeof payload.model !== 'string') {
    return errorResult(400, '`model` is required', 'invalid_request_error');
  }
  const route = router.resolve(payload.model);
  if (!route) return errorResult(404, `Unknown model "${payload.model}"`, 'invalid_request_error');

  const run = () => attemptRelay(context, payload, route);
  if (payload.stream) return run();
  const result = await idem.run(key, run);
  if (result.replayed) {
    metrics.incReplay();
    context.persistMetrics?.();
  }
  return result;
}

async function attemptRelay(context, payload, route) {
  const { config, pool, router, metrics, ledger, logger, persistState } = context;
  const tokens = Math.max(1, Math.ceil(JSON.stringify(payload.messages ?? []).length / 4));
  const limit = Math.min(config.relay.maxAttempts, route.candidates.length);
  const exclude = new Set();
  let lastError;
  for (let attempt = 0; attempt < limit; attempt++) {
    const picked = router.select(route.name, { tokens, exclude });
    if (!picked) break;
    const { accountId: account, model } = picked;
    exclude.add(account);
    // The reservation must be visible before the first upstream await.
    persistState?.();
    const started = Date.now();
    const finish = async (ok, errorKind, usage = {}) => {
      const latencyMs = Date.now() - started;
      const rescued = ok && attempt > 0;
      const promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
      const completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
      pool.recordResult(account, { ok, latencyMs, errorKind });
      persistState?.();
      metrics.incRequest(account, model, ok ? 'success' : 'failure');
      metrics.observeLatency(latencyMs);
      metrics.addTokens(promptTokens, completionTokens);
      if (rescued) metrics.incRescue();
      context.persistMetrics?.();
      await ledger.record({
        account, model, success: ok, rescued, latencyMs, error: errorKind, promptTokens, completionTokens,
      });
    };

    // Only upstream failures may trigger another billable attempt.
    let upstream;
    let body;
    try {
      upstream = await callUpstream({
        account: picked.state.config,
        payload: { ...payload, model },
        stream: Boolean(payload.stream),
        timeoutMs: config.relay.timeoutMs,
        fetchImpl: context.fetchImpl,
      });
      if (!payload.stream) {
        try {
          body = JSON.parse(upstream.text);
        } catch {
          throw new UpstreamError('server', 'Upstream returned invalid JSON');
        }
      }
    } catch (error) {
      const kind = AccountPool.classifyError(error);
      await finish(false, kind);
      logger?.warn('upstream attempt failed', { account, model, kind, status: error.status ?? 0, attempt: attempt + 1 });
      lastError = error;
      continue;
    }
    pool.noteHeaders(account, upstream.headers);
    const meta = { account, model, rescued: attempt > 0 };
    if (payload.stream) {
      return {
        status: 200, meta,
        headers: { 'content-type': upstream.headers.get('content-type') ?? 'text/event-stream' },
        stream: forwardStream(upstream, finish),
      };
    }
    await finish(true, undefined, body?.usage ?? {});
    logger?.info('relay success', { ...meta, latencyMs: Date.now() - started });
    return { status: 200, body, meta };
  }

  const status = [401, 403].includes(lastError?.status) ? 401 : 503;
  return errorResult(status, lastError
    ? `All ${exclude.size} upstream attempt(s) failed. Last error: ${lastError.message}`
    : 'No healthy account available (all candidates are cooling down or out of quota)');
}

// Once the first byte has been forwarded, report failures in-band. Never retry.
function forwardStream({ reader, firstChunk }, finish) {
  const usage = new StreamUsage();
  usage.push(firstChunk);
  let settled = false;
  async function settle(ok) {
    if (settled) return;
    settled = true;
    await finish(ok, ok ? undefined : 'network', usage.finish());
  }
  return new ReadableStream({
    start(controller) { controller.enqueue(firstChunk); },
    async pull(controller) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch {
        if (settled) return;
        await settle(false);
        const error = { error: { message: 'Upstream stream interrupted', type: 'server_error' } };
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(error)}\n\n`));
        controller.close();
        return;
      }
      if (settled) return;
      if (!chunk.done) {
        usage.push(chunk.value);
        controller.enqueue(chunk.value);
        return;
      }
      await settle(true);
      controller.close();
    },
    async cancel(reason) {
      await Promise.all([reader.cancel(reason), settle(false)]);
    },
  });
}
