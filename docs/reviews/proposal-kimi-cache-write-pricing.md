# 提案 — Kimi 缓存写入计价缺口（账本 #24）

| 项 | 值 |
|---|---|
| 日期 | 2026-11-29 |
| 来源 | `HANDOFF.md` §8 账本 **#24**（🔴）；头头 2026-11-29 指示「起草提案，提交 A/B/C 方案供裁决」 |
| 性质 | **设计变更提案**（AGENT.md §6-3：提案 → 头头批准 → 更新 02 / 03 → 才可动代码） |
| 证据留档 | `docs/reviews/2026-11-29-kimi-price-verify.md`（§4 = 本提案的事实基线） |
| 阻塞关系 | **不被任何里程碑阻塞**；付费前可做 |
| 本轮产出 | **仅本提案 + 账本状态更新**；**零产品代码改动**、零 schema 改动、零迁移 |

---

## 0. 结论（先行）

1. **缺口是真的，但**触发面**窄**：Kimi 官方把「缓存写入」按 TTL 分两档（`5m` = 输入价、`1h` = **2× 输入价**），本工具价目表只有三档 → 缓存写入一律按输入价计。**官方默认 TTL 是 `5m`** → **默认情形金额正确**；**只有客户端显式传 `prompt_cache_options.ttl="1h"` 时，该段成本低估约一半**。
2. **另有采集缺口**：网关只认 Anthropic 的 `cache_creation_input_tokens`，**Kimi 的 `usage.prompt_tokens_details.cache_write_tokens` 采不到** → 缓存写入 token 混在 `prompt_tokens` 里按输入价计（5m 恰好对、1h 低估）。
3. **只影响成本显示**（`cost_micros` / 聚合 / 图表），**不影响路由、流式、熔断等功能**；副作用是**预算告警会偏晚**（低估 → 不误报，但会漏报超预算）。
4. **建议选 B（声明式，零代码）**，把 A（精确修）记为 backlog 并写死重开触发线。理由见 §4.4。

---

## 1. 现状评估（已验证，2026-11-29 实查代码 + 实抓官方页面）

### 1.1 官方事实（两个官方页面互证）

| 事实 | 出处 | 原文要点 |
|---|---|---|
| 缓存写入按 TTL 分两档单列计费 | `www.kimi.com/resources/kimi-k3-1-pro-pricing`（厂商官网定价说明页，内嵌静态表） | `kimi-k3.1-pro`：输入 ¥13.00 / 输出 ¥68.00 / 缓存命中 ¥1.30 / **缓存写入 5min ¥13.00** / **缓存写入 1h ¥26.00**；`kimi-k3`：20 / 100 / 2 / **20** / **40**；`kimi-k3.1-pro-highspeed`：26 / 136 / 1.3 / **26** / **52** |
| 同上（独立页互证） | `platform.kimi.com/docs/guide/context-caching.md`（官方上下文缓存文档） | `kimi-k3` 分档表：Input（缓存未命中）¥20 / **Cache Write(5m) ¥20** / **Cache Write(1h) ¥40** / Cached Input ¥2 → **5m 写入价 = 输入价、1h 写入价 = 2× 输入价** |
| 默认 TTL | 同上 | 「**不传 `prompt_cache_options` 时，系统默认使用 `5m` TTL**」；`ttl` 支持 `5m` / `1h` |
| 缓存写入的 usage 字段 | 同上（"查看缓存读写用量"） | Chat Completions → **`usage.prompt_tokens_details.cache_write_tokens`**；Responses → `usage.input_tokens_details.cache_write_tokens` |
| 缓存写入的 usage 响应头 | 同上 | **`Msh-Usage-Cache-Write-Tokens-5m`** / **`Msh-Usage-Cache-Write-Tokens-1h`**（本次按各档写入的 token 数） |
| 三者互斥 | 同上 | 「缓存读取、缓存写入和未缓存部分**互斥，三者之和等于总输入 Token 数**」→ **`prompt_tokens` 含缓存读写** |

