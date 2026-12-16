# Quota Relay

[English](./README.md) | [中文](./README.zh-CN.md)

**One OpenAI-compatible endpoint for all your API keys. When one account runs dry, the next one takes over — automatically.**

Quota Relay is a small, dependency-free Node.js gateway for pooling OpenAI-compatible API keys. It exposes one endpoint, fails over on rate limits, and adds stronger health routing, quota awareness, and request safety.

> No `npm install` needed: the service uses only Node.js built-ins. Node.js 20+ is required.

## Why

Most "free quota" accounts have one thing in common: they run out. Quota Relay sits in front of any number of OpenAI-compatible upstreams and makes them look like one reliable provider:

- Your client only knows one base URL and one model name (for example `auto`).
- If an upstream returns 429, 5xx, or times out, the request is retried on the next healthy account.
- Usage, failures, and rescues are recorded to a local JSONL ledger and exposed as live stats.
- The whole thing is a single process you can run on a laptop or a small server.

## Core capabilities

| Capability | How it appears here |
| --- | --- |
| Multi-account pool | `accounts` are discovered from config; every account has health state, cooldown, and per-minute limits |
| Automatic failover | 429/rate-limit, 5xx, timeout and network errors cool an account down; later requests go to the next healthy one |
| Pool health at a glance | `GET /stats` and `GET /admin/status` show status, cooldown countdown, success rate, latency and remaining quota |
| Model picker / aliases | Every upstream model is exposed automatically; `models[]` adds logical names such as `auto` or `cheap` |
| Model routing chains | Four strategies: `adaptive`, `round-robin`, `priority`, `cheapest` |
| Usage ledger | Append-only JSONL per day, with turns, calls, failures, rescues, tokens and latency |
| Local OpenAI-compatible gateway | `GET /v1/models` and `POST /v1/chat/completions`, including streaming |

## What is new here

1. **Adaptive health scoring instead of a fixed cooldown.** Each account carries an EWMA success rate and latency score. Routing weights combine health, latency, priority and cost, so a flaky key is used less even before it cools down, and the fastest healthy key gets more traffic.
2. **Circuit breaker with half-open probing.** After a cooldown expires, exactly one probe request is allowed through. Success closes the circuit; failure reopens it with exponential backoff. A recovered account rejoins without a restart.
3. **Stream-safe failover.** For `stream: true`, the first upstream chunk is buffered before any byte reaches the client. If the upstream fails before that first byte, the request fails over cleanly instead of corrupting the SSE stream.
4. **Idempotency keys.** Send `Idempotency-Key: <id>` on non-streaming requests. Retries within 5 minutes replay the original response instead of charging a second upstream call; concurrent duplicates share one in-flight request.
5. **Quota-aware routing.** Upstream `x-ratelimit-remaining-*` headers are tracked per account. Local RPM/TPM windows plus a reserve floor (`reserve` + `reserveRatio × limits.tpm`) stop the relay from draining an account past the point you want to keep in reserve.
6. **Hot reload + observability.** Editing the config file applies changes in ~250 ms without dropping health state. Structured JSON logs, Prometheus metrics (`/metrics`), and a redacted status endpoint make it easy to operate.

## Quick start

```sh
git clone https://github.com/RiemannChow/quota-relay.git
cd quota-relay
cp config/example.json config/config.json
# edit config/config.json: set baseUrl, apiKey and models for each account
node src/cli.js start --config config/config.json
```

Then point any OpenAI client at it:

```sh
curl http://127.0.0.1:8787/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'
```

