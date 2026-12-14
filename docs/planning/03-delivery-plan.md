# LLM Router — 开发计划与任务拆解（v1）

| 项 | 值 |
|---|---|
| 版本 | v0.1（草案） |
| 日期 | 2026-11-25 |
| 上游文档 | `02-technical-design.md`（技术设计）、`01-architecture-and-feasibility.md`（可行性） |
| 执行方式 | 头头本人用 MiniMax Code 开发；小满只做规划与审查。**本文档未改动任何代码或配置**。 |

---

## 1. 里程碑总览

```
M1 可用内核          M2 可观测           M3 可签到            M4 可反代          M5 可扩展签到
(网关+保险库+A类)    (用量+成本)          (HAR+调度+2站点)      (Copilot+WorkBuddy)  (声明式站点+目录+分组UI)
────────────────►  ────────────────►  ──────────────────►  ──────────────────►  ──────────────►
  约 4–5 周           约 1 周              约 2 周               约 2.5–3.5 周         约 1 周
       │                                                             │                    │
       └── M1 完成即可日常自用，后续里程碑并行推进 ──────────────────────┘                    │
                          （M4 的 WorkBuddy 半边付费前不可达 → T23 延后，不阻塞 M5）           ┘
```

| 里程碑 | 验收判据（可执行） |
|---|---|
| **M1** | ① pi 指向 `http://127.0.0.1:<port>/v1`，携带 client key，与 DeepSeek 完成一轮带工具调用的多轮对话；② `sqlite3 store.db ".dump" | grep -iE "sk-|Bearer "` 无明文命中；③ 重启应用后渠道与密钥仍可用；④ 别名冲突时 `/v1/models` 列表无重复 |
| **M2** | 一次流式请求后 UI 显示 tokens / TTFT / tokens·s⁻¹ / 估算成本，且 `usage_log.estimated` 标记正确（上游有 usage 时为 0） |
| **M3** | 指定 cron 触发两个站点签到：成功写 `checkin_result` 并通知；人为改坏模板后失败通知含原因；系统计划任务在应用关闭时仍触发 |
| **M4** | ① Copilot OAuth 全流程走通，30min 后自动刷新 token，流式对话经网关返回；② WorkBuddy 登录态可作为上游完成对话；③ 两渠道默认关闭，首次启用有 ToS 确认弹窗（**2026-11-28：判据③ 对 Copilot 已闭环**——T24 Copilot 半边完成；WorkBuddy 那半边等合规凭证） |
| **M5** | ① **新接一家平台签到不用改代码**：填一份声明式站点定义 → 建站 → 执行成功并**拿到积分**（断言不成立时判失败，不静默当成功）；② **目录可导入导出**（同一份目录导入两次 → 站点数不变；导出**不含凭据明文**）；③ **积分余额可查**，且与「本次拿到」**文案严格区分**；④ **UI 四组 tab**：一次只渲染当前 tab 的面板、选中项**重开应用仍在原地**、网关状态**任意 tab 常驻** |

M4 中 WorkBuddy 存在协议不确定性（T22 抓包），允许降级交付：仅"保活 + 额度查看"，转发降为 v2（见 §5 风险缓冲）。
**2026-11-28 更新**：WorkBuddy **付费前拿不到可用凭证** → **M4 判据②在付费前不可达**（HANDOFF §8 账本 #10）→ **T23 延后到付费后**；
**2026-11-28 追加**：**T24 Copilot 半边完成** → **M4 判据③ 对 Copilot 已闭环**（受限渠道默认关闭 + 首次启用强制 ToS 确认，**后端强制**、前端弹窗只是知情环节）；
**T25 / T26（= M5）不被此阻塞**，立即推进。

---

## 2. 任务拆解

> 卡片格式：**目标 / 产出 / 验收 / 依赖**。文件路径以 `02-technical-design.md` §1.2 目录结构为准。

### M1 — 可用内核

**T0 仓库初始化** `0.5d` · 依赖：无
- 目标：工程可跑。git init、Tauri 2 + React + TS 脚手架、axum 内嵌服务 hello world、`cargo test` / `npm run tauri dev` 双通。
- 产出：`src-tauri/`、`src/` 骨架；CI 留空。
- 验收：`npm run tauri dev` 打开窗口，`curl 127.0.0.1:<port>/healthz` 返回 200。

**T1 数据层** `1d` · 依赖 T0
- 目标：SQLite WAL + migration 框架 + 全部建表（02 §9 与 01 §4.4 的 DDL 全量）。
- 验收：`cargo test` 覆盖 migrate up/down；空库启动自动建表。

**T2 加密保险库** `2d` · 依赖 T1
- 目标：02 §5 全量。DPAPI/Keychain 主密钥、AES-256-GCM、Argon2id 可选模式、IPC 脱敏、回看命令。
- 验收：写入一条假 key 后 `strings vault.bin` 无明文；重启可解密；30s 自动遮蔽生效。

**T3 网关服务骨架 + 入站鉴权** `1.5d` · 依赖 T1
- 目标：axum 服务、`/v1/chat/completions`、`/v1/models`、client key 校验（SHA-256）、统一错误结构（02 §4.4）、Host 校验、限流。
- 验收：无 key 返回 401 统一结构；`/v1/models` 返回空别名列表。

**T4 出站适配器** `2d` · 依赖 T2
- 目标：`ProviderAdapter` trait + `openai_compat.rs` 通用实现（URL/头/body.model 改写，R-1~R-8 全部规则）+ 预设数据结构。
- 验收：单测覆盖每个改写规则（R-1/R-3/R-5/R-7 必测）；MiniMax 出站 URL 按 §4.2 口径拼接。