### 1.2 代码现状（文件:行号）

| 位置 | 现状 | 影响 |
|---|---|---|
| `src-tauri/src/store/price.rs:418` | `let billable_input = (tokens.prompt_tokens - tokens.cache_read_tokens).max(0);` | 可计费输入**只扣缓存命中**，**不扣缓存写入** |
| `src-tauri/src/store/price.rs:422` | `+ tokens.cache_write_tokens as i128 * price.input_per_1m as i128;` | 缓存写入**按输入价**计（价目表无独立写档，02 §8.3 既有口径） |
| `src-tauri/src/gateway/usage.rs:125` | `cache_write_tokens: int("cache_creation_input_tokens")` | **只认 Anthropic Messages 的字段名** → **Kimi（OpenAI 协议）的 `prompt_tokens_details.cache_write_tokens` 采不到** |
| `src-tauri/src/store/schema.rs:121` | `cache_write_tokens INTEGER DEFAULT 0` | 落库只有一个「写入总数」，**无 5m / 1h 拆分** |
| `src-tauri/src/store/schema.rs:193-197` | `price` 表 = `input_per_1m` / `output_per_1m` / `cache_read_per_1m` **三列** | **无缓存写入价档** |
| `src-tauri/src/gateway/inbound/openai.rs:45` | `Ok(ChatRequest { model, stream, raw: body })` | 入站 body **原样保留** → 网关**能**读到客户端传的 `prompt_cache_options.ttl`（R-8 透传，不拦） |
| `src-tauri/src/gateway/outbound.rs:40` | `pub headers: HeaderMap`（上游原样，P-6 透传用） | 上游**响应头在网关里已可得** |
| `src-tauri/src/gateway/fallback.rs:490` / `:514` | `copy_response_headers(builder, &response.headers)` | 非流式与流式两条路径**都已在作用域里拿到响应头** → 读 `Msh-Usage-Cache-Write-Tokens-*` 不需要新传输机制 |
| `src-tauri/src/store/migrations.rs:33` | `MIGRATIONS` 现为 v1–v9 | 加列 = **迁移 v10** |
| `src/`（前端） | **不调用任何 `price_*` IPC**（只有 `channel_put_key` / `channel_set_enabled` / `copilot_tos_accept`）→ **没有价目表编辑 UI**（账本 #17「至今未开卡」）；但**有成本展示**（`src/usage/UsagePanel.tsx` / `UsageChart.tsx` / `format.ts`）→ 即便做了精确计价，用户**也改不了价**；B 方案的一行提示有落点 |

### 1.3 影响链（逐环可验证）

1. Kimi 的 `prompt_tokens` = 未缓存 + 缓存命中 + **缓存写入**（官方：三者和 = 总输入）。
2. 我们采不到缓存写入字段 → 那部分**留在 `prompt_tokens` 里** → 被 `(prompt_tokens - cache_read)` 带进「可计费输入」→ 按**输入价**计。
3. **默认 TTL = `5m`** → 官方写入价 = 输入价 → **金额正确**（但属「巧合正确」：我们并不识别缓存写入，只因两档价恰好相同）。
4. **客户端显式传 `prompt_cache_options.ttl="1h"`**（R-8 透传，网关不拦）→ 官方按 **2× 输入价**收写入费 → **我们只按 1× 算** → **该段成本低估一半**。

---

## 2. 问题定义（把缺口翻译成可验收的技术问题）

- **表面问题**：Kimi 的缓存写入价不准。
- **真问题**：**本工具的「token → 成本」模型只有三档价，表达不了「同一个动作按 TTL 档分两档计价」**（Kimi 5m/1h、Anthropic 5m/1.25×/1h/2× 都是这一类）。02 §8.3 已有同类已知限制：「分段 / 峰谷 / 优先级服务等**多档定价无法用『每模型一组三价』表达**」。
- **边界**：这是**厂商侧计价结构**与**本工具价目表形状**的冲突，**不是** Kimi 专有 bug，也**不是**本次换模型名（#22 / #23）引入的。