Using an SDK:

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8787/v1", api_key="not-needed")
print(client.chat.completions.create(
    model="auto", messages=[{"role": "user", "content": "Hello"}]
).choices[0].message.content)
```

## Configuration

Strings of the form `${ENV_VAR}` are expanded from the environment. Environment variables `QUOTA_RELAY_HOST`, `QUOTA_RELAY_PORT`, `QUOTA_RELAY_TOKEN` and `QUOTA_RELAY_CONFIG` override the file.

### Top level

| Field | Default | Description |
| --- | --- | --- |
| `server.host` | `127.0.0.1` | Listen address. Use `0.0.0.0` only on a trusted network. |
| `server.port` | `8787` | Listen port. |
| `server.token` | `""` | If set, clients must send `Authorization: Bearer <token>`. Empty means open access — bind to loopback. |
| `dataDir` | `./data` | Directory for daily JSONL ledger files. |
| `relay.strategy` | `adaptive` | Default strategy: `adaptive`, `round-robin`, `priority`, `cheapest`. |
| `relay.cooldownMs` | `60000` | Base cooldown after a failure. |
| `relay.maxCooldownMs` | `600000` | Upper bound with exponential backoff. |
| `relay.maxAttempts` | `3` | Maximum number of upstream accounts tried per request. |
| `relay.timeoutMs` | `120000` | Per-attempt upstream timeout. |
| `relay.reserveRatio` | `0.02` | Fraction of `limits.tpm` kept in reserve on top of each account's `reserve`. |

### Accounts

| Field | Description |
| --- | --- |
| `id` | Unique identifier. |
| `name` | Human-readable label. |
| `baseUrl` | OpenAI-compatible base URL, e.g. `https://api.openai.com/v1`. |
| `apiKey` | Upstream API key (redacted in status output). |
| `models` | Upstream model names this key can serve. Each is auto-exposed as a logical model. |
| `priority` | Weight bonus for `priority` and `adaptive` routing (higher wins). |
| `costMultiplier` | Relative cost; lower is preferred by `cheapest`. |
| `limits.rpm` / `limits.tpm` | Local fixed-window request/token budget per minute. |
| `reserve` | Tokens to retain after the estimated input, plus `reserveRatio × limits.tpm`. |
| `reserveRequests` | Remaining requests to retain (default 0). Each upstream quota expires at its matching reset header, or after 60 seconds if missing or invalid. |
| `streamUsage` | Automatically request streaming usage (default true). Set false to pass the original request through unchanged. |
| `headers` | Extra headers to send upstream (e.g. a vendor-specific routing hint). |

### Model aliases

```json
{
  "name": "auto",
  "strategy": "adaptive",
  "candidates": [
    { "accountId": "primary", "model": "gpt-4o-mini" },
    { "accountId": "backup", "model": "deepseek-chat" }
  ]
}
```

If `candidates` is omitted, all accounts listing a model of the same name become candidates. Aliases can chain different upstream model names into one lane.

## HTTP API

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | no | Liveness probe. |
| `GET` | `/dashboard` | token | Built-in web dashboard (HTML). |
| `GET` | `/v1/models` | token | OpenAI-format model list. |
| `POST` | `/v1/chat/completions` | token | Chat completions; supports `stream: true` and `Idempotency-Key`. |
| `GET` | `/stats` | token | Today's ledger summary plus per-account health. |
| `GET` | `/admin/status` | token | Config summary with API keys redacted. |
| `GET` | `/metrics` | token | Prometheus exposition format. |

Responses include `X-Relay-Account` (which account served the request) and `X-Relay-Rescued` (`true` when failover happened). Failed attempts are also recorded when all candidates are exhausted.

## CLI

```sh
node src/cli.js check   --config config/config.json   # validate config
node src/cli.js models  --config config/config.json   # list logical models
node src/cli.js status  --config config/config.json --json  # today's usage
node src/cli.js start   --config config/config.json   # run the gateway
```

### Web dashboard

Open `http://127.0.0.1:8787/dashboard` in a browser. It is a single self-contained HTML page served by the gateway — no build step and no external scripts. It shows today's stats, account health (status, success rate, latency, cooldown, remaining quota), model routes and per-account/model usage, refreshing every 5 seconds.

