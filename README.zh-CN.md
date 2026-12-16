# Quota Relay

[English](./README.md) | [中文](./README.zh-CN.md)

**把所有 API Key 收敛成一个 OpenAI 兼容端点。一个账号额度耗尽，下一个自动顶上。**

Quota Relay 是一个零依赖的 Node.js 网关，用于汇聚多个 OpenAI 兼容 API Key。它对外暴露单一端点，遇到限流自动切换，并加入更强的健康度路由、额度感知和请求安全机制。

> 不需要 `npm install`：只使用 Node.js 内置模块，要求 Node.js 20+。

## 为什么做这个

那些「免费额度」账号都有一个共同点：会耗尽。Quota Relay 站在任意多个 OpenAI 兼容上游前面，把它们伪装成一个可靠的供应商：

- 客户端只需知道一个 base URL 和一个模型名（比如 `auto`）。
- 上游返回 429、5xx 或超时后，请求会自动转到下一个健康账号。
- 用量、失败和切换记录写入本地 JSONL 账本，并实时暴露为统计接口。
- 整个服务就是一个进程，笔记本或小服务器上都能跑。

## 核心能力

| 能力 | 在本项目中的体现 |
| --- | --- |
| 多账号池 | `accounts` 从配置加载；每个账号有健康状态、冷却时间和每分钟限额 |
| 自动故障转移 | 429、5xx、超时、网络错误会让账号进入冷却，后续请求落到下一个健康账号 |
| 池健康一览 | `GET /stats` 与 `GET /admin/status` 展示状态、冷却倒计时、成功率、延迟和剩余额度 |
| 模型选择 / 别名 | 每个上游模型自动暴露；`models[]` 可定义 `auto`、`cheap` 这类逻辑模型 |
| 模型路由链 | 四种策略：`adaptive`、`round-robin`、`priority`、`cheapest` |
| 用量账本 | 按天追加写入 JSONL，记录轮次、调用、失败、切换、token 和延迟 |
| 本地 OpenAI 兼容网关 | `GET /v1/models` 与 `POST /v1/chat/completions`，支持流式输出 |

## 新增了什么

1. **自适应健康度评分，替代固定冷却。** 每个账号维护 EWMA 成功率和延迟。路由权重综合健康度、延迟、优先级和成本，抖动大的 Key 在冷却前就会被降权，最快且健康的 Key 获得更多流量。
2. **带半开探测的熔断器。** 冷却结束后只放一个探测请求通过：成功则闭合电路，失败则按指数退避重新打开。账号恢复后无需重启即可重新加入池。
3. **流式安全切换。** `stream: true` 时先缓存上游第一个数据块，再向客户端输出任何字节。如果上游在首字节前失败，可以干净地切换账号，而不会破坏 SSE 流。
4. **幂等键。** 非流式请求带上 `Idempotency-Key: <id>`，5 分钟内的重试会重放原响应，不会造成第二次上游计费；并发的相同请求共享同一次调用。
5. **额度感知路由。** 跟踪每个上游的 `x-ratelimit-remaining-*` 响应头。本地 RPM/TPM 窗口与保留线（`reserve` + `reserveRatio × limits.tpm`），避免把账号额度抽干。
6. **热更新 + 可观测性。** 修改配置文件约 250 ms 内生效且不丢失健康状态。结构化 JSON 日志、Prometheus 指标（`/metrics`）和脱敏状态接口便于运维。

## 快速开始

```sh
git clone https://github.com/RiemannChow/quota-relay.git
cd quota-relay
cp config/example.json config/config.json
# 编辑 config/config.json：填写每个账号的 baseUrl、apiKey 和 models
node src/cli.js start --config config/config.json
```

然后让任意 OpenAI 客户端指向它：

```sh
curl http://127.0.0.1:8787/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'
```