---

## 3. 关键设计陷阱（**动手前必须知道**；本提案与 #24 留档 §4 的差异主要在此）

### 陷阱 1：只补「解析」会引入**双计**（最容易踩）

- 现状：`可计费输入 = prompt_tokens - cache_read`（`price.rs:418`），再单独加 `cache_write × input`（`:422`）。
- 若**只**把 Kimi 的 `prompt_tokens_details.cache_write_tokens` 解析进来（不加减），则缓存写入 token 会被算**两次**：一次混在 `prompt_tokens - cache_read` 里按输入价、一次作为独立项按输入价。
- 因为 **Kimi 的 `prompt_tokens` 含写入**，而当前公式假定 `prompt_tokens` 只含「未命中 + 命中」（`price.rs:404-408` 的公式注释与 02 §8.3 一致）。
- → **任何精确修法都必须同时改公式**：可计费输入要**扣掉写入**：`prompt_tokens - cache_read - cache_write`。
- → 但 **Anthropic Messages 语义相反**（其 `input_tokens` **不含**缓存读写）→ 无脑改公式会**弄错**未来 v2 的 Anthropic 行。
  - 现成先例：02 §8.3 已有「将来接入 Anthropic 协议上游（v2）时，须先把 `cache_read_tokens` 并入 `prompt_tokens` 再入库，否则会**低估**输入成本」。
  - v1 全部出站渠道均为 OpenAI 协议（02 §8.3 明确），**v1 内不存在这个歧义**。
- **建议解法（若选 A）**：在解析层就把语义定死 —— `cache_write_tokens` 的**来源字段**决定它是否已含在 `prompt_tokens` 里：
  - 来自 `prompt_tokens_details.cache_write_tokens`（OpenAI 语义）→ **已含** → 扣减；
  - 来自 `cache_creation_input_tokens`（Anthropic Messages 语义）→ **不含** → 不扣。
  → 用一个显式标记（如 `cache_write_in_prompt: bool`）承载，**不做 provider 特判**。

### 陷阱 2：历史行的迁移语义（**A 方案的真成本**）

- `usage_log.cache_write_tokens`（现有列）**没有 5m / 1h 拆分** → 迁移 v10 后，老行无法回填拆分。
- 若新公式把老行的写入 token 归到 **5m 档**（写入价 = 输入价）→ **迁移前后成本完全一致**（老行本来就是按输入价算的写入）→ 历史行**不需要重算**，账目连续。
- 若归到 1h 档或丢弃 → 老行成本会**跳变** → 必须触发全量重算，且要向用户解释「历史数字变了」。
- → **建议（若选 A）**：老值一律归 5m 档，**保持历史成本不变**。

### 陷阱 3：TTL 档的权威来源有两个，优先级要定

| 来源 | 精度 | 获取成本 |
|---|---|---|
| **上游响应头** `Msh-Usage-Cache-Write-Tokens-5m` / `-1h` | **权威**（直接给出本次各档写入 token 数） | 低：响应头已在网关作用域内（`outbound.rs:40`、`fallback.rs:490/514`），加一个参数即可 |
| **入站 body** `prompt_cache_options.ttl` | 客户端**声明**（官方只支持 `5m` / `1h`；省略 = `5m`） | 低：`ChatRequest.raw` 里就有（`inbound/openai.rs:45`） |
| **usage 字段** `prompt_tokens_details.cache_write_tokens` | 只有**总量**，不拆档 | 低：解析层加一个字段 |

- → **建议（若选 A）**：**响应头优先**（权威且能拆档）→ 缺失时回退到「入站声明的 TTL」→ 两者都缺则按 5m（官方默认）。

---

