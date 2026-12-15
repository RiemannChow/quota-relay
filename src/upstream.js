export class UpstreamError extends Error {
  constructor(kind, message, details = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.kind = kind;
    this.status = details.status ?? 0;
    this.body = details.body ?? '';
  }
}

export function classifyStatus(status) {
  if (status === 429) return 'rate_limit';
  if (status === 401 || status === 403) return 'auth';
  if (status >= 500) return 'server';
  return 'client';
}

export function buildHeaders(account, incoming = {}) {
  const headers = { 'content-type': 'application/json' };
  for (const [key, value] of Object.entries(incoming)) {
    const lower = key.toLowerCase();
    if (['authorization', 'host', 'content-length', 'connection', 'transfer-encoding'].includes(lower)) continue;
    headers[key] = value;
  }
  headers.authorization = `Bearer ${account.apiKey}`;
  if (account.headers && typeof account.headers === 'object') Object.assign(headers, account.headers);
  return headers;
}

/**
 * Calls an OpenAI-compatible upstream. For streaming requests the first chunk is
 * read before returning, so a failure before the first byte can still fail over
 * to another account without corrupting the client's SSE stream.
 */
export async function callUpstream({ account, payload, timeoutMs = 120_000, stream = false, fetchImpl = fetch }) {
  const url = `${account.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Upstream timeout', 'TimeoutError')), timeoutMs);

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: buildHeaders(account),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    const kind = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network';
    throw new UpstreamError(kind, `Upstream request failed: ${error.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const body = (await response.text()).slice(0, 1000);
    throw new UpstreamError(
      classifyStatus(response.status),
      `Upstream HTTP ${response.status}`,
      { status: response.status, body }
    );
  }

  if (!stream) {
    const text = await response.text();
    return { status: response.status, headers: response.headers, text };
  }

  if (!response.body) throw new UpstreamError('server', 'Upstream returned an empty stream', { status: response.status });

  const reader = response.body.getReader();
  let first;
  try {
    first = await reader.read();
  } catch (error) {
    throw new UpstreamError('network', `Failed to read upstream stream: ${error.message}`, { status: response.status });
  }
  if (first.done) {
    throw new UpstreamError('server', 'Upstream stream closed before the first byte', { status: response.status });
  }

  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(first.value);
      (async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
          controller.close();
        } catch (error) {
          controller.error(error);
        }
      })();
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return { status: response.status, headers: response.headers, stream: body };
}