**T5 路由与别名** `1d` · 依赖 T3
- 目标：alias 唯一索引、route_group 四策略（priority/round_robin/cost/**sticky_session**）、未命中返回可用别名。
- 验收：route_group 命中/单别名命中/未命中三条路径单测通过；sticky_session 对同一 client_key+模型连续请求返回同渠道（多账号池场景）。

**T6 流式管道 + fallback + 熔断** `3d` · 依赖 T4 T5
- 目标：SSE 零缓冲直通、首字节前重试、客户端断连 abort 上游、熔断状态机、P-4 学习式兼容、P-7 `X-Routed-Via` 响应头注入、429 响应 `Retry-After`/`x-ratelimit-*` 解析进冷却参数。
- 验收：mock 上游可复现"首字节后失败不重试""断连取消上游""3 连败熔断""429 冷却时长遵循 Retry-After"四个场景（用内存 mock server 测试）。
- 追加（2026-11-26 头头裁决）：熔断状态**落库 + 重启恢复**（新增 `circuit_state` 表，02 §2.3/§9）+ 应用内 UI 展示（`circuit_status`）；限流冷却期内回 **429 + `Retry-After`**（02 §4.4）；熔断**时长可配置**（默认 60s、最小 1s，新增 `app_setting` 表）+ **手动解除熔断**。
- 追加二（2026-11-26 头头裁决）：**429 冷却上限可配置**（默认 60s、最小 1s，`app_setting.rate_limit_cooldown_cap_secs`）——冷却 = `min(max(指数退避, 上游 Retry-After), 上限)`，退避封顶同用该上限；回给客户端的 `Retry-After` 是**实际生效**的冷却秒数。

**T7 usage 采集** `1.5d` · 依赖 T6
- 目标：tee 解析 usage 帧、R-4 注入、estimated 估算入口（估算器本身在 T12）、`usage_log` 落库、per `(channel, account)` 的 RPM/RPD/TPM/TPD 计数与 `quota_json` 回写（限额自学习，02 §8）。
- 验收：流式/非流式各一条用例，usage_log 字段与上游返回一致；429 触发后 quota_json 记录更新。
- 落地（2026-11-26）：一条 `usage_log` = **一次出站尝试**（fallback 试 N 个候选 = N 行；未到达任何候选的失败不写）；流式走**旁路 tee**（转发字节的同时在副本上扫 SSE 帧找 usage 帧、记 TTFT，不缓冲全量），非流式直读响应体 `usage`；上游没回 usage 才走估算入口（`estimated=1`，失败行不估 token；估算器本体在 T12）；`usage_log` 增 `account_id`（schema v7，幂等补列），API Key 型渠道按需补建默认账号 `acct_default_<channel_id>`；四个窗口（RPM/TPM 近 60s、RPD/TPD 按 UTC 日界）从 `usage_log` 派生；429 的 `x-ratelimit-limit-*` 学进 `account.quota_json`（**只收紧不放宽**，`last_rate_limit` 记上游报的事实）。口径见 02 §8.1/§8.2（v0.6），验收留档 `docs/reviews/T7-usage-capture.md`。

**T8 A 类预设 + 自定义渠道** `1.5d` · 依赖 T4
- 目标：02 §6.1 的 7 个 profile 数据 + "自定义 OpenAI 兼容渠道"表单（base_url/路径模板/鉴权样式/group_id）。
- 验收：预设渠道选中后仅剩"填 key"一步；自定义渠道可保存并出现在 `/v1/models`。
- 落地（2026-11-26）：7 个 profile 全部接入 UI（DeepSeek/Kimi/GLM/MiniMax 国际/MiniMax 国内/百炼/硅基流动），每个预设带一条**默认模型建议值**（公开常识值，**未实测、可改**）→ 选预设即预填 base_url / 路径模板 / 鉴权样式 / include_usage 注入，**只剩填 key**；自定义渠道表单字段落到 `channel` 行 + `channel.meta_json`（base_url / 路径模板 / 鉴权样式 `bearer`｜`custom_header` / GroupId / include_usage 开关 / 额外固定头 / 模型别名），保存后别名**立即**出现在 `GET /v1/models`；密钥不进渠道行，一律走保险库；表单里删掉的模型**置 disabled 不物理删除**（保 `route_member` 编排）；`meta_json` 走**整份替换**语义，字段 `null` 统一解释为"不覆盖"。口径见 02 §6.1.1/§6.1.2/§9（v0.7），验收留档 `docs/reviews/T8-preset-and-custom-channel.md`。

**T9 UI 第一轮** `3d` · 依赖 T1–T8（可部分并行）
- 目标：渠道列表/编辑、密钥录入与回看（30s 遮蔽）、模型别名管理、client key 管理、`/v1/models` 预览。
- 验收：从零配置一个 DeepSeek 渠道 + client key ≤ 3 分钟。
- 落地（2026-11-26）：渠道面板支持**模型别名多行管理**（增删行 / 逐条启用）、渠道启用开关与优先级；保险库面板的密钥录入改为**下拉选已有渠道**（按 `channel_id` 挂载，不再按名字兜底建占位渠道），回看维持 **30s 自动遮蔽**；client key 支持**标签与限额**（rpm / 每日 tokens）编辑；新增「模型预览」面板——**与网关 `GET /v1/models` 同源**（同一条查询，另写一份必然漂移）+ 客户端接入片段；跨面板数据变更用**事件总线 + 5s 轮询兜底**广播，避免"渠道说密钥已录入、保险库说 0 条凭据"的自相矛盾；02 → v0.8（§6.5 注明 pi 实连归 T10、新增 §6.6 UI 面板口径）。**验收判据实测：从零配置 DeepSeek 渠道 + client key = 7.1 秒**（脚本驱动，含自动化等待；人工路径仅 1 次粘贴 + 3 次点击 + 1 次滚动，上限 3 分钟）；验收留档 `docs/reviews/T9-ui-first-round.md`。

**T10 实测矩阵（A 类 7 列 + pi 接入）** `1.5d` · 依赖 T9
- 目标：跑 02 §10.1 矩阵前七列；用 pi 实连并产出接入文档片段（02 §6.5 补全）。
- 验收：矩阵填写完整并落库到 `docs/reviews/channel-matrix-*.md`；pi 一轮带工具调用对话成功。
- 落地（2026-11-26）：**pi 实连通过**——官方 `pi.dev/install.ps1` 装 managed Pi **1.6.1**（系统 Node v22.16.0 不满足 ≥22.19.0，用**脚本自带的** `Install-NodeStandalone` 装独立 Node v22.23.5，**不动用户 Node 环境**）；`scripts/pi_models.py` 从应用库直读别名生成 `~/.pi/agent/models.json`（`apiKey` 写 `$LLMR_CLIENT_KEY`，**不留明文**），`pi --list-models llm-router` 正常列出别名；**一轮带工具调用的对话经真网关成功**（模型出 `read` tool_call → pi 执行真实工具 → 结果回传 → 模型收尾；网关 **2 次请求**、**2 条 `usage_log`** `status=success estimated=0`；上游侧看到的是**渠道密钥**而非 client key）。02 §6.5 按 pi 自带 schema 与官方文档**重写**（不再是"未验证"占位）。矩阵侧：`scripts/channel_matrix.py` 执行器建成（经网关跑 6 项，预设名单由 `cargo run --example presets` 导出，**不在 Python 侧抄**），在本地 mock 上**经真网关 6 项全绿**，产物 `docs/reviews/channel-matrix-2026-11-26-mock.md`。**A 类 7 列真实矩阵仍待真实 API Key**（本机无任何 A 类渠道密钥，`channel` 表为空），未测单元格一律标「· 未测」，**不猜测渠道能力**。验收留档 `docs/reviews/T10-channel-matrix-and-pi.md`。（**2026-11-26 头头决定：先不测真实上游**——该部分按**挂起**收口，非阻塞；连带 M1 判据 ① 的「真实 DeepSeek 对话」同样挂起，解除条件 = 拿到任一 A 类渠道真实 key。）

**T11 安全验收** `0.5d` · 依赖 T2 T3
- 目标：02 §10.2 四条判据全过。
- 验收：判据记录进 `docs/reviews/security-check-m1.md`。
- 落地（2026-11-26）：**四条判据全过**。① 库内明文：逻辑 dump（199 行）+ `store.db` 主库 + **`-wal`/`-shm` 原始字节**三层扫描 → **明文凭证命中 0 条**（结构性命中 26 条全是 DDL 注释与 `kind='api_key'` 枚举值）；被测库是**已实际录过密钥**的库（1 渠道 + 1 凭据 + 1 client key + 53 条 usage_log），不是空库。② `vault.bin`（596 B）原始字节 + 十六进制视图 + 可打印片段三重扫描 → 0 命中。③ 日志：3 条含敏感键的日志行**全部** `"authorization":"***"`，两个已知明文凭证都不在 stdout/stderr；401 请求不打上游。④ 绑定策略：`0.0.0.0` + 无 client key ⇒ **进程退出 + 端口不监听 + 明确告警**；反向用例（有 client key）正常启动。**过程中补齐一处规范缺口**：02 §5.2 承诺的「日志中间件全局脱敏」**此前从未接入**（T2 §7 记着"随 T3 接入"，T3 已过但一直没接，`vault::redact` 只被自己的单测调用），本轮新增 `gateway::logging::request_log`（敏感键值一律 `***`、请求体不落日志）并挂到 `gateway::server::router()`。四条判据固化为**只读**执行器 `scripts/security_check.py`（命中项分"明文凭证命中 / 结构性命中"两类，对应 T2 §6 提案 1+3；**AGENT.md §9 原文未改**，正式口径仍待裁决）。回归 `cargo test` → **291 项全绿**（新增 3 条脱敏单测），0 失败 0 告警。02 → v0.10（§10.2 补执行口径、§1.2 补脚本）。验收留档 `docs/reviews/security-check-m1.md`。

> M1 合计 ≈ 18.5d（约 4 周，含缓冲）。

### M2 — 可观测

**T12 本地估算器** `1d` · 依赖 T7
- tiktoken-rs 包装；国产模型标 estimated=1。验收：无 usage 渠道强制走估算路径。
- 落地（2026-11-26）：**验收通过**（e2e + 真机双证）。新增 `gateway::estimator::TiktokenEstimator`（**tiktoken-rs 0.12.1**，编码表 crate 内嵌、运行期不联网），**产线默认估算器**由字符启发式（字符数/4）换成 tiktoken（`CharRatioEstimator` 保留为轻量回退与单测基准）。编码选择：**o200k 家族**（gpt-4o/gpt-4.1/gpt-5/o1/o3/o4/gpt-oss）走 `o200k_base`，**其余全部**（含全部国产模型）走 `cl100k_base`；`is_approximation(model)` 把「国产模型只能近似」写成可查询事实（供 T13 成本换算与 T14 UI 取用），估算值**一律 `estimated=1`**、不参与预算告警（R7），上游已给的精确值**一律不被覆盖**。口径细化回填 02 §8.1（v0.11）：估算入口分**四种情形**——上游给全（原样用，`estimated=0`）/ 上游没回（全估，`estimated=1`）/ 上游**缺一项**（**只补缺的那一项**，另一项仍用上游精确值，`estimated=1`；"缺失"= usage 对象里没有该键，**值为 0 不算缺失**）/ 出站失败（不估 token）。e2e：升级"无 usage 走估算路径"用例（落库数**精确等于** tiktoken 计数，且**不等于**字符启发式计数）+ 新增"上游缺一项只补缺失侧"用例；既有 5 条行为不变。**真机**：应用实跑 → 真网关 → **不返 usage** 的 mock 上游 ⇒ 落库 `prompt_tokens=21 completion_tokens=12 estimated=1 status=success`（同提示词字符启发式只会给 ~8 ⇒ 确实走的是 tiktoken），而上游给了 usage 的行仍是 `estimated=0`。回归 `cargo test` → **299 项全绿**（新增 7 单测 + 1 e2e），0 失败 0 告警。代价：调试版二进制 24.2 MB → **32.2 MB**（内嵌 BPE 表）。验收留档 `docs/reviews/T12-token-estimator.md`。

**T13 价目表与成本换算** `1d` · 依赖 T7
- `price` 表 + 预填国产牌价 + `cost_micros` 换算。验收：单测覆盖"输入+输出+缓存读"三价换算。
- 落地（2026-11-26）：**验收通过**。新增 `store::price`（查表 / `*` 通配匹配 / 三价换算 / CRUD / 播种 / 改价后重算历史）与 `commands::price`（IPC 列/改/删/重算/试算）；`insert_usage` **落库时**算出 `cost_micros`（**没命中价目 → NULL（未知），不是 0**）；v8 迁移 `INSERT OR IGNORE` 播种 **47 行**预填牌价（覆盖 `deepseek`/`kimi`/`glm`/`dashscope`/`minimax_cn`/`siliconflow` 六家，**取自厂商官方页面**，快照 2026-11-26，不覆盖用户改过的价）。口径细化回填 02 §8.3（v0.13）：缓存命中有独立档价**只计一次**（它已含在 `prompt_tokens` 里）、缓存写按输入价、**总额**四舍五入一次、`0`（免费）与 `NULL`（未配置）必须可区分、估算行照样算成本、改价后历史一并重算。证据：**单测 12 条 + e2e 真网关全链 1 条**（三价同时参与，`cost_micros == Some(108)`）+ **真机**（真实二进制启动 → schema v8 → 查库 47 行价目）+ **真实上游**（OpenRouter 免费模型真上游，真实 token 数 → `cost_micros` 与**独立复算**逐笔一致：536 / 64 / 491 / 509 micros）四证。回归 `cargo test` → **321 项全绿**（e2e 6→7），0 失败 0 告警。验收留档 `docs/reviews/T13-price-and-cost.md`。**已知限制**：分段/峰谷/priority 等多档价无法用"每模型一组三价"表达；`minimax_intl` 按 USD 计价不做汇率折算 → 不预填；OpenRouter 免费档限流重（429），真实上游实测要按"择期可复现"看。

**T14 聚合与图表 UI** `3d` · 依赖 T12 T13
- 四维聚合 SQL + React 图表（按天/渠道/模型/客户端）。验收：M2 判据。
- 落地（2026-11-26）：**验收通过**。新增 `store::analytics`（四维聚合：日 / 渠道 / 模型 / 客户端，每桶 13 项指标——请求数 / 三态计数 / 五类 token / 总 token / **已知成本合计** / **成本未知行数** / 估算行数 / TTFT P50·P95 / 输出速度；分位用**最近秩法**；输出速度按耗时加权，**耗时为 0 → NULL**）+ `commands::usage`（`usage_aggregate` / `usage_recent` 两个 IPC）；新增 `src/usage/`（手写 **SVG** 条形图 + 用量统计面板：维度 / 时间窗 / 度量切换 + KPI + 聚合表 + 最近请求明细），**不引第三方图表库**（包体不变，gzip 56.38 kB）。口径细化回填 02 §8.4（v0.14）：**「已知成本合计为 0」不等于「不花钱」**（未配牌价的行单独计数）、**合计桶不受桶数上限影响**、**可空列 COALESCE 成 (未记录)**。证据：**后端单测 17 条 + e2e 真网关全链 1 条**（流式+非流式 → 四维聚合逐项对账，速度按该行自己的耗时复算）+ **前端单测 10 条**（`node --test`，含「成本 NULL → 未知 ≠ ¥0」）+ **真机**（真实应用 → 真网关 → mock 上游 5 次请求 → 5 行流水 → 面板显示 tokens 229 / TTFT P50·P95 = 186·201 ms / 44.9 tok·s⁻¹ / 成本 ¥0.000221 元（另有 1 行未知）/ 来源「精确」；**四个维度逐一截图**）四证。回归 `cargo test` → **340 项全绿**（e2e 7→8），0 失败 0 告警；`npm run build` 通过。验收留档 `docs/reviews/T14-usage-aggregation.md`。**顺带修掉一条既有随机失败断言**（client key 长度恒为 43 → 实为 42~43，概率约 1.2% 随机失败）。**已知限制**：**价目表编辑 UI 不在本卡**（任务卡只写聚合 + 图表；M2 判据只需成本可显示），另排一张卡。

> M2 合计 ≈ 5d。可与 M3 并行。

### M3 — 可签到

**T15 HAR 导入与模板化** `2.5d` · 依赖 T1
- HAR 1.2 解析、变量标记向导、模板存储。验收：导入一个真实 HAR 并标记 2 个变量成功。
- 落地（2026-11-27）：**验收通过**。新增 `checkin::har`（**自写 HAR 1.2 子集解析**：只取 request 的 method/url/headers/queryString/postData 与 response.status，**响应体与响应头一律丢弃**——实测签到响应的 `Set-Cookie` 带 csrf 密文）+ `store::checkin`（`checkin_site` 读写）+ `commands::checkin`（4 个 IPC：导入/保存/列/删，各带可测 `_of` 版本）+ 前端 `src/checkin/`（导入向导四步）。**密文边界**（AGENT.md §5.3）：导入视图里敏感值一律 `***`（**响应密文与请求原值都不出 Rust 进程**）→ 保存时前端只回传**路径 + 标记清单**、Rust 重新读盘解析（导入态不驻留内存）→ 敏感取值写保险库 `credential`（`kind = cookie` / `access_token`）、模板里只留占位符 → **落库前自检模板不得残留被标记字段原值**（命中即拒绝保存）。**未标记的敏感字段自动补齐为 `auto_*` 变量**（留在模板里=明文落库，丢掉=重放必失效）；**Cookie 子项一律按密文处理**（实测 `cna`/`ssxmod_itna` 这类名字不含关键词的子项同样是会话态）。**归属渠道**（头头 2026-11-27 裁决方案 A）：标站点的凭据挂在一个渠道上（选既有或按站点名新建 `provider=custom`）。证据：**单测 24 条**（解析/掩码/零明文/重录替换/删站点连带清凭据/渠道解析）+ **e2e 3 条**（**Playwright 1.58.0 实抓** ModelScope 的真实 HAR 脱敏成可提交夹具：12 条 entry、entry 0 = `GET /api/v1/users/login/info` **401**、**Cookie 8 项且不带 csrf**——csrf 是服务端下发后续请求才带）+ **前端单测 12 条** + **真机四证**（真实应用 + 真实抓包文件 + UI 自动化：导入 → 标 2 个 → 保存 → 提示「已保存：8 个变量」；库内 `checkin_site` 1 行 `enabled=0`，模板 Cookie 头整条占位符化，8 条凭据 `kind=cookie`；**`store.db`/`-wal`/`-shm`/`vault.bin` 四层扫描明文命中 0**）四证。回归 `cargo test --all-targets` → **367 项全绿**（311 单元 + 56 e2e），4 ignored，0 失败 0 告警；`npm run build` 通过（30 modules，gzip 58.92 kB，**新增运行时依赖 `@tauri-apps/plugin-dialog`**——原生文件选择框）。口径见 02 §7.1.1/§7.1.2 + §13（v0.15），验收留档 `docs/reviews/T15-har-import-and-template.md`（真机截图 `app-ui-t15-checkin.png` / `app-ui-t15-fields.png`）。**已知限制**：csrf 会轮换而模板只固化录制那一刻的 Cookie（重录 HAR 才更新，属 T16/T18）；base64 请求体不改写；JSON 路径断言属 T16；**未对真实站点发过签到请求**（属 T18）。

**T16 重放引擎** `2d` · 依赖 T15
- 变量注入、请求重放、响应断言（状态码 + JSON 路径）、错误分类。验收：单测 3 场景（成功/断言失败/网络失败）。
- 落地（2026-11-27）：**验收通过**。新增 `checkin::replay`（`inject` 变量注入 → `ReplayEngine::replay` 重放 → `check_assertion` 断言 → `evaluate` + `refine_by_status` 错误分类）+ `store::checkin` 的 `checkin_result` 读写（`insert_result` / `list_results`）。**变量注入**：敏感变量按 `credential_id` 从保险库解密、非敏感变量用 `default`，替换发生在**值内部**（整个头 / Cookie 子项 / query / JSON body 叶子）；**缺凭据不发请求**（`credential_missing`）；**未知占位符拒绝重放**（`template_invalid`）。**请求构造**：**query 以模板 `request.query` 数组为准重建**（HAR 的 `url` 自带 query 与 `queryString` 重复，先剥 URL 再重建，否则参数发两遍）、**剔除 `Host` / `Content-Length`**（由客户端按实际 URL 与请求体生成）、连接 10s / 整请求 30s、**引擎自己不重试**（重试与冷却属 T17）。**断言**：`assert.status` 是**期望状态码**（不是"录制时的状态码"）+ 新增可选 `assert.jsonPaths`（点号路径 + 数组下标 + `equals`），二者「与」关系，**旧模板兼容**（新字段一律可选）。**错误分类** 8 类：`success` / `assert_failed` / `network_error` / `credential_missing` / `template_invalid` / `credential_invalid`(401·403) / `rate_limited`(429) / `http_error`，每类带「可重试」标记（沿用 02 §3.3 判据）；**不猜验证码**（不内置验证码识别）。**结果落库**：`ok = 1` 仅当 `success`，`message` 是可直接用于通知的中文原因；**响应体不进库**（只在内存留 512 字节片段，防 csrf / token 密文落库）；`reward_json` 留空（积分回写属 T18 / T17）。证据：**单测 16 条**（注入 / 断言 / 分类 / 未知占位符 / query 重建 / Host 剔除）+ **e2e 4 条**（真 mock 上游跑全链，用的是 **T15 的真实产物**：真实抓包夹具 → 真实模板 → 真实保险库）+ **真机验收**（`cargo run --example checkin_replay_demo`：一条命令走完「真实抓包 → T15 存模板 → T16 重放 → 落结果 → 零明文核对」；5 场景实测：成功 `success` / JSON 路径不符 `assert_failed` / 上游 401 `credential_invalid` / 连不上 `network_error`（可重试）/ 缺凭据 `credential_missing`；**上游收到的 Cookie 是保险库里的真值**（占位符一个没发出去）、**缺凭据与网络失败时上游请求数不增加**、`checkin_result` 5 行 `ok` 标记一致、**库 + 保险库明文命中 0**）四证。回归 `cargo test --all-targets` → **388 项全绿**（328 单元 + 60 e2e），4 ignored，0 失败，**0 编译告警**；`npm run build` 通过（30 modules，gzip 58.92 kB，**T16 零前端改动**）。口径见 02 §7.1.3 + §13（v0.16），验收留档 `docs/reviews/T16-replay-engine.md`。**已知限制**：导入的模板带着**录制时的状态码**（ModelScope 匿名态 = 401，真实成功是 200）→ **用户必须自己改**（无断言编辑 UI，已记 backlog，T18 站点插件会带正确断言）；csrf 会轮换而模板不自己刷新（重录 HAR 才更新）；**无 UI 触发入口**（「立即执行一次」属 T17 / T18）；**未对真实站点发过签到请求**（属 T18）。

**T17 调度器 + 系统兜底** `2d` · 依赖 T16
- cron 调度、Windows 计划任务/launchd 注册、错过补签。验收：关闭应用后计划任务仍触发并补签。
- 落地（2026-11-27）：**验收通过**。新增 `checkin::cron`（**经典 5 字段**归一化补秒位 + `last_due_at`/`next_due_at` + `CronShape` 六类形状）、`checkin::scheduler`（`due_of` 去重判定 / `run_due_sites` / `run_ticker` 每分钟 tick / `run_now`）、`checkin::system`（Windows `schtasks` 注册·查询·列表·注销 + macOS launchd plist + 其它平台 stub）、`checkin::cli`（`--checkin-once [--site <id>]`：**不起 UI、不起网关**，跑完退出）；`commands::checkin` 增 4 个 IPC（`checkin_set_schedule` / `checkin_run_now` / `checkin_results` / `checkin_system_sync`），`SiteSummary` 扩 7 个调度字段；前端 `src/checkin/schedule.ts`（纯函数：cron 拆字段 / 校验 / 中文说明 / 相对时间）+ 签到面板**调度区**（cron 输入 + 启用开关 + 「立即执行」+「同步系统兜底任务」+ 最近执行记录表）。**调度模型**：每分钟 tick（对齐整分钟 +3s 偏移），`cron` crate 解析，**本地时区** `chrono::Local` 解释；**去重**：`due_at` = 最近一次应触发时刻（≤ now），`last_attempt` = 最近一次尝试（**成败都算**）的 `checkin_result.ts`，`last_attempt >= due_at` → 本周期跳过（**落库去重 ⇒ 跨重启成立**）；**失败不在同周期重打上游**（要立刻再试用「立即执行」）；**补签**：应用启动 / 每分钟 tick / 计划任务唤起**三处走同一套判定**；**系统兜底**：每个「启用 + 有 cron」的站点注册**一个**计划任务 `LLM Router Checkin - <site_id>`（动作 `"<exe>" --checkin-once --site <site_id>`），cron → `/sc minute /mo N`（含 `*` → 每 1 分钟）/`hourly`/`daily`/`weekly` 映射，**未识别表达式退回每天一次**（宁可多跑不可漏跑）；macOS 用 launchd plist（`StartCalendarInterval`/`StartInterval`）。**真机实测揪出并修掉两个真 bug**：① `* * * * *` 被归进"未识别 → 每天一次"，会把每分钟降级成每天 → **兜底漏跑**（已修 + 回归单测）；② 注销靠**匹配 schtasks 错误文案**判"任务不存在"，而文案随系统语言变（英文 `ERROR: The system cannot find the file specified.` / 中文 `错误: 系统找不到指定的文件。`）→ **漏判成注销失败**（已改成**先查后删**；顺带把系统命令输出改成按 **OEM 代码页**解码，无控制台 GUI 进程里的 GBK 输出不再出乱码）。证据：**单测 20 条**（cron 9 + scheduler 9 + 判定口径）+ **e2e 6 条**（`tests/checkin_scheduler_e2e.rs`：每周期一次 / 漏周期补签 / 停用不跑 / 单站点限定 / **Windows 计划任务真实注册·查询·注销** / 频率映射）+ **前端单测 11 条**（`node --test`）+ **真机四证**（真实应用 + 真实 UI 自动化填 cron → 勾启用 → **真实计划任务注册**（动作实测指向应用自身 exe）→ **关掉应用** → 计划任务在 02:04:01 / 02:05:01 **持续触发**，每次都带**保险库里的真值 cookie**，上游命中、结果落库 `ok=1`、`Last Result: 0`；**补签**：cron `0 9 * * *`（当天 09:00 已过）在应用关闭时由 CLI **补签执行**成功；**去重**：同周期再跑 → "跳过（本周期已跑过）"；**跨重启**：应用启动的首次 tick 对两个站点都判跳过，**不重打**；**库/WAL/SHM/vault 四层扫描明文命中 0**）四证。回归 `cargo test --all-targets` → **414 项全绿**（348 单元 + 66 e2e），4 ignored，0 失败 **0 编译告警**；`npm run build` 通过（31 modules，gzip 61.45 kB）。口径见 02 §7.2.1 + §13（v0.17 / **v0.18 真机修订**），验收留档 `docs/reviews/T17-scheduler-and-system-fallback.md`（真机截图 `app-ui-t17-schedule.png`）。**已知限制**：**导入的模板带着录制时的状态码**（ModelScope 匿名态 401 vs 成功 200）→ 用户必须自己改（**无断言编辑 UI**，backlog，T18 站点插件会带正确断言）；csrf 会轮换而模板不自刷新（重录 HAR 才更新）；**未对真实站点发过签到请求**（属 T18）；Windows 计划任务默认**「仅当用户登录时运行」**（用户注销则不触发）；macOS launchd 分支**未在真机验证**（本机是 Windows）。
- **落地（2026-12-14）：系统兜底按头头指令移除。** 头头指令「**应用没有启动时不能使用 windows 计划任务，这样侵入式调用很影响用户环境**」→ 判定注册系统对象属**擅自修改用户操作系统环境**，侵入性不可接受 → **方案 A（完全移除）**，头头拍板「接受『不开应用 = 不签到』这个代价，不做替代」。改动：**删 `checkin::system` 整模块**（Windows `schtasks` + macOS `launchd` + stub，约 450 行）、**删 `checkin_system_sync` IPC**、`SiteSummary` **减 4 个 `systemTask*` 字段**、前端删「同步系统兜底任务」按钮 + `describeSystemTask`、**删 `CronShape`**（只为计划任务频率映射而存在）、**删 2 个真机计划任务 e2e 用例** → **代码净减少约 960 行**。**保留** `--checkin-once` CLI（通用一次性入口，**不注册任何系统对象** → 零侵入；用户可手动跑补签）。**关键取舍已核**：「错过补签」原本是「应用启动 + 每分钟 tick + 计划任务唤起」**三处走同一套判定** → 去掉第三处**还剩两处**，**补签语义完整保留**（只是触发者从「系统定时唤起」变成「用户打开应用」）；**失去的只有**「用户不开应用就完全不签到」（下次打开补最近一个周期，更早的不补）。**已执行的止损**：本机两个 `LLM Router Checkin - *` 计划任务已 `schtasks /delete /f` 注销（复核 = 0 个）—— **代码仍会重新注册**，故必须配套改码。连带闭环账本 **#21**（🔴→✅）、**#19**（🟡→✅，launchd 分支随机制消失、无从验）与 **#20**（🟡→✅，「仅当用户登录时运行」这条待办随「不再注册任何系统对象」整体作废）。口径 02 **§7.2 / §7.2.1 §3 §4 §5** + §13 **v0.44**；留档 `docs/reviews/T17-drop-system-scheduled-task.md`；提案 `docs/reviews/proposal-drop-system-scheduled-task.md`。

**T18 站点插件 ×2** `2d` · 依赖 T16 T17
- **站点清单已指定（头头 2026-11-26 裁决）：ModelScope（魔搭）+ MiniMax Code（网页版）**。
- 两站正好覆盖 01 §1.1 模块 C 要求的两种签到形态：
  - **ModelScope**——平台**自己的公开接口**，`GET /api/v1/users/login/info` 触发当日签到、
    `GET /openapi/v1/magicubes/transactions` 对账；不逆向客户端、不构造签名。
    领到的魔粒可用于 ModelScope 的 API-Inference，是本项目"签到的额度直接进同一渠道池"最直接的一站。
  - **MiniMax Code（网页版）**——每日 400 积分（第 4/7 天各 1000），浏览器自动化型：
    复用登录态点账户菜单的「每日签到」。
- **合规约束（AGENT.md §5.7）**：签到撞到验证码 = 失败并通知；**不做**指纹伪造、验证码绕过、签名伪造。
  据此已排除的候选：Qoder CN（签到链要 COSY 签名）、Loomy（账号域 HMAC-SHA1，AK/SK 为客户端安装包内置常量）。
- 验收：M3 判据。
- 落地（2026-11-27）：**失败路径 + MiniMax Code 成功路径已验收通过；ModelScope 成功路径待头头的网页会话 Cookie**
- 落地（2026-11-27，第三轮）：**ModelScope 成功路径已验收通过**（登录态口径从「手抄 Cookie」改成「**访问令牌** `ms-…`」）。头头反馈：「cookies 只能手动输入吗？……并不是所有人都会获取 cookies」→ 魔搭的**开放平台访问令牌可直接当网页会话用**（`Cookie: m_session_id=<令牌>` → `GET /api/v1/users/login/info` 即触发当日签到），且**同一个令牌就是 `/openapi/v1/*` 的 Bearer** → **一个令牌，签到 + 魔粒全包**；判别规则（纯函数 + 单测）：密文**含 `=`** → 原始 Cookie 头（老路保留），**不含 `=`** → 访问令牌。**两条走不通的路（都不内置，实现已全部撤销）**：①「让应用开浏览器自动登录魔搭」——真机实测 Chrome 挂「自动测试软件正在控制 Chrome」、滑块报 `验证失败（error:22phmt）` **根本没渲染**（魔搭人机验证**专门拦自动化浏览器**），而**反检测 / 绕验证码撞 AGENT.md §5.7 红线**；②「浏览器接管会话」——凡是我们能读 Cookie 的浏览器都是被自动化控制的浏览器，登录同样过不了人机验证 → 辅轨 `session` 动作 / `run_secret` / IPC / 前端按钮**已全部删除**。**真机证据**：访问令牌 → **HTTP 200**、`Success=true`、`Message="success"`、**277 ms** → 落库 `checkin_result` id=10 `ok=1`。**魔粒流水真实形状已收敛**（`GET /openapi/v1/magicubes/transactions` → 200）：`data.records[]`，**金额 = `total_amount`**、**日期 = `gmt_created`**（只有日期）、**类型 = `type`**、**规则 = `rule_key`**；当日实测三条 → `daily_active` **200**（每日签到那一笔）+ `infocomplement_profile_experience` 50 + `infocomplement_email_verification` 50（**一次性资料奖励，不算进签到奖励**）；**网页会话 Cookie 也能开 `/openapi/v1/*`**（与 Bearer 回同一份流水）。**奖励口径改为「签到前后差值」**——站点**不返回**「今日魔粒 / 已领」信号（签到响应体只是用户资料，含 `GitlabAccessToken` 等敏感字段 → **插件不存响应体**），而当日那条 `daily_active` **整天都在** → 直接取当日总额会把**同一天的第 2、3 次运行**当成新到账、**额度池重复计数**；故取**差值**：> 0 = 本次到账（回写额度池），= 0 = 判**「今天已领过」**（`points=null`、**不回写**，与 MiniMax Code 口径一致）。真机当天跑的是**已领过分支**（`ModelScope 签到成功（今天已领过：当日每日签到魔粒 200，本次没有新增）`，`reward_json=NULL`）；**「差值 > 0」分支待次日首次运行**（02 §7.4 §5）。回归 `cargo test --all-targets` → **449 项全绿**（373 单元 + 76 e2e），4 ignored，0 失败 0 编译告警；前端 **44/44**；`npm run build` 通过（32 modules，gzip 62.78 kB）。。新增 `checkin::plugin`（`SitePlugin` trait + `builtin()` / `builtin_catalog()` + `parse_config()`）、`checkin::reward`（`Reward { amount, unit, raw }`，**`raw` 只留数值与布尔**——字符串可能是 csrf/token 一类密文）、`checkin::sidecar`（辅轨 **CLI 协议**客户端：起 Node 进程跑一个动作、**stdout 吐 JSON**、用完即退）、`checkin::sites::modelscope`（`evaluate_signin` **断言 JSON 业务字段 `Success`** + `extract_reward` 候选路径）、`checkin::sites::minimax_code`（走辅轨 + `class_for` 失败码映射 + 登录交接）、`store::account`（积分回写 `account.quota_json`，**合并写**：只改 `points`/`unit`/`source`/`updated_at`，**不动**限额字段）；`checkin::scheduler` 按 `plugin` **分派**（`har` → 重放引擎 / 内置 → 插件 / 未知 → `template_invalid`）并把 `reward` 写进 `checkin_result.reward_json` + 回写账号；`commands::checkin` 增 **7 个 IPC**（`checkin_builtin_sites` / `checkin_add_builtin_site` / `checkin_set_credential` / `checkin_plugin_login` / `checkin_sidecar_health` / `checkin_site_reward`）；前端新增「**内置站点插件**」区块 + 调度表「登录态」列 + `src/checkin/plugin.ts` 纯函数。**归属口径**：内置站点建站时建**占位渠道**（`provider='custom'`）→ 取 §8.2 默认账号 `acct_default_<channel_id>`（`credential.channel_id` / `account.channel_id` 都是 NOT NULL 外键）；**登录态明文只进保险库**，不回显、不进日志。**辅轨**：`sidecar/index.mjs`（`health` / `login` / `checkin` 三动作，**优先系统 Chrome**（`channel:"chrome"`，**不下载 150MB**）→ 回落自带 chromium，**持久化 profile**；**结果以页面自己的 `/signin/claim` 响应为准**，不解析 DOM 里的数字；`AlreadyClaimed`/`claim_result=2` 判「今天已领」≠ 失败）。证据：**Rust 单测 21 条**（reward 3 + plugin 3 + sidecar 2 + modelscope 6 + minimax_code 2 + account 5）+ **e2e 9 条**（`tests/checkin_plugin_e2e.rs`，mock 上游跑全链：**上游真的收到保险库里的 Cookie**、积分 400 三处落点一致、**查不到魔粒时签到仍成功**、**没凭据时上游请求数 0**、**站点行里没有明文**）+ **前端单测 29/29**（新增 6 条）+ **真机四证**（① **ModelScope 打真实 `www.modelscope.cn`**：错误 Cookie → **HTTP 401** → 判 `credential_invalid`，**152 ms**；② **MiniMax Code 走辅轨打真实 `agent.minimax.cn`**：Rust → Node → Playwright → 系统 Chrome 全链，判 `not_logged_in`，**2741 ms**；③ **四层扫描明文命中 0**（`store.db` / `-wal` / `-shm` / `vault.bin`）；④ **辅轨探活** `{"browserChannel":"chrome","nodeVersion":"v22.16.0"}`）四证。**真机揪出并修掉 4 个 bug**：辅轨同名变量 TDZ / **插件没覆盖 trait 的 `default_schedule`**（MiniMax 默认 cron 错成 `0 9 * * *`，已加「清单 vs 插件一致性」回归单测）/ **`login` 动作在页面渲染前就误报「登录完成」**（假阳性）/ `checkin` 动作渲染前误判登录态（后两个的修法：等 `waitForSelector("button")` 再判，**不用 `networkidle`**——该站持续请求要等 20 s）。回归 `cargo test --all-targets` → **444 项全绿**（369 单元 + 75 e2e），4 ignored，0 失败 **0 编译告警**；`npm run build` 通过（32 modules，gzip 62.73 kB）。口径见 02 §7.4 + §13（v0.19 / **v0.20 真机修订**），验收留档 `docs/reviews/T18-site-plugins.md`（截图 `app-ui-t18-plugins.png` / `app-ui-t18-sidecar-login.png`）。**成功路径真机回填（2026-11-27，第二轮）**：头头提供登录态后**两站各走一半**——① **MiniMax Code 登录交接打通**：站点**短信/验证码登录被频控**（点「获取验证码」报「操作频繁」，短信根本发不出去）→ 辅轨改为**自动打开登录弹窗 + 自动切「账号密码登录」**（**只铺路**：不代填密码、**不绕人机验证**，撞 AGENT.md §5.7），**登录成功**（硬信号：页面自己的 API 请求里 `user_id` 从 0 变成真实 id），**登录态落进应用自己那份持久化 profile**（`%APPDATA%\llm-router\browser-profile` → 应用侧立刻可用）；② **签到入口定位并收敛成一条**：**入口不在首页**（首页一个字都没有「签到」），在**用户头像下拉**里的「每日签到」（触发器 `.ant-dropdown-trigger`，**页面上有两个，只认有文字的那个**）；③ **「每日签到」路径真机跑通**：Rust → Node → Playwright → 系统 Chrome → 真实 `agent.minimax.cn` → 落库 `ok=1`，UI 显示「签到成功（success）：MiniMax Code 今天已经领过了（连签第 7 天）」，**4307 ms**；④ **每日积分口径实测对上任务卡**：`/signin/status` 的 `points` 字段 = **每日 400、第 4/7 天各 1000**（**实测值，不再是任务卡的推测**），实测当天为**连签第 7 天、当日 1000 分**；⑤ **`status == 3` = 已领取**，**「今天已领」判成功（幂等）**；已领过时报 `points = null`（本次**无新增**积分 → **不回写额度池**，避免重复计数），当日积分与连签天数写进回执文案。**真机揪出并修掉 4 个 bug（第二轮）**：辅轨 `checkin` 动作**直接在首页找签到文案必然找不到**（入口在用户菜单里）→ 改为**先开签到面板、再判状态**；`/signin/status` 的 `days[]` 形状没被 `extract_reward` 认出来（它只找平铺字段）→ 补 `is_today` / `day_no` 形状；**业务成功判据漏了 `base_resp.status_code == 0`**（AGENT.md §6 已知坑 1：HTTP 200 也可能是业务失败）→ 补上，且「**带了 `base_resp` 就只认它**」；**登录超时 5min 太紧**（真人要输密码 + 过人机验证）→ 放宽到 **15min**。回归 `cargo test --all-targets` → **444 项全绿**（369 单元 + 75 e2e），4 ignored，0 失败 **0 编译告警**；前端 **44/44**；`npm run build` 通过（32 modules，gzip 62.73 kB）。**已知限制**：**ModelScope 的真签到成功与魔粒字段路径仍待头头的网页会话 Cookie**（02 §7.4 §5）；**MiniMax Code 的 `/signin/claim` 真正领取响应体未实测**（真机当天**已经领过**，面板是禁用态「今日已签到」，**没触发过 claim**）→ **积分回写对真实站点也还没实测**；辅轨依赖 Node 运行时 + `sidecar/` 的 `npm install`（**分发形态不在本卡**）；**删站点不清内置站点的凭据**（backlog）；**探测脚本不许用临时 profile 反复打线上站点**（会被站点判成「新设备」并打频控——真机踩过，直接把短信通道打限流）。

**T19 通知** `1d` · 依赖 T16
- 系统通知 + webhook（企微/飞书/Telegram 任选）。验收：失败通知含站点名与原因。
- **卡片补全（2026-11-27，头头批准开卡前补）**：口径见 02 §7.5（§13 v0.25）。
  - **触发**：落点 = `scheduler::run_site` 之后（**结果已落库之后**）→ 一处覆盖**四条路径**（应用 tick / UI 立即执行 / CLI `--checkin-once` / **Windows 计划任务，应用关闭时**）；**成功与失败都通知**（失败**永远**通知 = §5.7「撞到验证码 = 失败并通知」；成功可关）。
  - **内容**：标题 `签到成功/失败 · {站点名}`，正文含**分类 + 中文原因**（+ 成功时的本次到账）；**零敏感信息**（不带凭据 / 响应体）。
  - **通道**：系统通知（`notify-rust`——**CLI 与计划任务路径没有 Tauri app handle**，刻意不用 Tauri 通知插件）+ webhook（**企微 / 飞书 / Telegram** 三种群机器人格式）。
  - **配置**：`app_setting` 只存非密文项（总开关 / 成功也通知 / 类型 / **凭据 id** / Telegram chat_id）；**webhook 地址与 bot token 进保险库**（`kind='webhook'`，挂占位渠道「通知」），**零明文**、不回显 IPC。
  - **失败**：通知发不出去**不影响签到结果**（只记日志、不重试、不回显 URL）。
  - **验收判据（本卡）**：① 成功通知含**站点名**与本次到账；② 失败通知含**站点名与原因**；③ **应用关闭时**（计划任务路径）也能通知；④ webhook 地址在库 / WAL / SHM / 保险库**四层扫描零明文**；⑤ 通知失败**不影响** `checkin_result` 落库。
  - **边界（不做）**：邮件 / 短信 / 钉钉 / 企微**应用**消息、通知历史与已读状态、模板自定义、@人。
- **落地（2026-11-27）**：**M3 第五张卡**（M3 判据的最后一环）。新增 `checkin::notify`（配置 / 文案 / 三种 webhook 请求体 / 系统通知 / 错误脱敏）+ `checkin::system_notify`（**Windows AUMID 注册**）+ `commands::notify`（**3 个 IPC**：`notify_get_config` / `notify_set_config` / `notify_test`）+ 前端「**结果通知（T19）**」区块。**落点 = `scheduler::run_site` 之后**（结果已落库才通知）→ 一处覆盖四条路径；**失败永远通知**、成功可关；**通知失败不影响签到结果**（只记日志、不重试）。**通道决策**：系统通知用 **`notify-rust`**（**刻意不用 Tauri 通知插件**——CLI 与计划任务路径**没有 app handle**，用插件就覆盖不了「应用关闭时也通知」）。**密文边界**：webhook 地址 / bot token 进**保险库**（`kind='webhook'`，挂占位渠道「通知」），`app_setting` 只存**凭据 id**；IPC 只回「配没配」；**reqwest 错误一律归一成不含地址的一句话**。**真机证据**：① 本地接收器（`POST /hook` + 上游 401）收到**企微形状**原文——含**站点名 + 分类 + 原因**、**零密文**；② **Windows 计划任务路径（应用完全关闭）真机送达**：`schtasks /run` → `Last Run Time 12:13:38` → 接收器**同时**收到通知体 + `checkin_result` 新增 id=19 → **判据 ③ 有真机证据**（计划任务 `Last Result = 1` = **签到失败**，不是任务挂了；T17 退出码契约 0/1/2）；③ **真机全库四层扫描**（`scripts/security_check.py` 带 webhook 明文做 `--secret`）→ **明文凭证命中 0 条、退出码 0**；④ AUMID 注册落地（开始菜单 `LLM Router.lnk`）。**真机揪出并修掉**：① **toast「已发送」但屏幕什么都没有** → 根因是**非 powershell 进程冒用 PowerShell 的 AUMID 会被 OS 静默丢弃**（API 仍返回成功）→ 自建 AUMID + COM 注册开始菜单快捷方式 + 写 `System.AppUserModel.ID`；② reqwest 错误**带出地址** → 统一脱敏。回归 `cargo test --all-targets` → **458 项全绿**（0 失败 / 4 ignored / 0 编译告警）；前端 **49/49**；`npm run build` 通过（33 modules，gzip 64.24 kB）。**第二轮真机排查（头头反馈「屏幕上没有」）**：查事件日志 `Microsoft-Windows-PushNotification-Platform/Operational` → `Id=3150` / `PolicyReason [GlobalSettingDisabled]` → **不是代码问题**：Windows 的**全局通知总开关**关着（`HKCU\…\PushNotifications\ToastEnabled = 0`）→ **所有**应用的 toast 都被拦（别的应用同样中招 → 「连 PowerShell 原生 toast 也不显示」是**同一原因**，此前误判成我们 AUMID 的问题）。修法：打开开关 + **重启 `WpnUserService_<sid>`**（服务**缓存**策略，不重启当场重发仍被拦）→ 事件日志变成 `Id=3153 Toast … is delivered to LLM Router on session 2`，且通知库 `wpndatabase.db` 里**出现我们的 payload**（**被丢弃的 toast 从不入库** → 「库里有记录」= 投递成功的硬信号）。**代码侧补「如实报告」**：发送前读全局开关，关着就报「Windows 全局通知已关闭（设置 → 系统 → 通知）——请打开后再试」，**不再谎报「已发送」**（`system_notify::global_toasts_enabled` + 纯函数 `global_block_reason` + 2 条单测；两个场景真机实测）。回归 `cargo test --all-targets` → **460 项全绿**（0 失败 / 4 ignored / 0 编译告警）；前端 **49/49**；`npm run build` 通过（33 modules，gzip 64.24 kB）。**横幅已目视确认弹出**（2026-11-27 15:36 发出「LLM Router 通知测试」→ 头头确认屏幕右下角出现横幅）→ **T19 的判据全闭环**；**只剩一项未验证**：**真实企微 / 飞书 / Telegram 群机器人**（待头头给地址，当密文进保险库）。留档 `docs/reviews/T19-notification.md`。

> M3 合计 ≈ 9.5d（约 2 周）。

### M4 — 可反代（harness 内置额度）

**T20 Copilot OAuth** `2d` · 依赖 T2
- device flow、`ghu_` token 存 vault、copilot token 换取与 30min 刷新（02 §6.2 四步）。
- 验收：全流程单测 + 手动一次真实授权。
- **卡片补全（2026-11-27，头头批准开卡前补）**：口径见 02 §6.2 + **§6.2.1**（§13 v0.27）。
  - **触发**：用户在 UI 点「GitHub Copilot → 设备授权」→ 后端发起 device flow；**前端按 `interval` 轮询后端**，后端**不做后台长任务**（应用关掉即中断，属正常——重新发起即可）。
  - **四步**：① `POST /login/device/code`（`client_id` + `scope=read:user`）→ `user_code` / `verification_uri` / `interval`(5s) / `expires_in`(900s)；② UI 显示 `user_code` 与验证网址，**用户自己在浏览器输入并确认**；③ 轮询 `POST /login/oauth/access_token` → GitHub token（`ghu_`，长期）；④ `GET https://api.github.com/copilot_internal/v2/token` → Copilot token（~25~30min）。
  - **`device_code` 不出后端**：后端内存保存会话，IPC 只回 `flow_id` + `user_code` + `verification_uri` （`device_code` 是能换出 token 的凭据，**不进 IPC**）。
  - **存储**：GitHub token → 保险库 `kind='oauth_gh_token'`；Copilot token → 保险库 `kind='oauth_copilot_token'` + `expires_at`；**零明文**、不回显、不进日志。
  - **刷新**：过期前 **5 min** 自动重取（`ensure_token()`；adapter 侧由 **T21** 调）。
  - **合规与风险**：`/copilot_internal/v2/token` 是**社区观察到的内部端点**（GitHub 未公开承诺稳定）；走 **GitHub 官方** device flow，**不做**指纹伪造/验证码绕过/签名伪造（§5.7）。
  - **验收判据（本卡）**：① device flow 单测（**本地 mock 上游，不出网**）；② 轮询状态机单测（pending / slow_down / expired / denied / success）；③ Copilot token 换取 + 过期刷新单测；④ 凭证落库**四层零明文**；⑤ **手动一次真实授权**（真机走完 ①~④，拿到 GitHub token + Copilot token）。
  - **边界（不做）**：出站 `/chat/completions` 转发与 **R-6 伪装头**（属 **T21**）；**ToS 确认弹窗与启用开关**（属 **T24**；本卡的 Copilot 渠道**默认关闭** `enabled=0`）；模型目录拉取（属 T21）。
  - **完成状态（2026-11-27）**：**5 条判据逐条实测全绿**（含 ⑤ 手动一次真实授权 → 浏览器 success 页 + 两条凭据加密落库 + 四层零明文）；留档 `docs/reviews/T20-copilot-oauth.md`；真机揪出并修掉的网络层容错口径见 02 §6.2.1（§13 **v0.28**）。

**T21 Copilot 出站适配 + 实测** `2d` · 依赖 T20 T6
- R-6 伪装头（以参考仓库源码核实固化）、出站转发、实测矩阵第 8 列。
- 验收：经网关流式对话成功；token 过期后自动续。
- **卡片补全（2026-11-27，头头批准开卡前补）**：口径见 02 **§6.2.2** + §6.2.1（§13 **v0.29**）。
  - **产出**：`providers::copilot`（`CopilotAdapter` + R-6 常量 + 模型目录拉取与解析）+ `providers::config_from_row` 的 copilot 分支 + `providers::adapter_for` 认领 `copilot` + `commands::copilot` 增 **1 个 IPC**（刷新模型目录）+ 前端「刷新模型目录」区块。
  - **出站**：`POST {endpoints.api}/chat/completions`（**不带 `/v1`**）；`Authorization: Bearer <Copilot token>`（**是 Copilot token，不是 GitHub token**）；R-6 **四项固定头** + **每次请求动态**的 `x-request-id`（UUID v4）。
  - **R-6 取值（2026-11-27 多来源交叉核实）**：`copilot-integration-id: vscode-chat` / `editor-version: vscode/1.104.1` / `editor-plugin-version: copilot-chat/0.26.7` / `user-agent: GitHubCopilotChat/0.26.7`。取值依据与「为什么取这一个」见 02 §6.2.2 的来源表。
  - **凭证供给（关键口径）**：**OAuth 型渠道的凭证由 adapter 自己供给**——网关**不解密** OAuth 凭证，`CopilotAdapter` 出站前调 `ensure_token()`（过期前 300 s 自动重取，复用 T20 的保险库 + 缓存）。**理由**：GitHub token（`ghu_`，长期）与 Copilot token（~30 min）**不能互换**（前者只能换后者）；沿用网关「按 `credential.kind` 选一条」的旧口径，Copilot token 一过期就会**误取 GitHub token** 当 Bearer → 必然 401。
  - **模型目录**：`GET {endpoints.api}/models`（Bearer + R-6 头）→ `{"data":[…]}`（字段 `id` / `name` / `policy.state` / `supported_endpoints` / `capabilities.*`）→ 落 `model` 表：**别名 = `id`**；**别名被别的渠道占用 → 跳过**（不抢不覆盖）；**目录里没有的旧模型 → 置为禁用**（不物理删除，避免连带删掉 `route_member` 编排）。
  - **验收判据（本卡）**：① R-6 四头**逐头断言值** + `x-request-id` 每次都不同；② 出站 URL 与 Bearer 单测（**断言用的是 Copilot token 而非 GitHub token**）；③ **token 过期后自动续**单测（本地 mock，**不出网**）；④ 模型目录解析与落库单测（含**别名冲突跳过**与**旧模型禁用**两条分支）；⑤ **经网关流式对话成功**（本地 mock 上游走**真网关**）；⑥ 02 §10.1 实测矩阵**第 8 列（Copilot）至少 3 项**回填。
  - **边界（不做）**：**ToS 弹窗与启用开关**（属 **T24**；本卡**不提供**启用入口——真机验收时**手工**把渠道 `enabled` 置 1 属**验收步骤**、不是产品功能）；`/responses` 与 `/messages` 端点（**v1 入站仅 OpenAI chat**，§5.6 不做协议转换 → 只收录**走 chat 端点**的模型）；`machine-id` 头（**设备指纹**，撞 §5.7）；`openai-intent` / `openai-organization` / `x-github-api-version`（**R-6 只认 §4.1 明列的四项**，不擅自加）；WorkBuddy 抓包与 adapter（属 T22 / T23）。
  - **完成状态（2026-11-27）**：**6 条判据逐条实测全绿**（本地 mock 单测 + e2e + **真机真实上游**）；**真机四证**：① **R-6 四头 + `x-request-id` 经真实上游实测通过**（`https://api.individual.githubcopilot.com/chat/completions` 正常回话，**无头缺失/鉴权错误**）② **经真网关流式对话成功**（`gpt-4o-mini-2024-07-18`，15 帧真实内容直通）+ **非流式成功** ③ `usage_log` 落库 `status=success`（`tokens=13/19`、**`estimated=0`**、耗时 2999~5071 ms）④ **四层零明文**（官方执行器明文命中 0 条 + `ghu_`/`eyJ`/`Bearer` 形态扫描 0 命中）；**真机揪出并修掉两个真问题**：**① 端点字段形状错了**——真实 `supported_endpoints` 给的是**路径**（`/chat/completions`）而非社区 schema 的短名（`chat`）→ 原过滤**等于没生效**，实测误收了 3 个 **embeddings** 模型与一批只支持 `/responses` 的模型 → 补 `capabilities.type != chat` 一条规则 + 两种形状都认（02 §6.2.2，§13 **v0.30**）；**② 真机验收工具把渠道留在开启态**——验收进程被管道中断，`process::exit` 不跑析构 → 改用 **Drop 守卫**保证任何退出路径都还原渠道（AGENT.md §5.5「反代默认关闭」）。留档 `docs/reviews/T21-copilot-outbound.md`；**边界遵守**：本卡**未提供**启用入口（真机验收临时开、测完自动还原，实测终态 `enabled=0`）；**未实现** `/responses` 与 `machine-id`。

**T22 WorkBuddy 协议确认（抓包）** `2–3d` · 依赖 无（可与 T20 并行）
- 目标：确认 ① `~/.workbuddy/app/users/<hash>/` 内登录态字段；② 上游 API host 与鉴权头；③ device-id 是否参与签名。
- 方法：F12/代理抓 WorkBuddy 桌面端一次对话，记录到 `docs/reviews/workbuddy-protocol.md`（**脱敏记录字段名，不记录 token 值**）。
- 验收：产出可实现的协议记录；若发现请求签名/加密，触发 §5 降级决策。
- **卡片补全（2026-11-28，开卡前补）**：口径见 02 **§6.3.1**（§13 **v0.31**）。
  - **方法调整（为什么不用 F12 抓包）**：WorkBuddy 是 **Electron 桌面端**（本机实测安装于 `D:\IDE\WorkBuddy`，版本 `37.10.3-43`），其**发行版自带全部请求构造代码**（`resources\app.asar`，182 MB，索引 9894 个文件）→ **发行版代码就是协议真值源**，比黑盒抓包更完整（能直接读到**路由表**、**鉴权头构造**、**签名/指纹逻辑**），且**不打扰用户桌面端**。改用「**发行版静态取证为主 + 可选 CDP 实时复核**」：`~/.workbuddy/app/session/DevToolsActivePort` 实测存在（端口 `9222`）→ 必要时可挂 CDP `Network` 域抓真实请求行做交叉验证。
  - **产出**：`docs/reviews/workbuddy-protocol.md`（**只记字段名 / 结构 / 端点 / 方法 / 状态码，不记 token、cookie、device-id 明文值**）+ 02 **§6.3.1「WorkBuddy 协议记录（T22 实测）」** + 03 本卡完成状态 + HANDOFF §4 / §8。
  - **待确认三条（卡的目标原样保留，不缩范围）**：① 登录态字段（**在哪个文件、字段叫什么、是否加密**）；② 上游 API host 与鉴权头；③ device-id 是否参与签名。
  - **验收判据（本卡）**：① **登录态**：给出**确切文件路径 + 字段名 + 是否加密**（只记字段名，不记值）；② **上游 host**：给出**完整 base URL + chat 端点路径 + 方法**；③ **鉴权头**：给出**头名清单**，并区分**必填 / 可选 / 仅企业版 / 仅签到场景**，同时标出**哪些头属于设备指纹或签名类**；④ **device-id 结论**：明确「**参与 / 不参与** chat 请求签名」——**若参与 → 立刻触发 §5 降级判定**，**不实现伪造**；⑤ **零明文**：全程**只读**，**不写回 WorkBuddy 任何文件**，产出文档内**不含 token / cookie / device-id 明文值**；⑥ **可实现性判定**：给出「**T23 能否直接转发**」的结论（能 / 不能 + 原因 + 若不能则降级到哪一档）。
  - **边界（不做）**：**不实现设备指纹伪造 / 签名伪造 / 验证码绕过**（AGENT.md §5.7）——即使协议需要，**只做降级**（§5 预案：仅「保活 + 额度查看」，转发延至 v2，工期减 3–5d）；**不改写 WorkBuddy 自身任何文件**（§6.3 只读口径）；**不做多账号切换器**；**不接入企业版专有接口**（`/v2/billing/*` 等）；本卡**不写产品代码**（adapter 属 T23）。
  - **完成状态（2026-11-28）**：**6 条判据全部有结论（4 条达成 / 1 条达成且带推翻旧口径 / 1 条待头头拍板）**；**方法按卡片调整**：改「发行版静态取证为主 + 可选 CDP 复核」（WorkBuddy 是 Electron 桌面端，**发行版代码即协议真值源**，本机 `D:\IDE\WorkBuddy`，版本 `37.10.3-43`，`app.asar` 182 MB / 9894 文件；`DevToolsActivePort` 实测存在（9222）→ 必要时可挂 CDP 复核），**全程只读、未启动/未抢占用户桌面端**；**判据逐条**：① **登录态** ✅——**不在** `~/.workbuddy/app/users/<hash>/`（本机实测**为空**），真实位置 `%LOCALAPPDATA%\CodeBuddyExtension\Data\Public\auth\workbuddy-desktop.info`（**普通 JSON + 字段级 AES-256-GCM**；敏感字段 = `{"$wbEncrypted":1,"envelope":…}`；字段清单见 02 §6.3.1 §4）② **上游 host** ✅——`https://copilot.tencent.com` + `POST /v2/chat/completions`（另 `www.workbuddy.cn` 为配置域；`GET /v3/config` **实测 HTTP 200 免鉴权**）③ **鉴权头** ✅——`Authorization: Bearer <accessToken>`（**最后写入、覆盖入站值**）+ `X-User-Id` + 产品头（`X-Product`/`X-IDE-*`/`X-Private-Data`/`User-Agent`）+ 会话头（`X-Conversation-*`/`X-Agent-Intent: craft`/`x-codebuddy-request`…）+ 链路头（`traceparent`/`b3`/`X-B3-*`/`X-Trace-ID`）；**转发前剥离** `authorization`/`x-workbuddy-mcp-context`/`origin` 等；**401 → 刷新会话 → 重放一次**（与 Copilot 同构）④ **device-id 结论** ✅——**不参与**：`device-id` 不上请求、`X-Machine-Id` 只用于 `/v2/feedback`、**qimei36 是注入 sidecar 的环境变量不是 HTTP 头**、`X-Device-Token` 只用于签到、`x-workbuddy-mcp-context`（HMAC）是本地代理会话信封且转发前被剥离 → **无动态签名、无设备指纹绑定** → **不触发 §5 降级触发条件**、**无需任何指纹伪造**（§5.7 无冲突面）⑤ **零明文** ✅——留档只记**字段名/形态/长度**，**无任何 token/cookie/device-id 明文值**；全程只读、未写回 WorkBuddy 任何文件 ⑥ **可实现性判定** ⚠️——**协议侧可转发、凭证侧是卡点**：accessToken 的 at-rest 解密链终点是**定制 Electron 运行时内**的构建期密钥（`electron.workbuddyStorage.loggerGet()`，**不在磁盘/不在 asar**，代码里**无 DPAPI** 调用）→ **T23 的凭证策略列为提案 P4 待头头拍板**（用户显式提供 / 逆向定制运行时 / 降级档「保活+额度+模型目录」），**本卡不自行决定**；**另附**：模型目录**免鉴权**（`…\app.asar.unpacked\cli\product.cloudhosted.json`，22 个模型）；**未验证**：请求体/响应体 JSON schema（daemon **字节级透传** body）、**真实 chat 端到端**（WorkBuddy 未运行，本轮无活体抓包）、额度接口响应形状。留档 `docs/reviews/workbuddy-protocol.md`；02 **§6.3.1** + §6.3「设计变更提案 P1~P4」+ §13 **v0.31**；**边界遵守**：**未写任何产品代码**、**未建渠道/未提供启用入口**、**未实现任何指纹伪造或签名伪造**、**未擅自改写 §6.3 既有条款**（P1~P4 等头头批准后才改）

  - **付费前提（2026-11-28 头头口述 + 本机补证）**：**没有付费之前，无法在 WorkBuddy 建立 token** → **M4 判据②（WorkBuddy 登录态可作为上游完成对话）在付费前不可达**；本机补证（只读、未解密任何信封）：账号 `personal` / `openplatform` 登录、**会话是活的**（token **09:49:26 刚刷新**，有效至 2026-12-26）、`session_usage` 46 行显示 **credits 正在消耗**——但那是**你自己账号的额度**，**不等于可对外反代的凭证**；**两条硬事实（发行版代码）**：① **WorkBuddy 没有面向第三方的官方 API Key**（`/v2/api-keys` 只给 `connect_cloud_service` 签 **15 分钟临时 key** `ck_t_…`，供多模态生成/金融搜索 skill 用）；② 唯一长期凭证是会话 `accessToken`，被 at-rest 加密 → 取它只剩**逆向定制运行时**一条路。→ **付费前 P4-a / P4-b 都不产生可交付物**（逆出来的是自己账号额度下的 token，无官方授权通道、逼近 §5.7 边界、且把个人额度分给 harness **违反平台 ToS**）→ **建议 T23 延后到付费后**，付费后**优先查官方 API Key / 开发者通道**（发行版另有 `open.workbuddy.cn` / `api.skillhub.cn` 等域待查），**不默认走逆向**；**付费前能做的只有免鉴权两件**：`GET /v3/config`（保活）+ `product.cloudhosted.json`（模型目录 22 模型）→ 即 03 §5 降级档的「保活 + 模型目录」，**「额度查看」需鉴权 → 付费前也不可达**；**T24 可只做 Copilot 那半边** → M4 判据③ 对 Copilot 先闭环。口径见 02 §6.3.1 **§5.1**（§13 **v0.32**）

**T23 WorkBuddy adapter** `3–5d` · 依赖 T22 T6
- 登录态只读扫描 + 转发 + 失效标记。验收：M4 判据②。
- **状态（2026-11-28）**：**延后到付费后**——付费前拿不到可对外反代的凭证（WorkBuddy **没有面向第三方的官方 API Key**，唯一长期凭证 `accessToken` 被 at-rest 加密；逆向取它逼近 AGENT.md §5.7 且把个人额度分给 harness 违反平台 ToS）→ **M4 判据②付费前不可达**。付费后**第一件事查官方 API Key / 开发者通道**（发行版另有 `open.workbuddy.cn` / `api.skillhub.cn` 等域**待查**），**不默认走逆向**。付费前可做的只有**免鉴权两件**（`GET /v3/config` 保活 + `product.cloudhosted.json` 模型目录）→ 即 §5 降级档的「保活 + 模型目录」。依据：02 §6.3.1 §5.1、HANDOFF §8 账本 #10。

**T24 合规弹窗与开关** `0.5d` · 依赖 T20 T23
- 首次启用 Copilot/WorkBuddy 强制 ToS 确认；默认关闭。验收：M4 判据③。
- **状态（2026-11-28）**：**可先只做 Copilot 那半边**（依赖只有 T20）→ M4 判据③ 对 Copilot 先闭环；WorkBuddy 的开关等有合规凭证再做。
- **头头拍板（2026-11-28）**：**做 Copilot 半边**（WorkBuddy 半边继续后置）。
- **目标**：让 Copilot 渠道**能被安全地启用**——用户显式确认 ToS 之后，渠道可开、模型出现在 `GET /v1/models`、可被网关路由；**未确认则永远开不了**（AGENT.md §5.5）。
- **产出**：
  1. **后端** `providers::compliance`：受限 provider 清单（本期只 `copilot`）+ ToS 声明原文 + 版本号 + 启用前校验（**纯函数，可单测**）。
  2. **存储** `channel.meta_json` 加两个**服务端管理**字段：`tos_accepted_at` / `tos_statement_version`（**不改 schema、不加迁移**）；`save_channel` 写 `meta_json` 时**保留旧值**（前端不能设置或清除）。
  3. **后端强制点**：`channel_save`（通用渠道表单勾「启用」也会走到）+ 新增 `channel_set_enabled` + 新增 `copilot_tos_accept`（**只记录确认、不启用**）；错误信息**指路**到 Copilot 面板。
  4. **前端** `src/copilot/tos.ts`（纯函数）+ `src/ui/Modal.tsx`（自写模态框）+ Copilot 面板「渠道启用（T24）」区块：开关 → 未确认则**弹窗**（声明原文逐字 + 「我已阅读并确认」勾选 + 「确认并启用」/「取消」）；**取消 → 保持关闭且不记录任何东西**。
- **验收判据（本卡）**：① 受限渠道**默认关闭**；② **绕过后端直接调 `channel_save` 把 `copilot` 渠道置 `enabled = 1` 且未确认 → 被拒**（报错指路），**前端不是唯一防线**；③ `copilot_tos_accept` 后再启用 → 成功，`channel.enabled = 1` 且模型出现在 `GET /v1/models`；④ 确认记录落 `channel.meta_json`（含版本），**删渠道后自动消失**、**保存渠道表单不会抹掉它**；⑤ **关闭永远不需要确认**；⑥ **声明版本不匹配 = 没确认过**（要重新确认）；⑦ 前端单测（状态描述 / 弹窗文案 / 是否需要确认）；⑧ **真机**：Copilot 面板出现开关 → 点开启弹窗 → 确认 → 渠道启用（截图）。
- **边界（不做）**：**WorkBuddy 半边不做**（T23 延后到付费后，等合规凭证）；不引第三方依赖；**不新增数据库迁移**；不做「撤回确认」以外的合规操作（不做二次确认弹窗、不做每启必弹）；**不改任何面板的既有业务逻辑**。
- **完成状态（2026-11-28）**：✅ **验收通过**——**8 条判据逐条实测全绿**（Rust 单测 **15 条**（`providers::compliance` 8 + `store::channels` 7）+ **e2e 7 条**（新文件 `tests/compliance_e2e.rs`，含**真网关** `/v1/models` 断言）+ 前端单测 **8 条**（`src/copilot/tos.test.ts`））；**关键证据**：① **绕过后端直接启用被拒**（走**存储层** `save_channel`（连 IPC 都不经过）+ `channel_set_enabled` 两条路都试 → 报错「尚未确认 ToS —— 请先在『GitHub Copilot 授权』面板确认 ToS 后再启用」，且**渠道仍是关闭的**）② **伪造的确认不算数**（入参塞正确版本号照样被拒——闸门只认**库里的**值）③ 确认 → 启用后模型出现在 `GET /v1/models`（启用前 **0 个别名**）④ **确认与启用分两步**（`copilot_tos_accept` 之后渠道仍关闭）⑤ **保存渠道表单不抹掉确认记录** ⑥ **关闭永远不需要确认** ⑦ **声明版本不匹配 = 没确认过** ⑧ **删渠道 → 确认记录跟着消失**（重建同名渠道不继承）；**真机**：真实应用渲染出「渠道启用（T24）」区块（未勾选的开关 + 状态说明）**与** ToS 确认弹窗（声明原文逐字 + 勾选框 + 「取消」/「确认并启用」，未勾选时确认按钮禁用），截图 `docs/reviews/app-ui-t24-enable.png` / `docs/reviews/app-ui-t24-tos-dialog.png`；**真机还揪出 5 个问题**（见留档 §6），其中两个值得记：**`check_provider` 不认 `copilot` → 通用渠道表单根本存不了 Copilot 渠道**（反向印证「启用开关只能放 Copilot 面板」）+ **`PrintWindow` 拍不到 `position: fixed` 浮层** → 新增 `scripts/take_screenshot_screen.ps1`（屏幕实拍，浮层用这个）；回归 Rust **539/0/4** + 前端 **79/79** + build **40 modules / gzip 70.01 kB**；留档 `docs/reviews/T24-copilot-tos-and-enable.md`；**边界遵守**：**WorkBuddy 半边未做**、未改 schema、未引第三方依赖、未做「撤回确认」与「每启必弹」。

> M4 合计 ≈ 11.5–14.5d（约 2.5–3.5 周；WorkBuddy 有 ±3d 不确定性）。**2026-11-28：T23 延后到付费后 → M4 剩余实际只剩 T24 的 Copilot 半边（≈0.5d）。**

### M5 — 可扩展签到 + 分组 UI

**T25 签到通用化：声明式站点 + 站点目录 + 积分余额** `1d` · 依赖 T16 T17 T18
- 目标：让「很多 agent harness / 平台都能签到领积分」**不用改代码**——新增一家平台 = 填一份 JSON 或导入一个目录文件。
- 现状盘点（2026-11-28 实查）：**框架不缺**——引擎（注入/重放/断言/8 类分类）、调度（cron + 系统兜底）、通知都已是通用且已验证；**缺的是「轻量接入通道」**：内置插件只认 2 个（`modelscope` / `minimax_code`，`checkin/plugin.rs:133`），用户自建**只有 HAR 导入一条路**（抓包 + 逐条标变量 + **无断言编辑 UI**），且 **HAR 重放恒无积分**（`checkin/replay.rs:141`）。
- **卡片补全（2026-11-28，头头批准）**：口径见 02 **§7.6**（§13 **v0.34**）；方案对比与影响面见 `docs/reviews/proposal-t25-t26.md`。
  - **产出**：`checkin::spec`（spec 模型 + 校验 + **编译成现有 `SiteTemplate`**）+ `checkin::catalog`（目录文件 + 导入/导出 + 内置目录）+ `scheduler::execute` 第三支（`plugin = "spec"`）+ 新 IPC（列目录 / 声明式建站 / 导入目录 / 导出目录 / 查余额）+ 前端签到面板「站点目录」区块。
  - **关键设计**：spec → **现有 `SiteTemplate`** → **现有重放引擎** → 注入 / 断言 / 分类 / 落库**一行不改**（唯一新增 = 编译 + 积分/余额路径提取）；占位符只有 `{{token}}`（保险库）与 `{{today}}`（当天日期）；**不改 schema**（复用 `checkin_site` 四字段）。
  - **验收判据（本卡）**：① 一份 spec 指向**本地 mock 上游** → 建站 → 执行成功并**拿到积分**；② 断言不成立 → 判 `assert_failed`（**不静默当成功**）；③ 缺凭据 → 判 `credential_missing` 且**上游请求数不增加**；④ 目录导入 2 有效 + 1 非法 → **导入 2 条、非法那条带原因不静默丢弃、默认 `enabled = 0`**；⑤ 目录导出→再导入**站点数一致**（幂等）；⑥ **零明文**（spec / 目录文件 / `store.db` / `vault.bin` 四层扫描无凭据明文）；⑦ 余额可查且**文案与「本次拿到」严格区分**。
  - **边界（不做）**：不做验证码绕过 / 指纹伪造 / 签名伪造（AGENT.md §5.7）；不做表达式 spec；**不内置未实测的 endpoint**（内置目录只收已实测条目 + 空白模板）；不改引擎分类与断言语义；不做多账号切换与「签到后兑换」类业务动作。
  - **完成状态（2026-11-28）**：✅ **验收通过**——**7 条判据逐条实测全绿**（e2e 8 条：签到成功并拿到积分 400 / 断言不过判 `assert_failed` **不静默当成功** / 缺凭据判 `credential_missing` 且**上游请求数不增加** / 目录导入非法条目**带原因不静默丢弃**且默认 `enabled=0` / 导出不含凭据明文且**再导入站点数不变** / `store.db`+WAL+SHM+`vault.bin` **四层零明文** / 余额 1200 与「本次拿到」400 **严格区分且余额不写额度池**）；**真机**：真实应用渲染出「站点目录（T25 · 声明式站点）」区块（目录条目表 + 空白模板 + 声明式站点表单 + 导入导出 + 查余额），截图 `docs/reviews/app-ui-t25-catalog.png`；**e2e 揪出并修掉 2 个真 bug**（目录导入绕过校验 → 校验下沉到 `upsert_spec_site`；余额模板沿用签到头却漏扫 `{{token}}` → 余额占位符按**实际生效的头**扫描）+ 1 处**会抹数据的隐患**（`checkin_set_credential` 回写 `PluginSiteConfig` 会**抹掉声明式定义** → 按插件类型分支回写）；**新增** `checkin::spec` + `checkin::catalog` + `commands::checkin_catalog`（**5 个 IPC**，58 → 63）+ `replay::replay_with_body`（**分类与断言语义一字未改**）+ `scheduler` 第三支分派；**不改 schema**（复用 `checkin_site` 四字段）；回归 Rust **517/0/4** + 前端 **71/71** + build 38 modules / gzip 69.24 kB；留档 `docs/reviews/T25-checkin-catalog-and-balance.md`
  - **已知限制**：① 声明式站点拿不到「今天已领过」的业务语义（那类站点仍应走内置插件）；② 内置目录只有 2 个已实测条目，**新平台靠「实测后回填」慢慢长**；③ 余额查询与签到共用同一凭据槽；④ 前端校验只是提前拦一道，后端仍全量校验。

**T26 UI 功能分组（tab 切换）** `0.5d` · 依赖 T9
- 目标：8 个面板单页平铺 → **按功能分类做 tab 切换**，方便快速查看。
- **卡片补全（2026-11-28，头头批准）**：口径见 02 **§6.7**（§13 **v0.33**）；方案对比见 `docs/reviews/proposal-t25-t26.md`。
  - **分组（头头拍板 4 组）**：**接入**（渠道 · 模型目录 · Copilot 反代）｜**凭证**（加密保险库 · Client Key）｜**运维**（熔断状态 · 用量统计）｜**签到与积分**（签到面板）。
  - **产出**：`src/tabs.ts`（分组定义，**纯数据可单测**）+ `src/App.tsx`（顶栏状态条 + tab 栏 + **一次只渲染当前 tab 的面板**）+ `src/App.css`（tab 样式）。
  - **验收判据（本卡）**：① 4 个 tab 可切换，**每个 tab 只渲染自己的面板**（DOM 里不出现其它组的面板）；② 切 tab 后**刷新应用仍在同一个 tab**（`localStorage`）；③ **网关状态在任意 tab 都可见**（顶栏常驻）；④ 「快速开始」在「接入」组、「当前范围」在底部折叠区；⑤ 前端单测 + `npm run build` 通过。
  - **边界（不做）**：不加路由库、不引第三方依赖、**不改任何面板内部逻辑**（只改「谁被渲染」）。
  - **完成状态（2026-11-28）**：✅ **验收通过**——**5 条判据逐条实测全绿**（单测 6 条：分组顺序、**8 个面板每个恰好归一个组且一个不少**、分组内容、功能域归属、**未知 tab 值回落默认**、无 localStorage 时读写不报错；**真机**：停在「接入」组时页面上**只有**「快速开始」+「渠道」面板（保险库/Client Key/模型目录/Copilot/熔断/用量/签到**都不在 DOM 里**），停在「签到与积分」组时**只有**签到面板；**重启应用仍停在上次那一组**（持久化实测）；**网关状态在两组都常驻顶栏**（● 运行中 + `127.0.0.1:8787` + base_url）；「快速开始」已移入「接入」组首卡且文案改指「凭证」组、「当前范围」移入底部 `<details>` 折叠区）；截图 `docs/reviews/app-ui-t26-tabs.png`（接入组）与 `docs/reviews/app-ui-t25-catalog.png`（签到组）；**新增** `src/tabs.ts`（纯数据分组定义，可单测）+ `src/App.tsx` 重写 + `src/App.css` 样式；回归前端 **71/71** + Rust **517/0/4** + build 38 modules / gzip 69.24 kB；留档 `docs/reviews/T26-ui-tabs.md`
  - **已知限制**：① 多窗口各自的选中项**未协调**（同源 localStorage 会互相覆盖）；② **没有「全部展开」旧视图**；③ 切 tab 会重新挂载面板 → **重新取数**（未做缓存）。

> M5 合计 ≈ 1.5d。**两卡均不被 WorkBuddy 付费前提阻塞。**

### 维护卡（不属任何里程碑判据）

**T27 预设默认模型对齐官方当前目录** `0.5d` · 依赖 T8 T13
- 目标：把 02 §6.1.1 的 **7 个「未实测建议值」**按各渠道**官方当前模型目录**更新（账本 #22）——旧的 7 个值**全部已退役或不再主推**（`deepseek-chat` 2026-07-24 停用 / `moonshot-v1-8k` 官方标已下线 / `abab6.5s-chat` 已不在模型列表 / `deepseek-ai/DeepSeek-V3` 2025-10-09 下线 / `glm-4-flash` / `qwen-plus` / `deepseek-ai/DeepSeek-V3` 已不在官方最新或推荐列表）。
- **卡片补全（2026-11-29，头头批准开卡）**：口径见 02 **§6.1.1**（选取口径）+ **§8.3**（牌价联动与补播机制），§13 **v0.38**；证据留档 `docs/reviews/2026-11-29-preset-default-models.md`。
  - **产出**：① `src-tauri/src/providers/presets/*.rs` 七个文件的 `default_models`；② 02 §6.1.1 的默认模型表 + 选取口径 + 官方出处；③ `store::price::DEFAULT_PRICES`（补 `dashscope/qwen3.7-plus`、修正 `glm-5.3-flash-x` → `glm-5.3-flashx`）；④ **迁移 v9 `reseed_default_prices`**。
  - **验收判据**：① 七个预设的 `default_models` 全部指向**官方当前在售**的模型名；② 除 `minimax_intl`（USD 计价，**设计如此不预填**）外，**每个默认模型都能在价目表里查到牌价**（否则 `cost_micros` 落 NULL = 未知）；③ **v9 迁移后已有库也能补上**新行（`INSERT OR IGNORE`，**不覆盖用户改过的价**）；④ 旧失效 pattern 行被清掉；⑤ `cargo test --all-targets` 全绿；⑥ **定性不变**——仍是「未实测建议值」。
  - **边界（不做）**：**不擅自给预设打 `stable` / `partial` 标**（属 #13 的 A 类渠道判定范围）；**不改 `base_url` / 出站路径**（#4 已逐家复核过，全部对得上）；**不改「未实测」定性**；不重核全部 47 行牌价（那是独立的价目表维护问题）。
  - **完成状态（2026-11-29）**：✅ **验收通过**——6 条判据逐条全绿；**逐家核官方文档取证**（DeepSeek 更新日志 + 价格页 / Kimi 模型列表页 / GLM 模型概览 + 定价页 + Model Code / MiniMax Model List / 百炼「选择模型」页 + 控制台模型广场价格 / 硅基流动实时价格页 + 更新公告）；**新值** = `deepseek-flash` / `kimi-k3.1-pro` / `glm-5.3-flash` / `MiniMax-M3.1-Flash`（国际 + 国内）/ `qwen3.7-plus` / `deepseek-ai/DeepSeek-V4.1-Flash`；**牌价联动** = 新增 `dashscope/qwen3.7-plus`（2 / 8 / 0.4 元每百万 tokens，取主列表价不取限时 8 折）+ 修正 `glm-5.3-flash-x` → `glm-5.3-flashx`（官方 Model Code 精确拼写，旧拼写**永不命中**）；**迁移 v9** 补播（老库也能拿到新行，**不覆盖用户改过的价**）；回归 Rust **543/0/4**（新增 4 条单测，0 告警）；留档 `docs/reviews/2026-11-29-preset-default-models.md`。

**T28 价目表编辑 UI** `1d` · 依赖 T13 T14 T26
- 目标：让用户能在应用里**看到并修改**价目表（provider / model_pattern / 三档单价），改完**历史成本自动重算**；并能**试算**一次成本换算、看清「我的模型名到底命中了哪条 pattern」。
- **现状盘点（2026-11-29 实查）**：**后端 5 个 IPC 全都齐了**——`price_list` / `price_upsert` / `price_delete` / `price_recompute` / `price_preview`（`src-tauri/src/lib.rs:185-189` 已注册；实现在 `src-tauri/src/commands/price.rs`，含 6 条单测）；**前端一个都没调**（`src/` 全量搜 `price_*` → 零命中）→ **用户改不了价**（账本 #17 原文）。价目表 = `price` 表三列（`input_per_1m` / `output_per_1m` / `cache_read_per_1m`）+ 主键 `(provider, model_pattern)`；预填覆盖 6 家国产渠道；`NULL` ≡ 0 = 该档不计费；**没命中 = 未知（`cost_micros` 落 NULL），不是 0**（02 §8.3）。
- **卡片补全（2026-11-29，头头批准开卡 → 已完成，验收通过）**：口径见 02 **§8.3.1**（价目表编辑 UI）+ **§6.7**（面板归属）+ §13 **v0.41**；留档 `docs/reviews/T28-price-table-ui.md`。
  - **四条实现口径**：
    ① **面板归「运维」组**（02 §6.7：该组语义 =「运行期的健康与花费」）→ 组内顺序 **熔断 → 价目表 → 用量**（价目表是成本的上游：先看单价，再看花了多少；改完价顺势翻到用量面板看变化）。
    ② **单位换算在前端做、且不丢精度** —— 后端存的是 **1e-6 元 / 1M tokens 的 i64**（`13 元` = `13_000_000`）→ 前端用**定点字符串换算**（`"13.5"` → `13_500_000`、`"0.000001"` → `1`），**禁用浮点乘法**（`13.5 × 1e6` 会漂）。
    ③ **「命中哪条 pattern」必须由后端给** —— **不在前端复刻 `matches_pattern`**（那会造出第二份匹配真值）→ `price_preview` 的返回从 `Option<i64>` 扩成 `Option<PricePreview>{ cost_micros, entry }`（**该 IPC 至今零前端消费者 → 改返回形状零破坏**）。
    ④ **改价 = 改口径，必须让用户看见影响面** —— `price_upsert` / `price_delete` 返回**重算的历史行数** → UI 必须显示「已重算 **N** 行历史成本」，**不静默改完**；删价后历史行成本变「未知」（NULL），**不是 ¥0**。
  - **产出**：
    1. **前端** `src/price/`（新目录）：`types.ts`（`PriceEntry` / `PricePreview`）+ `format.ts`（**纯函数**：`yuanToMicros` / `microsToYuan` / `formatPrice` / `parsePriceInput`）+ `PricePanel.tsx`（**按 provider 分组**的列表 + provider 过滤 + pattern 关键词搜索 + 行内编辑 + 新增行 + 删除行 + 试算框 + 「已重算 N 行」回执）+ `price.test.ts`（纯函数单测）。
    2. **前端** `src/tabs.ts`：`PanelId` 加 `"price"`、「运维」组 panels 改 `[circuit, price, usage]`；`src/App.tsx` 挂面板。
    3. **后端** `src-tauri/src/commands/price.rs`：新增 `PricePreview { cost_micros: i64, entry: PriceEntry }`，`price_preview` 返回类型 `Option<i64>` → `Option<PricePreview>` + 同步既有 1 条单测断言。**其余 4 个 IPC 不动**；**不改 schema、不加迁移**。
    4. **文档**：02 §8.3（编辑 UI 口径）+ §6.7（面板归属表 + 一条实现口径）+ §13 版本。
  - **验收判据（本卡）**：
    ① 「运维」组出现「价目表」面板，**按 provider 分组**列出库里的全部行，三档单价以**元 / 1M tokens** 显示；
    ② **改一行单价** → 显示「已重算 **N** 行历史成本」→ 切到「用量统计」该 provider 的成本**随之变化**（真机）；
    ③ **新增一行**（自定义 provider + pattern）→ 生效 → 该模型的成本从「未知」变「已知」；
    ④ **删除一行** → 该 provider 的历史行成本变「**未知**」（NULL，**不是 ¥0**）；
    ⑤ **试算**：填 provider + 模型名 + token 数 → 显示**命中的 pattern**（含 `*` 通配的那条）；没命中 → 显示「未命中 → 成本未知」（**不许显示 ¥0**）；
    ⑥ **单位换算不丢精度**：`13` → `13_000_000`、`13.5` → `13_500_000`、`0.000001` → `1`；**往返一致**（前端纯函数单测断言）；
    ⑦ **非法输入被拒**：空 provider / 空 pattern / 负数 / 非数字 → **前端拦一道 + 后端也拒**（后端已有校验）；
    ⑧ **前端不造第二份匹配真值**：面板里**没有**自己实现 `*` 通配与「最具体优先」规则的代码（代码审查可查）；
    ⑨ **回归**：`cargo test --all-targets` 全绿 + 前端 `node --test` 全绿 + `npm run build` 通过；
    ⑩ **真机**：截图（面板列表 / 改价回执 / 试算命中）。
  - **边界（不做）**：
    - **不改 schema、不加迁移**（复用 `price` 表三列）；
    - **不做多档定价**（分段 / 峰谷 / priority 1.5 倍）—— 表达不了是**已知限制**（02 §8.3），要表达走提案；
    - **不做缓存写入两档**（`cache_write_5m` / `cache_write_1h`）—— 属账本 #25，本卡**只做现有三档**；
    - **不做多币种 / 汇率**（`minimax_intl` 仍按 USD 计，用户自行填元值 → 面板要写明「本表以元计价」）；
    - **不做「自动跟随官方调价」**（要联网抓厂商页 → 另开卡，与「用户自己定价」的定位不同）；
    - **不做价目表导入 / 导出（JSON 批量）** —— YAGNI，先做 CRUD；
    - **不引第三方依赖**（表格 / 表单手写，沿用现有 CSS）；
    - **不改** 02 §8.3 既有的匹配规则与换算公式；
    - **不碰**签到 / 渠道 / 凭证面板，**不改任何既有面板内部逻辑**（只加一个面板）。
  - **完成状态（2026-11-29）**：✅ **验收通过**——**10 条判据逐条实测全绿**；**本卡最大未决风险（Tauri IPC 参数名 camelCase 映射）已双重钉死**：① **源码实证**（`tauri-macros` 2.7.6 用 `heck` 0.5 的 `to_lower_camel_case`；编译 heck 真实源码跑出 **`input_per_1m` → `inputPer1m`**，**不是** `inputPer1M`）② **运行时正反证**（真机 WebView 内 camelCase 调用**成功**、snake_case 调用**被拒**：`missing required key promptTokens`）；**新增「IPC 调用约定」口径进 02 §8.3.1**（入参 camelCase / 返回体 snake_case，两条规则不一样）；**真机操作通道 = WebView2 CDP**（本机鼠标被屏蔽、盲 Tab 计数会错位 → 改走 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 精确驱动真实 UI，点的是真按钮、走真 `invoke`）；**改价 → 历史成本重算 → 用量统计面板跟上**整条链路实测通过（新增 `copilot/gpt-4o-mini-2024-07-18` → 回执「已重算 15 行历史成本。」→ 落库 14 行 `cost_micros` 由 NULL 变非 NULL → 用量统计「未配牌价行数」15 → 1，**实测延迟 1757 ms**）；**删价 → 历史成本回 NULL（未知，不是 ¥0）** 实测通过；**副作用零**（验收用的一次性探针行全部删除 → 库与 UI 回到操作前状态：`price` 48 行、成本全 NULL、schema v9）；回归前端 **86/86** + Rust **544/0/4** + build 42 modules / gzip 72.42 kB；留档 `docs/reviews/T28-price-table-ui.md`；口径 02 **§8.3.1** + **§6.7** + §13 **v0.41**。
  - **已知限制（随卡记录）**：① 面板显示的是**库里的**行——**真机库已于 2026-11-29 跑完迁移 v9**（`--checkin-once` 触发；`price` 47 → **48** 行、`dashscope/qwen3.7-plus` 与 `glm/glm-5.3-flashx` 已补播、旧 `glm-5.3-flash-x` 已清），账本 **#26 同步闭环**；② 列表按 provider 分组 + 可搜索，**不做分页**（几十行量级）；③ 改价**立即**触发该 provider 的历史重算（后端同步执行，无进度条）→ 数据量大时会有一次可见等待；④ **改价的回执是即时的，但同组「用量统计」面板每 5 s 轮询刷新** → 成本数字最多晚 **≤5 s** 跟上（实测 1757 ms），要立刻看到点「刷新」。

**T29 缓存写入分档计价（通用两档写价）** `1d` · 依赖 T13 T14 T28 · 账本 #25
- 目标：把「缓存写入」从**按输入价一档**升级为**按 TTL 分两档精确计价**（`cache_write_5m` / `cache_write_1h`），
  让 Kimi 客户端显式传 `prompt_cache_options.ttl="1h"` 时的成本**不再低估约一半**。
- **开卡依据（2026-11-29）**：账本 **#25** 的重开触发线 **②「#17 价目表编辑 UI 开卡」已命中**（#17 当日闭环）→
  本项由 🟡 升为 🔴。**方案已由头头预先裁决**（提案 `docs/reviews/proposal-kimi-cache-write-pricing.md` §8 Q2）：
  按「**通用两档写价**」表达（**不做** Kimi 专用最小改动），**不重复裁决**。
- **现状盘点（2026-11-29 实查）**：
  ① **价目表只有三档** —— `price` 表 = `input_per_1m` / `output_per_1m` / `cache_read_per_1m`（`store/schema.rs:193-197`），
  **无缓存写档** → 缓存写入按输入价计；
  ② **换算公式只扣缓存命中** —— `billable_input = prompt_tokens - cache_read`（`store/price.rs:418`），
  写入按 `cache_write × input` 单独加（`:422`）；**Kimi 的 `prompt_tokens` 含缓存读写**（官方：三者和 = 总输入）；
  ③ **采集缺口** —— 网关只认 Anthropic 的 `cache_creation_input_tokens`（`gateway/usage.rs:125`），
  Kimi（OpenAI 协议）的 `usage.prompt_tokens_details.cache_write_tokens` **采不到**；
  ④ **落库只有写入总数** —— `usage_log.cache_write_tokens`（`store/schema.rs:121`），**无 5m / 1h 拆分**；
  ⑤ **上游响应头已在作用域内** —— `outbound.rs:40` + `fallback.rs:490/514`（流式 / 非流式两条路径）→
  `Msh-Usage-Cache-Write-Tokens-5m/1h` 不需要新传输机制；
  ⑥ **入站 body 原样保留** —— `inbound/openai.rs:45` 的 `ChatRequest.raw` 能读到 `prompt_cache_options.ttl`（R-8 透传）；
  ⑦ **前端已有价目表 UI**（T28）→ 本卡**必须同时改 UI**，否则新价算出来用户仍改不了；
  ⑧ **迁移** —— `MIGRATIONS` 现为 v1–v9（`store/migrations.rs:33`）→ 本卡 = **迁移 v10**。
  **官方事实基线**（两个官方页面互证）见提案 §1.1。
- **卡片补全（2026-11-29，待头头批准开卡）**：口径见 02 **§8.3**（换算公式 + 价目表形状 + 已知限制）、§13 版本；提案与裁决 `docs/reviews/proposal-kimi-cache-write-pricing.md`。
  - **四个实现口径**（按头头预先裁决 + 提案 §3 的三个陷阱）：
    ① **价目表加两列** —— `cache_write_5m_per_1m` / `cache_write_1h_per_1m`；**通用两档**，不绑死 Kimi。
      **IPC 键名按 02 §8.3.1「IPC 调用约定」** → `cache_write_5m_per_1m` → **`cacheWrite5mPer1m`**、`cache_write_1h_per_1m` → **`cacheWrite1hPer1m`**。
      ⚠ **写价两列的空值语义与既有三列不同**（落地时按 02 §8.3.2 钉死，卡片初稿写的「`NULL` ≡ 0 = 不计费」作废）：
      **`NULL` = 未配置 → 该档按输入价计**（保证迁移前后历史成本不变）｜**`0` = 显式免费**｜**`>0` = 单价**；
      既有三列仍是 `NULL` ≡ `0` = 不计费。
    ② **公式必须同时改，否则双计**（提案陷阱 1）—— 可计费输入要**扣掉写入**：
      `prompt_tokens - cache_read - (写入是否已含在 prompt_tokens ? 写入总数 : 0)`。
      「是否已含」**由来源字段决定，不做 provider 特判**：来自 `prompt_tokens_details.cache_write_tokens`（OpenAI 语义）→ **已含** → 扣；
      来自 `cache_creation_input_tokens`（Anthropic Messages 语义）→ **不含** → 不扣
      → 用一个显式标记（如 `cache_write_in_prompt: bool`）承载。
      **v1 全是 OpenAI 协议出站**，但标记必须留对，否则 v2 接 Anthropic 会算错。
    ③ **历史行迁移语义：老值一律归 5m 档**（提案陷阱 2）—— 老行本来就是按输入价算的写入，
      归 5m 档（写入价 = 输入价）→ **迁移前后 `cost_micros` 完全不变**，历史行**不需要重算**、账目连续。
      归 1h 档或丢弃都会让老行成本跳变 → 一律不做。
    ④ **TTL 档来源优先级固定**（提案陷阱 3）—— **上游响应头 `Msh-Usage-Cache-Write-Tokens-5m/1h` 优先**（权威且能拆档）
      → 缺失时回退**入站声明的 `prompt_cache_options.ttl`** → 两者都缺按 **5m**（官方默认）。
  - **产出**：
    1. **后端 schema + 迁移 v10** —— `price` 加两列、`usage_log` 加两列（`cache_write_5m_tokens` / `cache_write_1h_tokens`）；
       **老行 `cache_write_tokens` 归 5m 档**（保持历史成本不变）；**`INSERT OR IGNORE` 补播 3 行 Kimi 写档**（不覆盖用户改过的价，沿用 v9 口径）；up / down 对称。
    2. **后端采集** —— `gateway/usage.rs` 解析 `prompt_tokens_details.cache_write_tokens` / `input_tokens_details.cache_write_tokens`
       + 加「写入是否已含在 prompt_tokens」标记；`gateway/fallback.rs` 把上游响应头传进用量采集（流式 + 非流式两条路径）；
       `gateway/inbound/openai.rs` 读入站 `prompt_cache_options.ttl`（兜底）。
    3. **后端换算** —— `store/price.rs`：`PriceEntry` 加两字段、`compute_cost_micros` 按口径②改公式、`DEFAULT_PRICES` 补 3 行 Kimi 写档。
    4. **后端 IPC** —— `commands/price.rs`：`price_upsert` / `price_preview` 加两档写价参数（键名按 02 §8.3.1）。
    5. **前端** —— `src/price/`：`types.ts` / `format.ts` / `PricePanel.tsx` 加两列输入与显示（**表格已 5 列 → 变 7 列，需评估宽度与手写 CSS**）。
    6. **文档** —— 02 §8.3（公式 + 价目表形状 + 已知限制改写）、§13 版本；HANDOFF §8 #25。
  - **验收判据（本卡）**：
    ① 一条模拟 Kimi 响应（`prompt_tokens` 含写入 + `prompt_tokens_details.cache_write_tokens` + `Msh-Usage-Cache-Write-Tokens-5m/1h`）→ 落库**两档写入 token 正确**、`cost_micros` 与**独立复算**逐笔一致；
    ② **不双计** —— 同一 token 集合在「改公式前 / 改公式后」成本**不翻倍**（回归断言写死）；
    ③ **5m 默认档金额不变** —— 老行归 5m → 迁移前后 `cost_micros` **逐行相等**；
    ④ **1h 档与官方口径一致** —— 写入按 2× 输入价 → 独立复算比对；
    ⑤ 老库跑迁移 v10 → 新列有值 / 老行成本不变 / `price` 补播新行且**不覆盖用户改过的价**；
    ⑥ **前端可改这两档价** —— 价目表面板能填、能存、存后**回执「已重算 N 行历史成本」**（沿用 T28 口径）；
    ⑦ **试算能反映两档** —— `price_preview` 返回的 `entry` 含两档写价，且能按 TTL 档算出不同成本；
    ⑧ **回归** —— `cargo test --all-targets` 全绿 + 前端 `node --test` 全绿 + `npm run build` 通过；
    ⑨ **真机** —— 迁移后价目表面板截图 + 改写档价后的回执截图（走 02 §8.3.1 / 项目技能 `tauri-cdp-ui-acceptance`）。
  - **边界（不做）**：
    - **不**改 R-1~R-8 改写清单；**不**改 v1 入站协议（仍只有 OpenAI）；
    - **不做** Anthropic / Responses 入站（02 §12 v2 预留）—— 但**标记字段要留对**（口径②）；
    - **不**把「低估」包装成「精确」—— 修完后口径要同步改成「已按 TTL 分档精确计价」；
    - **不**为「高 speed 档是否支持缓存写」等**未实测**的厂商差异加特判；
    - **不**引第三方依赖；**不**改 `usage_log` 的其它列；
    - **不**改 Copilot / WorkBuddy 两条反代链；
    - **不**改 T28 面板的过滤 / 搜索 / 分组 / 回执语义。
  - **已知限制（随卡记录）**：① 迁移 v10 是**不可回退的业务变更**（老行一旦按新公式重算，数字回不去）→ 故口径③要求**老行归 5m 档使历史成本不变**；
    ② **5m / 1h 之外**的 TTL（若厂商将来加档）→ 本卡**表达不了**（仍是三档形状的同族限制）；③ **只有 Kimi 有实测过的写价**（其余厂商两列留空 = 不计费）→ 预填**不**覆盖 Anthropic 等；④ 上游若**不发**写价响应头且客户端**不传** ttl → 一律按 5m 档（官方默认）。
  - **落地（2026-11-29）：**验收通过**。头头批准开卡后按本卡口径落地：① **后端** —— `price` 加两列（`cache_write_5m_per_1m` / `cache_write_1h_per_1m`，`NULL`=未配置→按输入价计、`0`=显式免费）、`usage_log` 加三列（`cache_write_5m_tokens` / `cache_write_1h_tokens` / `cache_write_in_prompt`）、**迁移 v10 `cache_write_pricing`**（补列 → 老行归 5m 档 → `COALESCE` 补播 Kimi 三行写价，**不覆盖用户改过的价**）；**换算公式**按口径②改（可计费输入扣掉「已含在 `prompt_tokens` 里」的写入 → 不双计），**「是否已含」由来源字段判定**（OpenAI/Kimi `prompt_tokens_details.cache_write_tokens` → 已含；Anthropic `cache_creation_input_tokens` → 不含）**不做 provider 特判**；**采集**补上缺口（解析 `cache_write_tokens` + 上游响应头 `Msh-Usage-Cache-Write-Tokens-5m/1h` 拆档 → 入站 `prompt_cache_options.ttl` 兜底 → 默认 5m，**两档之和恒等于写入总数**）；**Kimi 三行写价预填**（13/26、26/52、20/40 元每百万 tokens = 5m/1h，1h = 2× 输入价）；② **前端** —— 价目表面板 **5 列 → 7 列**（两列写价 + 试算区加「缓存写入 token」与 TTL 档选择 + 新增行表单两个输入框）；③ **真机发现并修掉一个 UI 问题** —— 7 列横向溢出把 `1h` 档与「操作」列挤出视口 → 表头换行 + 收窄输入框 + `.table-scroll` 横向滚动兜底（真机 1001px 视口下 7 列全可见）。**9 条判据逐条实测全绿**；**副作用零**（一次性探针行全部删除 → 真机库 `price` 48 行 / `usage_log` 15 行 / `cost_micros` 全 NULL，**迁移前后逐行一致**）；证据：**后端单测 18 条**（公式 5 + 迁移 2 + 采集 5 + 入站 ttl 2 + 预览 1 + **e2e 3**）+ **前端单测 4 条**（`parseWritePrice` / `formatWritePrice`）+ **真机 CDP 四证**（两列回填 13/26、未配置行 placeholder「按输入价（¥2）」、改写档价回执、试算 5m→¥7.5 / 1h→¥9）+ **真机库迁移 v10 实查**（`schema_migrations` v1–v10、Kimi 三行写价到位、其余 45 行两列仍 `NULL`）。回归 `cargo test --all-targets` → **562 passed / 0 failed / 4 ignored / 0 告警**（基线 544 + 18）；前端 `node --test` → **90 / 90**（基线 86 + 4）；`npm run build` → **42 modules / gzip 73.21 kB**。验收留档 `docs/reviews/T29-cache-write-tiered-pricing.md`（含 3 张截图）。**已知限制补充**：⑤ 采集链路的证据来自 **mock 上游 e2e**，**未**用真凭证打真实 Kimi 上游（响应头字段名来自官方文档，**未在真实上游抓包验证**）；⑥ 写价预填是 **2026-11-29 快照**，厂商调价不自动跟随。

---

## 3. 依赖关系图

```
T0 ─► T1 ─┬─► T2 ─► T4 ─┐
          │             ├─► T6 ─► T7 ─┬─► T12 ─► T14
          └─► T3 ─► T5 ─┘            └─► T13 ─┘
                T4 ─► T8 ─► T9 ─► T10
                T2,T3 ─► T11
T1 ─► T15 ─► T16 ─┬─► T18
                  ├─► T17
                  └─► T19
T2 ─► T20 ─► T21 ─┐
T22 ─► T23 ───────┴─► T24
T16,T17,T18 ─► T25          （声明式站点：复用引擎 + 调度 + 插件机制）
T9 ─► T26                   （UI 分组：只改「谁被渲染」，不依赖后端）
```

关键路径：T0→T1→T2→T4→T6→T7→T10（M1 主链，约 11.5d 纯工期）。

> **2026-11-28 更新**：T23 因「付费前拿不到 WorkBuddy 可用凭证」**延后到付费后** → M4 关键路径断开，
> **T25 / T26（M5）立即接续**，二者**互不依赖**（T25 只用 T16/T17/T18 已有的引擎与调度，T26 只动前端）。

---

## 4. 排期建议

| 周 | 目标 |
|---|---|
| W1 | T0 T1 T2 T3（骨架+数据+保险库+入站） |
| W2 | T4 T5 T8（适配器+路由+预设）；并行 T15（HAR 导入） |
| W3 | T6 T9（流式管道+UI）；并行 T16 T17（重放+调度） |
| W4 | T7 T10 T11（usage+实测+安全验收）→ **M1 达成**；并行 T18 T19 |
| W5 | T12 T13 T14 → **M2**；并行 T20 T22 |
| W6 | T21 T23 T24 → **M3 收尾 + M4** |
| **W7** | **T25 T26 → M5**（声明式站点 + 站点目录 + 积分余额 + UI 四组 tab）；并行 **T24（Copilot 半边）**；**T23 付费后再接** |

总计 ≈ 6 周（单人 + AI 辅助，含缓冲）。WorkBuddy 若走降级路径，M4 减 3–5 天。
**2026-11-28 更新**：T23 延后到付费后 → **W7 以 M5 为主**（T25 ≈ 1d + T26 ≈ 0.5d）。

---

## 5. 风险缓冲与降级预案

| 风险 | 触发条件 | 预案 |
|---|---|---|
| WorkBuddy 协议有签名/加密（T22 发现） | 抓包显示请求含动态签名 | M4 降级：仅保活+额度查看，转发延至 v2；工期减 3–5d |
| 国产渠道 tools 兼容差（T10） | 矩阵多列红 | 预设标 partial + UI 明示；不阻塞 M1（网关本身不受影响） |
| Copilot 伪装头失效（T21） | 官方风控拦截 | 更新常量值；仍失败则 Copilot 降为"仅模型目录浏览"，额度反代延后 |
| MiniMax 国内 GroupId 实测不符（T10） | 拼接后仍 1004 | 按 §4.2 三种口径逐一实测（无/带/旧版路径），将结论固化回预设 |
| 单周进度滞后 >2 任务 | 连续两周 | 砍 T14 图表（降为表格 UI）、砍 T19 webhook（保系统通知） |
| **声明式站点配错（URL/断言/字段路径写错）** | 站点执行后判 `assert_failed` / 拿不到积分 | **失败即通知**（含分类与原因）；用户改定义即可重试；**内置目录只收已实测条目**（不把未验证的 endpoint 发给用户）；目录导入时**逐条校验、非法条目带原因返回** |
| **站点改版导致 spec 失效** | 同上，连续多日失败 | 失败通知引导「检查站点接口是否改版」；声明式站点**可原地改定义**（比重录 HAR 轻） |
| **WorkBuddy 付费前不可交付** | 头头 2026-11-28 口述「没付费无法建 token」 | **T23 延后到付费后**；付费后**先查官方 API Key / 开发者通道**，**不默认走逆向**（逼近 §5.7 且违反平台 ToS）；付费前只做免鉴权的「保活 + 模型目录」 |

---

## 6. 明确不做与 v2 预留（引用）

见 `02-technical-design.md` §0.2 与 §12。执行中若出现"顺手做掉"的诱惑（Anthropic 入站、登录态切换器、指纹伪造），一律记入 backlog 不动工。