## 4. 方案对比（**三选一**）

| 维度 | **A：精确修**（schema + 采集 + 公式） | **B：声明式**（零代码，口径诚实） | **C：不做**（连声明也不写） |
|---|---|---|---|
| 做什么 | 价目表加**缓存写档**（5m / 1h 两价）；`usage_log` 落库**拆分两档写入 token**；网关解析 Kimi 缓存写字段 + 读响应头拆档；换算公式按「写入是否含在 prompt_tokens」扣减 | 02 §8.3 已知限制写明「Kimi K3 的缓存写入按 TTL 分两档；**1h TTL 时本工具显示的成本低估约一半**（默认 5m 档准确）」；用量面板/文档给一句提示 | 什么都不做；#24 定性为「已知限制，接受」 |
| schema 变更 | **`price` +2 列、`usage_log` +2 列 → 迁移 v10** | 无 | 无 |
| 产品代码改动 | `store/price.rs`（公式 + 预填 + 补播）、`store/schema.rs`、`store/migrations.rs`、`gateway/usage.rs`（解析 + 标记）、`gateway/fallback.rs`（传响应头）、`commands/price.rs`（IPC 参数）、`gateway/inbound/openai.rs`（读 ttl） | 无（只改文档 + 可选一行前端文案） | 无 |
| 精确度 | **完全准确**（5m / 1h 分档计价） | **默认情形准确**；1h 情形**已知偏低**（并在文档里说清） | 与今天相同（**用户不知情**） |
| 代价 | **最大**：≈ 0.5–1 人日 + 迁移 + 历史行语义裁决 + 双计陷阱 | **极小**：≈ 0.2 人日 | 0 |
| 风险 | ① 公式改动会**同时影响所有 provider** 的历史行重算语义（陷阱 1 / 2）；② 两处官方口径不一致（highspeed 是否支持缓存写）未实测；③ `price` IPC 参数变多（未来 #17 做 UI 时要一起设计） | 仅「文档是否被读到」的风险 | 用户**可能误信**成本数字 / 预算告警偏晚 |
| 可回退性 | 中（迁移可 down，但历史行已重算的数据回不去） | 高（纯文档） | — |

### 4.1 A 方案的设计要点（**待批准后才写进 02**）

**价目表**（`price` 表）加两列，沿用既有空值语义（`NULL` ≡ 0 = 该档不计费）：

```sql
cache_write_5m_per_1m INTEGER,   -- 缓存写入价（5min 档）
cache_write_1h_per_1m INTEGER,   -- 缓存写入价（1h 档）
```

**落库**（`usage_log`）加两列：

```sql
cache_write_5m_tokens INTEGER DEFAULT 0,
cache_write_1h_tokens INTEGER DEFAULT 0,
```

**换算口径**（02 §8.3 公式改写）：

```
可计费输入 = prompt_tokens - cache_read_tokens - (写入是否已含在 prompt_tokens ? 写入总数 : 0)
cost = 可计费输入 × input
     + completion_tokens × output
     + cache_read_tokens  × cache_read
     + 写入5m token × cache_write_5m
     + 写入1h token × cache_write_1h
```

**Kimi 预填**（单位 1e-6 元 / 1M tokens，取官方主列表价）：

| provider / pattern | 输入 | 输出 | 缓存命中 | 写入 5m | 写入 1h |
|---|---|---|---|---|---|
| `kimi` / `kimi-k3.1-pro` | 13 | 68 | 1.3 | **13** | **26** |
| `kimi` / `kimi-k3.1-pro-highspeed` | 26 | 136 | 1.3 | **26** | **52** |
| `kimi` / `kimi-k3` | 20 | 100 | 2.0 | **20** | **40** |

**迁移 v10**：`price` 加两列 + `usage_log` 加两列 + **老行 `cache_write_tokens` 归 5m 档**（保持历史成本不变，陷阱 2）+ `INSERT OR IGNORE` 补播三行 Kimi 新价（不覆盖用户改过的价，沿用 v9 口径）。