If `server.token` is configured, append `?token=<your-token>` to the URL, e.g. `http://127.0.0.1:8787/dashboard?token=secret`. The page uses that token for its API calls and for the `/metrics` link. Prefer using this only on a trusted local network.

Run the test suite with `npm test` (no dependencies to install).

## Architecture

```
src/
  cli.js          CLI entry point and process lifecycle
  config.js       loading, env expansion, validation, model routes, hot reload
  server.js       Node HTTP transport and administrative endpoints
  cloudflare.js   Durable Object entry point
  worker.js       Workers HTTP transport
  config-schema.js shared defaults and validation
  relay-engine.js shared chat validation, retries, streaming and accounting
  model-routes.js model discovery and alias expansion
  pool.js         account states, circuit breaker, EWMA scoring, selection strategies
  router.js       logical models to upstream candidate resolution
  upstream.js     OpenAI-compatible calls, error classification, first-chunk buffering
  ledger.js       append-only daily JSONL usage ledger
  metrics.js      Prometheus counters and gauges
  idempotency.js  TTL cache and in-flight de-duplication
  logger.js       structured JSON logging and key redaction
  dashboard.js    self-contained HTML dashboard
```

## Cloudflare Workers deployment

The repository includes a Workers adapter (`src/worker.js`) alongside the Node.js gateway. It exposes the same `/health`, `/v1/models`, `/v1/chat/completions`, `/stats`, `/admin/status`, `/metrics` and `/dashboard` endpoints, with these storage backends:

- Account health, cooldowns, minute windows and the round-robin cursor → one SQLite-backed `RELAY_GATEWAY` Durable Object. Keep its binding and v1 migration in wrangler.toml. On first use it imports legacy `pool:*` KV records for configured accounts.
- Daily usage ledger → `ledger:<date>:*` keys
- Idempotency cache → `idem:*` keys with KV TTL

Deploy:

```sh
npm install -g wrangler
wrangler login
wrangler kv namespace create QUOTA_RELAY_KV
# copy the returned id into wrangler.toml
wrangler secret put RELAY_CONFIG   # paste a JSON config, same schema as config/example.json
wrangler deploy
```

A live deployment of this repository is available at `https://quota-relay.riemannchowcn.workers.dev`. The health endpoint is public; all other endpoints require the configured `server.token` (sent as `Authorization: Bearer <token>` or `?token=<token>`).

On Workers, open `/dashboard` and enter the configured server token in the sign-in form. The form posts it over HTTPS without putting it in the URL. API clients can still use the Authorization header.

`RELAY_CONFIG` must be a single-line JSON object. `${ENV_VAR}` expansion and config-file hot reload are Node-only; Workers loads the secret when the Durable Object starts.

The Durable Object persists Prometheus counters and the daily UTC summary. On first access it imports all KV pages for the day in batches of up to 100 entries. Later requests update the summary incrementally and archive individual entries in KV via `ctx.waitUntil`. Node serializes asynchronous JSONL appends and awaits each write before finishing the response.

If the KV list quota is exhausted during migration, chat stays available and `/stats` reports `ledger.partial: true`. The dashboard marks that day as incomplete and only counts new activity. Historical entries stay in KV. Subsequent UTC days start fresh without listing KV.

## Limitations

- Upstreams must speak the OpenAI chat-completions protocol over HTTP.
- Full end-to-end billing deduplication is not possible: idempotency protects **retries through this relay**, not duplicate requests created by a client that ignores the original response.
- With `stream: true`, failover is only possible before the first byte. After streaming starts, an upstream interruption is reported as an SSE error event.
- The relay requests `stream_options.include_usage` by default and respects an explicit client opt-out. Only reported SSE usage is counted. Missing usage contributes zero tokens. Set `streamUsage: false` on providers that reject this option.
- This project is for personal use and experimentation. You are responsible for complying with each provider's terms of service.