SDK 示例：

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8787/v1", api_key="not-needed")
print(client.chat.completions.create(
    model="auto", messages=[{"role": "user", "content": "Hello"}]
).choices[0].message.content)
```

## 配置

`${ENV_VAR}` 形式的字符串会从环境变量展开。`QUOTA_RELAY_HOST`、`QUOTA_RELAY_PORT`、`QUOTA_RELAY_TOKEN`、`QUOTA_RELAY_CONFIG` 这几个环境变量会覆盖文件中的值。

### 顶层字段

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `server.host` | `127.0.0.1` | 监听地址。仅在可信网络使用 `0.0.0.0`。 |
| `server.port` | `8787` | 监听端口。 |
| `server.token` | `""` | 设置后客户端必须带 `Authorization: Bearer <token>`；为空表示开放访问，请只绑定回环地址。 |
| `dataDir` | `./data` | 每日 JSONL 账本目录。 |
| `relay.strategy` | `adaptive` | 默认策略：`adaptive`、`round-robin`、`priority`、`cheapest`。 |
| `relay.cooldownMs` | `60000` | 失败后的基础冷却时间。 |
| `relay.maxCooldownMs` | `600000` | 指数退避的上限。 |
| `relay.maxAttempts` | `3` | 每个请求最多尝试几个上游账号。 |
| `relay.timeoutMs` | `120000` | 单次上游请求超时。 |
| `relay.reserveRatio` | `0.02` | 在每个账号 `reserve` 之外，按 `limits.tpm` 的比例额外保留的额度。 |

### 账号

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识。 |
| `name` | 可读名称。 |
| `baseUrl` | OpenAI 兼容的 base URL，例如 `https://api.openai.com/v1`。 |
| `apiKey` | 上游 API Key（状态接口中脱敏显示）。 |
| `models` | 该 Key 可服务的上游模型名，每个模型会自动暴露为逻辑模型。 |
| `priority` | `priority` 与 `adaptive` 策略的权重加成，越大越优先。 |
| `costMultiplier` | 相对成本，`cheapest` 策略优先选小的。 |
| `limits.rpm` / `limits.tpm` | 本地固定窗口的每分钟请求 / token 预算。 |
| `reserve` | 扣除预估输入后保留的 Token 数，另加 `reserveRatio × limits.tpm`。 |
| `reserveRequests` | 保留的请求次数，默认 0。两种上游额度按各自的 reset 响应头过期，缺失或格式错误时默认 60 秒。 |
| `streamUsage` | 默认开启流式用量请求。设为 false 后按客户端原始设置转发。 |
| `headers` | 附加的上游请求头（例如供应商自定义的路由提示）。 |

### 模型别名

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

省略 `candidates` 时，所有声明了同名模型的账号都会成为候选。别名可以把不同供应商的不同模型名串成一条通道。

## HTTP API

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/health` | 否 | 存活探针。 |
| `GET` | `/dashboard` | 是 | 内置网页面板（HTML）。 |
| `GET` | `/v1/models` | 是 | OpenAI 格式模型列表。 |
| `POST` | `/v1/chat/completions` | 是 | 聊天补全；支持 `stream: true` 与 `Idempotency-Key`。 |
| `GET` | `/stats` | 是 | 今日账本汇总及各账号健康状态。 |
| `GET` | `/admin/status` | 是 | 配置摘要，API Key 已脱敏。 |
| `GET` | `/metrics` | 是 | Prometheus 文本格式指标。 |

响应头包含 `X-Relay-Account`（实际服务账号）和 `X-Relay-Rescued`（是否发生了切换）。即使所有候选都失败，失败的尝试也会记录。

## 命令行

```sh
node src/cli.js check   --config config/config.json   # 校验配置
node src/cli.js models  --config config/config.json   # 列出逻辑模型
node src/cli.js status  --config config/config.json --json  # 今日用量
node src/cli.js start   --config config/config.json   # 启动网关
```

### 网页面板

浏览器打开 `http://127.0.0.1:8787/dashboard` 即可。这是网关内置的单文件 HTML 页面，不需要构建、不加载外部脚本，展示今日统计、账号池健康（状态、成功率、延迟、冷却、剩余额度）、模型路由以及按账号/模型的用量，每 5 秒自动刷新。

如果配置了 `server.token`，需要在地址后加 `?token=<你的token>`，例如 `http://127.0.0.1:8787/dashboard?token=secret`。页面会用这个 token 调用接口并打开 `/metrics` 链接；请仅在可信本地网络使用。