### 4.2 B 方案的设计要点

- 02 §8.3「已知限制」新增一条（**口径载体**），写清：触发条件（客户端显式 `ttl="1h"`）、幅度（约一半）、默认档（`5m`）准确、不影响功能。
- 用量面板给一句轻提示（**可选**，一行文案；面板已有 `cost_micros` 展示）。
- **不动** schema、不动换算公式、不动采集。

### 4.3 C 方案的设计要点

- #24 在账本里定性为「已知限制 · 接受」并划销（**不假装修好了**）。
- 02 §8.3 可选择性记一行（**建议仍记**，否则下一个 agent 会重新踩坑）。

### 4.4 建议：**选 B**（2026-11-29 头头**已采纳**，见 §8）

理由（按权重）：

1. **触发面窄**：官方默认 TTL 是 `5m` → 默认与绝大多数情形**金额已经准确**；出问题的前提是**客户端主动传 `1h`**（`prompt_cache_options` 是 Kimi 私有扩展，通用 OpenAI 客户端不会传）。
2. **A 的代价与风险都集中在「改全局公式 + 改历史行语义」**（陷阱 1 / 2）——为一个窄触发面引入全 provider 级的口径变更，**风险收益比不划算**。
3. **v1 没有价目表编辑 UI**（账本 #17 未开卡；前端**不调任何 `price_*` IPC**）→ 即便 A 做完了，**用户也无法自行修正**这个数字。
4. **B 保留全部信息**：口径、触发条件、幅度都写进 02 → 将来开 #17 的 UI 时，用户能看见并自行调价。

**A 的重开触发线（写进账本）**：① 用户明确使用 `1h` TTL 且要求精确账单；② 账本 #17（价目表 UI）开卡；③ 拿到真实 Kimi 上游 usage 样本（可实测各字段与响应头）。

**被否的第四个选项**（留档 §4.4 的旧 C）：「Kimi 缓存写入一律按 2× 输入价记」——**官方默认是 5m**，一律按 2× 记会**高估默认情形**且与「取主列表价」口径冲突 → **否**。

---

## 5. 影响面（**若选 A**）

**后端**

| 位置 | 改动 |
|---|---|
| `store/schema.rs` | `price` +2 列；`usage_log` +2 列 |
| `store/migrations.rs` | **迁移 v10**（up/down 对称） |
| `store/price.rs` | `PriceEntry` 加两字段；`compute_cost_micros` 改公式（含「写入是否已含」的标记）；`DEFAULT_PRICES` 补 3 行 Kimi 写档；`recompute_provider_costs` 同步 |
| `store/usage.rs` | `UsageRecord` 加两字段；`insert_usage` 落库 + 重算调用 |
| `gateway/usage.rs` | 解析 `prompt_tokens_details.cache_write_tokens` / `input_tokens_details.cache_write_tokens`；加「写入是否已含在 prompt_tokens」的标记；读响应头拆 5m / 1h |
| `gateway/fallback.rs` | 把上游响应头传进用量采集（两条路径：非流式 + 流式 `UsageTap`） |
| `gateway/inbound/openai.rs` | 读入站 body 的 `prompt_cache_options.ttl`（兜底判定） |
| `commands/price.rs` | `price_upsert` / `price_preview` 的 IPC 参数加两档写价 |

**前端**：**无价目表编辑 UI 可改**（成本展示 `src/usage/*` 不动；若选 B 的可选提示，会动 `UsagePanel.tsx` 一行文案）。

**文档**：02（§8.3 公式 + 价目表来源行 + 已知限制、§13 版本）、03（**补任务卡** + 头头批准）、HANDOFF（§8 账本）。

**测试**：解析（OpenAI 字段 / Anthropic 字段 / 响应头拆档 / ttl 兜底）、换算（5m / 1h 两档 + **不双计** + 老行归 5m 后成本不变）、迁移 v10 up/down、老库补播、`cargo test --all-targets` 全绿。

