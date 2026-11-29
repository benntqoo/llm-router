# T10 §10.1 第 8 列补格 —— Copilot `tool_calls` / 多轮上下文（2026-11-29 真机实测）

| 项 | 值 |
|---|---|
| 日期 | 2026-11-29 |
| 性质 | **补实测矩阵的两格**（HANDOFF §8 账本 **#8**）。**不是新功能** —— 只改**真机验收工具**（`src-tauri/examples/copilot_outbound.rs`），**不动任何产品代码** |
| 上游 | `https://api.individual.githubcopilot.com`（真实 Copilot 账号，OAuth token 自动续期） |
| 改动范围 | ① `src-tauri/examples/copilot_outbound.rs`（**仅示例工具**：抽出 `run_chat_with_body` + 新增 ⑥⑦ 两段实测）；② `docs/planning/02-technical-design.md`（§10.1 第 8 列两格 + §13 v0.37）；③ `docs/reviews/2026-11-29-copilot-matrix-cells.md`（本文件）；④ `HANDOFF.md`（§8 #8 勾销）。**未改 `src-tauri/src/**`、未改 `src/**`、未改 schema、未改产品行为** |
| 回归 | `cargo test --all-targets` → **539 通过 / 0 失败 / 4 ignored**；`cargo build --example copilot_outbound` → **0 告警** |

---

## 1. 结论先行

**两格全绿**：

| 格 | 结果 | 硬证据 |
|---|---|---|
| `tool_calls` | **✔ 已验证** | 上游回 `tool_calls` **1 条**：`function.name=get_weather`、`arguments={"city":"北京"}`（参数正确抽取）、**`finish_reason="tool_calls"`** |
| 多轮上下文 | **✔ 已验证** | 第一轮记住「紫罗兰七号」→ 第二轮问「那个词是什么」→ 回答**「紫罗兰七号」** |

**`reasoning` 字段对 Copilot 仍是 `n/a`**（不是「未测」，是**不适用**）：`gpt-4o` 家族不出 `reasoning_content`；上游目录里带 reasoning 的模型（`gpt-5.6-luna-free-auto`）走 `/responses` 端点，**不在 v1 收录范围**（§6.2.2 的收录规则）。

---

## 2. 为什么这两格之前是「未测」且现在能测

**外部前提已在上一轮打通**（见 `docs/reviews/2026-11-29-reality-check.md` §3.2）：Copilot token 自动刷新成功、模型目录 19 个可拉、真网关流式/非流式都通。**本轮补的是「改真机工具」那一步** —— 原工具 `run_chat` 的 body 是写死的单轮问答（`messages` 只有一条 user），发不出 `tools`、也发不出多轮历史。

### 2.1 改造方式（**只动示例工具**）

抽出 `run_chat_with_body(store, session, alias, build)` —— **body 由调用方给**，`run_chat` 变成它的一个特例：

```rust
async fn run_chat_with_body(
    store: &Arc<Store>,
    session: &CopilotSession,
    alias: &str,
    build: impl Fn(&str) -> serde_json::Value,
) -> Result<(usize, String, String), String>
```

两段新实测：

- **⑥ `tool_calls`**：`body` 带 `tools`（1 个 function `get_weather`，参数 `city`）+ `tool_choice=auto` → 解析 `choices[0].message.tool_calls`，打印 `function.name` / `function.arguments` / `finish_reason`。
- **⑦ 多轮上下文**：第一轮让其记住**自造词**「紫罗兰七号」→ 把第一轮的 user + assistant 两条**原样**塞进第二轮的 `messages` → 第二轮问「我刚才让你记的那个词是什么」→ 判第二轮回答**是否含该词**。

### 2.2 为什么这样验的是「联合属性」

矩阵判据是「这个**预设 + 网关改写（R-1~R-8）**之后能不能标 stable / partial」，不是渠道裸接口的属性 —— 与 `scripts/channel_matrix.py` 的口径一致（02 §10.1「执行方式」）。

链路确认（**代码实查，非推断**）：

| 环节 | 行为 | 位置 |
|---|---|---|
| 入站解析 | **只提取 `model` 与 `stream`**，其余字段原样保留 | `gateway/inbound/openai.rs:23`（`parse_chat_request`，注释明写「body 只做 JSON 级透传」） |
| 出站改写 | R-1 **只替换 `model`**；R-4 流式注入 `stream_options.include_usage`；**`tools` / 多轮 `messages` 不被触碰** | `providers/openai_compat.rs:46`（`build_outgoing_call`） |
| Copilot adapter | 复用上面这个通用改写器，**不重复实现** | `providers/copilot.rs:193` |

→ 所以这两格同时证明了：**网关的改写器不会把 `tools` 或多轮 `messages` 改坏**（这正是 T21 之前没验、但真实客户端一定会用到的东西）。

---