运行测试：`npm test`（无需安装依赖）。

## 架构

```
src/
  cli.js           CLI 入口与进程生命周期
  config.js        配置加载、环境变量展开、校验、模型路由、热更新
  server.js        Node HTTP 接入和管理接口
  cloudflare.js    Durable Object 入口
  worker.js        Workers HTTP 接入
  config-schema.js 两端共用的配置默认值和校验
  relay-engine.js  两端共享的参数校验、故障转移、流式转发和记账流程
  model-routes.js  模型发现和别名展开
  pool.js          账号状态、熔断器、EWMA 评分、选择策略
  router.js        逻辑模型到上游候选的解析
  upstream.js      OpenAI 兼容调用、错误分类、首块缓冲
  ledger.js        按天追加的 JSONL 用量账本
  metrics.js       Prometheus 计数器与仪表盘指标
  idempotency.js   TTL 缓存与并发去重
  logger.js        结构化 JSON 日志与 Key 脱敏
  dashboard.js     内置单文件 HTML 面板
```

## 部署到 Cloudflare Workers

仓库里除了 Node 网关，还附带了一个 Workers 适配层（`src/worker.js`）。它暴露相同的 `/health`、`/v1/models`、`/v1/chat/completions`、`/stats`、`/admin/status`、`/metrics` 和 `/dashboard` 接口，并使用以下存储方式。

- 账号健康、冷却、分钟窗口和轮询位置由同一个 SQLite Durable Object 调度。保留 wrangler.toml 中的 `RELAY_GATEWAY` 绑定和 v1 迁移，首次启动会从 KV 的 `pool:*` 导入已配置账号的旧状态。
- 每日用量账本 → `ledger:<日期>:*`
- 幂等缓存 → `idem:*`（使用 KV TTL）

部署步骤：

```sh
npm install -g wrangler
wrangler login
wrangler kv namespace create QUOTA_RELAY_KV
# 把返回的 id 填进 wrangler.toml
wrangler secret put RELAY_CONFIG   # 粘贴 JSON 配置，结构与 config/example.json 相同
wrangler deploy
```

本仓库的线上部署地址：`https://quota-relay.riemannchowcn.workers.dev`。`/health` 公开；其他接口都需要配置里的 `server.token`（通过 `Authorization: Bearer <token>` 或 `?token=<token>` 传入）。

在 Workers 上直接打开 `/dashboard` 并输入配置中的访问令牌即可。表单通过 HTTPS 请求体提交令牌，地址栏中不会出现令牌。API 客户端仍可使用 Authorization 请求头。

`RELAY_CONFIG` 必须是单行 JSON 对象。`${ENV_VAR}` 展开和配置文件热更新是 Node 专属；Workers 在 Durable Object 初始化时读取密钥。

Durable Object 持久化 Prometheus 计数器和 UTC 当日汇总。初次读取时分页导入当天的 KV 记录，每批最多 100 条。之后每次调用增量更新汇总，用 `ctx.waitUntil` 将明细归档到 KV。Node 端按顺序异步追加 JSONL，写入完成后结束响应。

首次迁移时若 KV 列表额度已用完，网关继续处理请求，`/stats` 中的 `ledger.partial` 为 `true`，面板会提示当天仅包含恢复记账后的用量。原始明细仍保留在 KV。后续 UTC 日期直接创建空汇总，无需扫描 KV。

## 限制

- 上游必须通过 HTTP 提供 OpenAI chat-completions 协议。
- 无法做到端到端的计费去重：幂等只保护**经过本网关的重试**，不保护忽略原始响应后由客户端自行产生的重复请求。
- `stream: true` 时只能在首字节之前切换；开始流式输出后，上游中断会以 SSE 错误事件的形式回报。
- 流式请求默认添加 `stream_options.include_usage`，客户端显式关闭时保留原设置。只统计上游 SSE 返回的用量，未返回时记为 0。上游不支持该参数时，可为该账号配置 `streamUsage: false`。
- 本项目仅供个人学习与实验使用，请遵守各供应商的服务条款。