---

## 6. 验收判据（草案）

**若选 A**

1. 一条模拟 Kimi 响应（`prompt_tokens` 含写入 + `prompt_tokens_details.cache_write_tokens` + `Msh-Usage-Cache-Write-Tokens-5m/1h`）→ 落库**两档写入 token 正确**、`cost_micros` 与**独立复算**逐笔一致。
2. **不双计**：同一 token 集合在「改公式前 / 改公式后」**成本不翻倍**（回归断言写死）。
3. **5m 默认档**：写入按输入价 → 与今天算出的金额**完全一致**（老行归 5m → 迁移前后 `cost_micros` 不变）。
4. **1h 档**：写入按 2× 输入价 → 与官方口径一致（独立复算比对）。
5. 老库跑迁移 v10 → 新列有值 / 老行成本不变 / `price` 补播新行且**不覆盖用户改过的价**。
6. `cargo test --all-targets` 全绿；功能面（路由 / 流式 / 熔断）零回归。

**若选 B / C**

1. 02 §8.3 已知限制写明**触发条件 + 幅度 + 默认档准确**三要素。
2. 用量面板提示文案与 02 口径**一致**（若做提示）。
3. 产品代码 / schema / 迁移**零改动**；`cargo test --all-targets` 仍全绿。

---

## 7. 边界（明确不做）

- **不改** R-1~R-8 改写清单；**不改** v1 入站协议（仍只有 OpenAI）。
- **不做** Anthropic 入站 / Responses 入站（02 §12 v2 预留）。
- **不**为了这个缺口**顺带开价目表 UI**（属账本 #17，需单独开卡 + 批准）。
- **不**改 Kimi 官方定价本身；**不**把「低估」包装成「精确」。
- **不**动 Copilot / WorkBuddy 两条反代链（其协议与计价不在本缺口范围）。
- **不**改 `usage_log` 的其它列、不引入第三方依赖。

---

## 8. 待头头拍板（**两条** —— 2026-11-29 **已裁决**）

| # | 决策点 | 建议 | 备选 | **裁决** |
|---|---|---|---|---|
| **Q1** | 修法方向 | **B：声明式（零代码，口径诚实）**，A 记为 backlog 并写死触发线 | **A：精确修**（schema + 采集 + 公式，≈0.5–1 人日）｜**C：不做**（连声明也不写） | **B** |
| **Q2** | 若选 A：价目表表达力 | **通用两档写价**（`cache_write_5m` + `cache_write_1h`，Kimi 之外将来也能填 Anthropic 等） | **Kimi 专用最小改动**（只加一列 1h 写价，5m 继续复用输入价） | **通用两档写价**（Q1 选 B 时**不生效**，作为将来触发 A 时的**预先裁决**） |

**裁决理由（头头 2026-11-29）**：Q1 选 B —— 触发面窄（`prompt_cache_options` 是 Kimi 私有扩展，通用 OpenAI 客户端不会传）、官方默认 TTL `5m` 下金额**已准确**、A 的风险集中在**全局换算公式与历史行语义**、且 v1 **没有价目表编辑 UI**（用户即便拿到精确值也改不了）；A 转为挂起并写死重开触发线（账本 #25）。Q2 预先裁决为「通用两档写价」→ 将来触发 A 时**不再重复裁决**。

> **批准口径**：头头回复后 → 更新 02（设计口径）→ 更新 03（补任务卡）→ 才动代码（AGENT.md §6-3）。
> **本次实际执行（B）**：只更新 02 §8.3 已知限制 + §13 **v0.40** → **不补任务卡、不动代码**；方案 A 挂账本 **#25**（🟡，含三条重开触发线）。
> **处置状态与后续动作**：`HANDOFF.md` §8 #24 / #25（本文件不维护进度）。
