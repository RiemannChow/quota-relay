# Quota Relay

[English](./README.md) | [中文](./README.zh-CN.md)

**把所有 API Key 收敛成一个 OpenAI 兼容端点。一个账号额度耗尽，下一个自动顶上。**

Quota Relay 是一个零依赖的 Node.js 网关，灵感来自 [XDTrees/dsh-xdpool](https://github.com/XDTrees/dsh-xdpool)。它保留了那个项目的核心思路——**多账号池、429 自动切换、单一干净的接口**——并在此基础上加入了更强的健康度路由、额度感知和请求安全机制。

> 不需要 `npm install`：只使用 Node.js 内置模块，要求 Node.js 20+。

## 为什么做这个

那些「免费额度」账号都有一个共同点：会耗尽。Quota Relay 站在任意多个 OpenAI 兼容上游前面，把它们伪装成一个可靠的供应商：

- 客户端只需知道一个 base URL 和一个模型名（比如 `auto`）。
- 上游返回 429、5xx 或超时后，请求会自动转到下一个健康账号。
- 用量、失败和切换记录写入本地 JSONL 账本，并实时暴露为统计接口。
- 整个服务就是一个进程，笔记本或小服务器上都能跑。

## 保留了 dsh-xdpool 的哪些能力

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
| `reserve` | 保留的最低剩余额度；低于该值时账号不再接流量。 |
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

运行测试：`npm test`（17 个测试，无需安装依赖）。

## 架构

```
src/
  cli.js           CLI 入口与进程生命周期
  config.js        配置加载、环境变量展开、校验、模型路由、热更新
  server.js        HTTP 网关、故障转移循环、幂等、各类端点
  pool.js          账号状态、熔断器、EWMA 评分、选择策略
  router.js        逻辑模型到上游候选的解析
  upstream.js      OpenAI 兼容调用、错误分类、首块缓冲
  ledger.js        按天追加的 JSONL 用量账本
  metrics.js       Prometheus 计数器与仪表盘指标
  idempotency.js   TTL 缓存与并发去重
  logger.js        结构化 JSON 日志与 Key 脱敏
```

## 限制

- 上游必须通过 HTTP 提供 OpenAI chat-completions 协议。
- 无法做到端到端的计费去重：幂等只保护**经过本网关的重试**，不保护忽略原始响应后由客户端自行产生的重复请求。
- `stream: true` 时只能在首字节之前切换；开始流式输出后，上游中断会以 SSE 错误事件的形式回报。
- 流式响应的 token 用量不从流中解析；流式调用计入轮次，但不计入 token 统计。
- 本项目仅供个人学习与实验使用，请遵守各供应商的服务条款。

## 致谢与许可证

灵感来自 [XDTrees/dsh-xdpool](https://github.com/XDTrees/dsh-xdpool)，该项目本身致谢了 [corrinehu/dsh-workbuddy-connect](https://github.com/corrinehu/dsh-workbuddy-connect)、[dingminhua/dsh-connect-workbuddy](https://github.com/dingminhua/dsh-connect-workbuddy) 和 [Sliverkiss/workbuddy2api](https://github.com/Sliverkiss/workbuddy2api)。本项目为独立实现，未复制上述项目的源代码。

[MIT](./LICENSE)