## 3. 真机证据

### 3.1 工具输出（`cargo run --example copilot_outbound`，全程真实上游）

```
⑥ tool_calls 实测（body 带 tools）
   请求已发出：tools（1 个 function）+ tool_choice=auto
   上游回 tool_calls 条数：1
   - function.name=get_weather｜arguments={"city":"北京"}
   finish_reason=String("tool_calls")
⑦ 多轮上下文实测（messages 带历史）
   第一轮回话：紫罗兰七号
   第二轮回话：紫罗兰七号
   判据（能否引用第一轮的「紫罗兰七号」）：**通过**
```

同一次跑里的既有判据（**未回退**）：

```
⑤ 经网关流式对话：**成功**｜SSE 帧数：7｜usage_log：status=success tokens=13/17 estimated=0 耗时=1635ms
⑤' 经网关非流式对话：**成功**
④ 出站请求：URL https://api.individual.githubcopilot.com/chat/completions
   R-6 四头 + authorization: Bearer ***（打码）
③ 模型目录：收录 19 个｜落库：新增 0 / 更新 19 / 禁用 0
```

### 3.2 `usage_log` 落库证据（新增 4 行，**全 `estimated=0`**）

| id | 模型 | status | prompt | completion | estimated | 耗时 | error | 对应实测 |
|---|---|---|---|---|---|---|---|---|
| 11 | gpt-4o-mini-2024-07-18 | success | 13 | 17 | **0** | 1635 ms | None | ⑤ 流式 |
| 12 | gpt-4o-mini-2024-07-18 | success | 13 | 18 | **0** | 2678 ms | None | ⑤' 非流式 |
| 13 | gpt-4o-mini-2024-07-18 | success | 60 | 14 | **0** | 3086 ms | None | ⑥ tool_calls（**prompt 明显更长 = tools 定义进去了**） |
| 14 | gpt-4o-mini-2024-07-18 | success | 26 | 5 | **0** | 1556 ms | None | ⑦ 第一轮 |
| 15 | gpt-4o-mini-2024-07-18 | success | 57 | 5 | **0** | 3014 ms | None | ⑦ 第二轮（**prompt 57 > 第一轮 26 = 历史带进去了**） |

> **prompt token 数本身就是旁证**：⑥ 的 60 > 普通一轮的 13 → `tools` 定义确实进了出站 body；⑦ 第二轮 57 > 第一轮 26 → 历史消息确实带过去了。

### 3.3 安全与边界自查

| 项 | 结果 |
|---|---|
| 渠道终态 | **`enabled=0`**、`meta_json={}`（Drop 守卫生效，AGENT.md §5.5「反代默认关闭」守住） |
| token 回显 | **无** —— 终端只打印 `Bearer ***`（打码）与模型目录 |
| 产品代码 | **零改动**（`src-tauri/src/**`、`src/**` 未触碰） |
| schema | **零改动** |
| `usage_log` | 正常落库（这是产品的正常行为，非副作用） |

---

## 4. 判据口径（本次定，后续复用）

| 格 | 判据 | **不**做什么 |
|---|---|---|
| `tool_calls` | 上游回 `choices[0].message.tool_calls`（且 `function.name` / `function.arguments` 有值） | **回空也是结论**（不重试、不换模型、不猜）；`finish_reason` 一并记录 |
| 多轮上下文 | 第二轮回答**包含**第一轮指定的**自造词** | 不用「你还记得吗」这类主观问法；**不改历史**（assistant 消息原样回传） |
| 两者都 | **经真网关打** | 不直连上游（否则验的不是「预设 + 网关」的联合属性） |

---

## 5. 遗留（**不在本卡范围**）

- **`reasoning` 字段对 Copilot 仍是 `n/a`**：所测的 `gpt-4o` 家族不出 `reasoning_content`；上游目录里带 reasoning 的模型走 `/responses` 端点，**v1 入站仅 OpenAI chat**（§5.1 红线）→ **不收录、不实现**。若将来 v2 支持 Responses 入站，需重测该格。
- **其它 7 列仍待真实 A 类渠道 key**（账本 #13）—— 本卡只补第 8 列。
- **`stable` / `partial` 标注**：矩阵判据是「全绿才能标 stable」；Copilot 列目前 `reasoning` 为 **n/a**（不适用 ≠ 未通过）→ **本卡不擅自给预设打标**（`tool_support` 字段的标注口径属 #13 的 A 类渠道判定，一并处理）。

---

## 6. 回归与提交

| 项 | 结果 |
|---|---|
| `cargo build --example copilot_outbound` | 通过，**0 告警**（改造过程中出现的 2 个告警已当场修掉） |
| `cargo test --all-targets` | **539 通过 / 0 失败 / 4 ignored**（与 T24 留档口径一致） |
| 提交 | 见 `git log --oneline --grep='矩阵'` |
