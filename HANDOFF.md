# HANDOFF — 开发工作交接

| 项 | 值 |
|---|---|
| 交接日期 | 2026-11-28 |
| 交接对象 | 任意接手实际开发的 agent 会话（MiniMax Code / 其他） |
| 项目阶段 | **M1 / M2 / M3 / M5 已完成**；**M4 = T20 ✅ + T21 ✅ + T22 ✅ + T24（Copilot 半边）✅**，仅剩 **WorkBuddy 半边**（T23 + T24 半边）因**付费前提**延后 |
| **唯一待办账本** | **§8**（本文件唯一的待办载体；其它各节只放指针，不复制账本内容） |
| 已完成工作的权威载体 | 任务卡与落地记录 = `docs/planning/03-delivery-plan.md` §2；验收留档 = `docs/reviews/<任务号>-*.md`；提交 = `git log --oneline` |
| 本文件**不**记什么 | ① **不记已完成工作的过程叙述**（历史版本里的长篇流水账已清除）；② **不追加会话日志**（日志在 `.workbuddy/memory/`，append-only，**本地留存不入库** → 从 git 克隆拿不到，**所以本文件必须自足**） |
| 本文件改动范围 | 每次只更新 §4（里程碑状态 / 任务索引）与 §8（账本）；口径变更走 02 / 03（AGENT.md §6-3） |

---

## 0. 给接手 agent 的第一段话

**先按顺序读完**：`AGENT.md`（规范红线）→ `docs/planning/03-delivery-plan.md`（任务卡 = 工作清单与每卡的落地记录）→ `docs/planning/02-technical-design.md`（实现依据）。

**然后**：

1. 看 **§4.1 里程碑状态** → 确认现在在哪、哪张卡还没开；
2. 从 **§8 账本**里挑一条能做的（🔴 待办 / 🟡 挂起 / ⏳ 验证点），按 AGENT.md §6-3 走「**先改文档后改码**」；
3. 每完成一条 → **当轮**在 §8 划掉该行（✅ + 提交号）；新发现的事项**当轮入表**（只写在正文不算数）；
4. 命中 §8 的 ⏳ 验证点 → **先实测再实现**（AGENT.md §6-5），结论回填 02 / 留档，并把该行划掉；
5. 遇到文档矛盾、判据不清、要改范围 → **停下上报，不要自行裁决**（AGENT.md §2 / §6-3）。

**本文件只有一张待办表（§8）**，别在别处再开一张；§5 未验证项已并入 §8。

---

## 1. 项目与产品定义

**LLM Router**（仓库 `D:/Code/llm-router`）：本地 AI 网关桌面应用（Tauri 2 + Rust + React）。

- 用户在应用内加密录入各 LLM 渠道凭证（DeepSeek / Kimi / GLM / MiniMax / 百炼 / 硅基流动 + GitHub Copilot OAuth + WorkBuddy 登录态），可随时回看（解决各平台「密钥只显示一次」）。
- 任何 OpenAI 兼容客户端只需填一次 `http://127.0.0.1:<port>/v1` + 本地 client key。
- 附带：**声明式签到站点 + 站点目录**（新增一家平台 = 填一份 JSON，不改代码不发版）、**积分余额查询**、**token 用量与成本统计**、**按功能分组的 tab UI**（接入 / 凭证 / 运维 / 签到与积分）。
- **明确不做**：修改 harness 配置文件、协议转换（v1 入站仅 OpenAI 协议）、多用户 / 云同步、风控规避（指纹伪造 / 验证码绕过 / 签名伪造）。完整边界见 02 §0 与 AGENT.md §5。

## 2. 决策时间线（已锁定，不许重开）

| 日期 | 决策 |
|---|---|
| 2026-11-24 | 技术栈 = Tauri 2 + Rust + React；v1 含全部 5 模块（网关 / 保险库 / 签到 / 反代 / 用量）；密钥加密 = OS 原生 + 可选主密码；模型命名 = 别名制（用户自定义，支持 route_group 编排） |
| 2026-11-24 | 与开源竞品关系 = 自研替代（非编排层）；不做配置文件注入 |
| 2026-11-25 | Harness 反代 v1 仅 **GitHub Copilot + WorkBuddy**；**Anthropic 入站不进 v1**（pi 已验证支持 OpenAI 兼容，前提成立）；MiniMax 需处理 group_id（见 02 §4.2 口径） |
| 2026-11-25 | FreeLLMAPI（58k★，MIT）调研：路线定为 **B 保持 Tauri 自研**，将其列为头号参考实现（`docs/reviews/freellmapi-analysis.md`）；X-Routed-Via / 限额自学习 / sticky_session 三处设计已回填 02（v0.2）；**维持「永不修改 harness 配置文件」红线**，不做一键配置向导 |
| 2026-11-26 | 分支 = `main`（可发布）+ `dev`（日常），两者都推远端；GitHub 默认分支改 `main`；旧远端 `master` 已删除 |
| 2026-11-27 | 签到站点清单 = **ModelScope（魔搭）+ MiniMax Code（网页版）**；按 §5.7 排除 Qoder CN（需 COSY 签名）与 Loomy（HMAC-SHA1） |
| 2026-11-27 | T19 通知通道：系统通知用 **`notify-rust`**（CLI 与计划任务路径没有 app handle，**刻意不用 Tauri 通知插件**）；webhook 地址进保险库 |
| 2026-11-28 | **M5 立项与两处拍板**：签到通用化 = **声明式 spec + 站点目录**（占位符只认 `{{token}}` / `{{today}}`）；UI 分组 = **4 组 tab**（一次只渲染当前 tab） |
| 2026-11-28 | **T24 只做 Copilot 半边**（头头拍板）→ WorkBuddy 半边随 T23 延后到付费后；**合规确认由后端强制**（前端弹窗只是「知情」环节，闸门只认**库里的**确认记录） |
| 2026-11-28 | **WorkBuddy 付费前拿不到可对外反代的凭证** → **M4 判据② 付费前不可达**，T23 延后；付费后**优先查官方 API Key / 开发者通道**，**不默认走逆向**（§5.7） |

## 3. 文档索引

| 文件 / 目录 | 内容 | 何时读 |
|---|---|---|
| `AGENT.md` | 规范红线（§5）、工作流程（§6）、Git 规范（§8）、安全验收命令（§9） | **开工前** |
| `docs/planning/03-delivery-plan.md` | **任务卡 T0–T26**：目标 / 产出 / 验收判据 / 边界 + 每卡「落地」记录（含实测结论与已知限制） | 每天开工时；**已完成工作的权威载体** |
| `docs/planning/02-technical-design.md` | **实现依据**：v1 边界、架构、R-1~R-8 改写规则、P-1~P-6、MiniMax 口径、适配器规格、§6.8 合规闸门、§10.1 实测矩阵、§13 变更记录 | 写每个任务前 |
| `docs/planning/01-architecture-and-feasibility.md` | 竞品调研（CCR / OmniRoute / 9router / TraeWorkAssistant）、可行性、DDL 基础 | 需要决策依据时 |
| `docs/reviews/T*.md` | **每张任务卡的验收留档**（判据逐条实测表 + 真机证据 + 截图） | 复查某张卡做到了什么 |
| `docs/reviews/M*-milestone-report.md` | 里程碑判据逐条实测结论（**M1 / M2 / M3 的结论权威载体**） | 判断某里程碑到底算不算完成 |
| `docs/reviews/workbuddy-protocol.md` | WorkBuddy 协议记录（只记字段名 / 结构 / 端点 / 状态码，**不记密文值**） | 做 T23 前必读 |
| `docs/reviews/proposal-*.md` | 变更提案（范围变更 / 新卡 / 口径修订）；头头批准后才动 02 / 03 | 提新需求前先看有没有同题提案 |
| `docs/reviews/2026-11-29-reality-check.md` | **实况核对留档**（2026-11-29）：§8 账本对账 + ⏳ 验证点实测（#4 base_url 逐家复核 / #8 Copilot 真机 / #6 #12 现状） | 想知道「账本写的和机器上真的一样吗」时 |
| `docs/reviews/2026-11-29-copilot-matrix-cells.md` | **实测矩阵补格留档**（2026-11-29）：Copilot `tool_calls` / 多轮上下文两格的真机证据 + 判据口径 | 想知道「那两格怎么测的、判据是什么」时 |
| `docs/reviews/2026-11-29-preset-default-models.md` | **预设默认模型对齐官方目录留档**（2026-11-29）：7 个默认模型的**逐家官方出处**（原文要点）+ 牌价联动 + 补播机制 | 想知道「默认模型为什么取这个值」时 |
| `docs/reviews/2026-11-29-kimi-price-verify.md` | **Kimi 牌价复核留档**（2026-11-29）：`kimi-k3.1-pro` 13 / 68 / 1.3 的**三个官方一手来源** + 可用取证入口（哪些页抓得到、哪些抓不到）+ **缓存写入 TTL 档**新发现（账本 #24） | 想知道「Kimi 牌价凭什么这么定 / 为什么 Kimi 定价页抓不到」时 |
| `docs/adr/` | 架构决策记录（换型 / 重大取舍） | 改技术栈时 |
| `scripts/` | 实测执行器：`security_check.py`（安全验收四条）、`channel_matrix.py`（矩阵）、`pi_models.py`（pi 片段）、`take_screenshot.ps1` / `take_screenshot_screen.ps1`（截图） | 跑实测 / 取截图时 |
| `.workbuddy/memory/YYYY-MM-DD.md` | **agent 工作日志**（append-only）——**本地留存、不入库**（`.gitignore`）→ **从 git 克隆拿不到** | 仅本机追溯；**交接信息一律看本文件** |
| `.minimax/skills/vendor-official-model-catalog/SKILL.md` | **厂商官方模型目录取证**（项目专属技能）：各厂商能直接抓的官方入口 / 抓不到时改抓英文静态表 / 判据口径（官方在售 · 官方主推 · 同档替换 · 牌价必须命中） | 要确认某厂商当前模型名或官方牌价时 |
| `.minimax/skills/tauri-cdp-ui-acceptance/SKILL.md` | **真机 UI 验收走 WebView2 CDP**（项目专属技能，含可跑的驱动脚本）：本机鼠标被屏蔽 / Tab 计数会错位时，用 CDP 精确驱动真实 UI（点真按钮、走真 invoke、读真回执、截真图） | 任何任务卡要求「真机」点按钮 / 填表单 / 验端到端链路时 |

## 4. 当前状态与执行入口

### 4.1 里程碑状态

| 里程碑 | 判据状态 | 结论指针 |
|---|---|---|
| M1 可用内核 | ②③④ 已验；①（与**真实 DeepSeek** 完成一轮带工具调用的多轮对话）**挂起** → 账本 #14 | `docs/reviews/M1-milestone-report.md` |
| M2 可观测 | ✅ 判据全绿 | `docs/reviews/M2-milestone-report.md` |
| M3 可签到 | ✅ 判据全绿（**真实群机器人真群未验** → 账本 #7） | `docs/reviews/M3-milestone-report.md` |
| M4 可反代 | ① Copilot OAuth + 流式 ✅；② WorkBuddy 登录态作上游 **付费前不可达**（账本 #10 / #15）；③ 两渠道默认关闭 + 首次启用 ToS 弹窗 → **Copilot 半边 ✅**（T24），**WorkBuddy 半边待**（账本 #16） | 02 §6.2.1 / §6.3.1 / §6.8；`docs/reviews/T24-copilot-tos-and-enable.md` |
| M5 可扩展签到 + 分组 UI | ✅ 判据全绿（T25 签到通用化 + T26 UI 分组） | `docs/reviews/T25-checkin-catalog-and-balance.md`、`docs/reviews/T26-ui-tabs.md` |

### 4.2 已完成任务索引（**过程叙述在 03 §2 各卡「落地」行 + 留档里，本表只做导航**）

> 「旧步号」= 本文件历史版本 §4「执行入口」里的「第 N 步」编号，保留是为了让旧文档里的指针（如「HANDOFF §4 第 26 步」）还能解析。

| 任务 | 旧步号 | 留档（唯一权威） | 主提交 |
|---|---|---|---|
| T0 仓库初始化 | 1 | `docs/reviews/T0-scaffold-verification.md` | `c98bd69` |
| T1 数据层 | 2 | `docs/reviews/T1-datastore-verification.md` | `2bf7df5` |
| T2 加密保险库 | 3 | `docs/reviews/T2-vault-verification.md` | `ac93d35` |
| T3 网关骨架 + 入站鉴权 | 4 | `docs/reviews/T3-gateway-auth-verification.md` | `359b2ce` |
| T4 出站适配器 | 5 | `docs/reviews/T4-outbound-adapter-verification.md` | `364974f` |
| T5 路由与别名 | 6 | `docs/reviews/T5-routing-alias-verification.md` | `eb3fddd` |
| T6 流式管道 + fallback + 熔断 | 7 | `docs/reviews/T6-stream-fallback-circuit-verification.md` | `ad50996` |
| T6 追加①–③（熔断落库 + 时长可配 + 429 冷却上限） | 8 | `docs/reviews/T6-circuit-persistence-verification.md` | `a3809a2` / `56ecca9` / `96be851` |
| T7 usage 采集 | 9 | `docs/reviews/T7-usage-capture.md` | `59053b2` |
| T8 A 类预设 + 自定义渠道 | 10 | `docs/reviews/T8-preset-and-custom-channel.md` | `a340a29` |
| T9 UI 第一轮 | 11 | `docs/reviews/T9-ui-first-round.md` | `e70df27` |
| T10 实测矩阵 + pi 接入（矩阵侧挂起 → 账本 #13） | 12 | `docs/reviews/T10-channel-matrix-and-pi.md` | `30e99c7` / `fc8c5a7` |
| T11 安全验收 | 14 | `docs/reviews/security-check-m1.md` | `41fd1de` |
| T12 本地估算器 | 16 | `docs/reviews/T12-token-estimator.md` | `00cb3be` |
| T13 价目表与成本换算 | 16 | `docs/reviews/T13-price-and-cost.md` | `33dbe34` |
| T14 聚合与图表 UI | 16 | `docs/reviews/T14-usage-aggregation.md` | `9820bb1` / `60fe9aa` |
| T15 HAR 导入与模板化 | 18 | `docs/reviews/T15-har-import-and-template.md` | `2402fd9` |
| T16 重放引擎 | 19 | `docs/reviews/T16-replay-engine.md` | `67ef3c4` |
| T17 调度器 + 系统兜底 | 20 | `docs/reviews/T17-scheduler-and-system-fallback.md` | `76329a0` |
| T18 站点插件 ×2 | 21 | `docs/reviews/T18-site-plugins.md` | `9c98976` / `273c355` / `0c20086` |
| T19 通知 | 22 | `docs/reviews/T19-notification.md` | `464f42c` / `4b6f0ee` |
| T20 Copilot OAuth | 24 | `docs/reviews/T20-copilot-oauth.md` | `2c7df9c` / `3d8b0f2` / `be8fd9e` |
| T21 Copilot 出站适配 | 25 | `docs/reviews/T21-copilot-outbound.md` | `cf54830` |
| T22 WorkBuddy 协议确认 | 26 | `docs/reviews/workbuddy-protocol.md` | `9568033` / `5048207` |
| T23 WorkBuddy adapter | — | **延后到付费后** → 账本 #15 | — |
| T24 合规确认与启用开关（Copilot 半边） | 28 | `docs/reviews/T24-copilot-tos-and-enable.md` | `986582b` / `a12063e` |
| T25 签到通用化 | 27 | `docs/reviews/T25-checkin-catalog-and-balance.md` | `59fd85f` / `7073a71` |
| T26 UI 功能分组 | 27 | `docs/reviews/T26-ui-tabs.md` | `59fd85f` / `a906d9a` |
| T27 预设默认模型对齐官方当前目录（维护卡） | — | `docs/reviews/2026-11-29-preset-default-models.md` | `d534c45` |
| T28 价目表编辑 UI（维护卡） | — | `docs/reviews/T28-price-table-ui.md` | `339c295` |

完整提交链：`git log --oneline --grep='T21'`（提交信息带任务号）。

### 4.3 下一张卡怎么选

- **设计上的最后一张卡是 T23（WorkBuddy adapter）**，但它**被付费前提卡住**（账本 #10）→ 付费前开不了。
- **付费前仍可开的**：账本 #18（**需要先补任务卡 + 头头批准**，AGENT.md §6-1）、#19 / #20（验证类，代价小）、**#21（同样需先补卡 + 批准）**、**#25**（Kimi 缓存写入的精确修 —— **2026-11-29 因 #17 开卡，重开触发线②命中，已由 🟡 升为 🔴**，方案「通用两档写价」已由头头预先裁决、**不再重复问**）。
- **付费前可推进但需外部输入**：#7（头头给群机器人地址）、#11 / #12（用户自用时实测）、#13 / #14（拿到任一 A 类渠道真实 key 后）、#2 / #5（同一前提）。
- **付费前「开卡即做」的活**：~~账本 #8~~ → **已于 2026-11-29 闭环**（Copilot `tool_calls` / 多轮上下文两格实测全绿，02 §10.1 第 8 列已回填）；~~账本 #22~~ → **已于 2026-11-29 闭环**（T27：七个预设默认模型已按官方当前目录换新 + 牌价联动 + 迁移 v9 补播）；~~账本 #23~~ → **已于 2026-11-29 闭环**（Kimi 牌价复核：预填 13 / 68 / 1.3 与**三个官方一手来源**逐项一致 → **价目表零改动**；顺带挖出「缓存写入 TTL 档」→ 账本 #24）；~~账本 #17~~ → **已于 2026-11-29 闭环**（T28：价目表编辑 UI 落地，「运维」组新增价目表面板，改价即重算历史成本 + 试算，10 条判据全绿）。**当前没有可直接开的新卡** —— 剩下的 #18 / #19 / #20 / #21 要么需先补卡 + 头头批准，要么代价小收益低。
- **范围变更 / 新功能 → 走提案流程**（`docs/reviews/proposal-*.md` → 头头批准 → 更新 02 / 03 → 才动代码），不要直接开卡。

## 5. 未验证项

> **本节已并入 §8 唯一待办账本**（未验证项 = 账本里的 ⏳ 验证点）。此处不再单独维护，避免出现第二张待办表。
>
> **旧编号沿用**：历史文档里的「HANDOFF §5 第 N 行」= 现在 §8 账本的 `#N` 行（#2 / #4 / #5 / #6 / #7 / #8 / #9 / #10 / #11 / #12 编号一致）。
>
> **已关闭的旧编号**：旧 #1（WorkBuddy 上游 host 与登录态字段）已于 T22 答完 → 02 §6.3.1 + `docs/reviews/workbuddy-protocol.md`；旧 #3（pi 自定义 provider 配置格式）已于 2026-11-26 实测 → 02 §6.5。

## 6. 已知坑（前人踩过，别再踩）

1. **MiniMax：HTTP 200 但业务错误**。错误判定必须解析 `base_resp.status_code`，不能只看 HTTP 状态码（02 §4.2 映射表）。
2. **MiniMax 1004 ≠ key 错**。常见诱因是国内站缺 GroupId，报 401。UI 提示文案要引导查 GroupId 而非重新生成 key。
3. **CCR 的教训（本项目差异化依据）**：竞品把 key 明文存 SQLite。本项目的安全验收四条判据一条不过就不算 M1 完成（执行器 `scripts/security_check.py`）。
4. **流式 usage**：不注入 `stream_options.include_usage` 就拿不到 usage，统计模块会瞎（MiniMax 例外，其流式自带，注入多余字段有 400 风险）。
5. **重试边界**：已向客户端写出首字节后严禁重试（会产生重复内容），只在首字节前重试（02 §2.1 ⑧）。
6. **竞品迭代快**：不要回头去「参考它们的最新功能」扩 v1 范围——范围变更必须走提案流程（AGENT.md §6-3）。
7. **参考实现纪律**：实现路由（T5/T6）与用量（T7/T13）前先读 FreeLLMAPI 对应源码。**抄设计不抄代码**。
8. **`check_provider` 不认 `copilot`** → 通用渠道表单存不了 Copilot 渠道（**这是有意不改**：放开会让通用表单能改 OAuth 渠道，风险更高）→ 反代渠道的启用入口只能放 Copilot 面板。
9. **`PrintWindow` 拍不到 `position: fixed` 的浮层** → 浮层 / 弹窗截图一律用 `scripts/take_screenshot_screen.ps1`（屏幕实拍），窗口截图才用 `take_screenshot.ps1`。
10. **`.ps1` 脚本必须存 UTF-8 带 BOM**（否则被按 GB2312 误读会吞掉换行 → 语法错误）；PowerShell 5.1 读中文文件要显式 `-Encoding UTF8`。
11. **debug 构建走 devUrl（`http://localhost:1420`）不是 `dist/`** → 要看最新前端必须先起 vite，否则截到的是旧 bundle。
12. **厂商定价页的价格表抓不到 → 改抓英文站静态表**：`platform.kimi.com/docs/pricing/chat.md`、`api-docs.deepseek.com/.../pricing` 的**价格表格在网页读取时渲染为空**（说明段落能取到、表格取不到）。**能直接抓到静态价格表的形式** = `www.alibabacloud.com/help/en/model-studio/<model>`（百炼国际文档，China (Beijing) 区域的**分档价**也在里面，**单位是 USD**，需按汇率换算再与我们的「元」比）。2026-11-29 用这招**排除**了「`qwen-plus` 牌价取错行」的疑点（留档 `docs/reviews/2026-11-29-preset-default-models.md` §4.3）。
13. **价目表改常量 ≠ 已有库生效**：预填牌价走迁移 v8（只在**首次建库**时跑一次）→ 之后改 `DEFAULT_PRICES` 对**已有安装不生效**。新增 / 修正牌价行**必须配一个新迁移**做补播（`INSERT OR IGNORE` 重播 + 清掉失效 pattern 行，**不覆盖用户改过的价**）。
14. **本机鼠标被屏蔽**（`SetCursorPos` 无效）→ 只能键盘操作 UI，而**盲数 `Tab` 次数会错位**（T28 那轮曾把 `kimi-k3.1-pro` 的价打进 `dashscope/qwen3.7-plus` 行）。**正解 = WebView2 远程调试（CDP）** → **完整步骤 + 可跑的驱动脚本见项目技能 `.minimax/skills/tauri-cdp-ui-acceptance/SKILL.md`**（要点：启动前设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`；用 Node 22 自带全局 `WebSocket` 连 `http://127.0.0.1:9222/json`；**UIA 走不通**（WebView2 默认不开无障碍，UIA 子树为空）；**React 受控输入必须派发 `input` 事件**，直接赋 `el.value` 不触发 `onChange`）。
15. **Tauri IPC 的入参与返回体是两套命名规则**：**入参 camelCase**（宏的 `argument_case: Camel` + `heck` 的 `to_lower_camel_case`；`input_per_1m` → **`inputPer1m`**，不是 `inputPer1M`）｜**返回体 snake_case**（serde 默认）→ **别拿返回体的写法去写入参**。口径与实证见 **02 §8.3.1「IPC 调用约定」**。

## 7. 上报规则（何时必须停下问头头）

- 任务卡与 02 设计出现矛盾，或设计缺口超出 R-1~R-8 改写清单；
- §8 验证点实测结果与文档假设不符（尤其 T22 抓包发现签名 / 加密）；
- 任何想新增 / 删除功能范围的念头；
- 实测中拿到真实 token / cookie 类数据（只记字段结构，原始值就地销毁，不留档）。

其余按 AGENT.md §6 流程正常推进，无需事事请示。

---

## 8. 唯一待办账本

**状态词**：🔴 待办（有人 / 有会话就能做）｜🟡 挂起（等外部条件，**必须写重开触发线**）｜⏳ 验证点（带预期结果，过期未验证升级回 🔴）｜✅ 完成（**当轮划掉整行 + 注提交号**）。

> 🔴 行 = **需要先补任务卡并获头头批准**才能动（AGENT.md §6-1）；本表是**唯一**账本，**未列入本表的待办视为丢失**。

| # | 状态 | 事项（含现状与出处） | 解除条件 / 验证方法 |
|---|---|---|---|
| 2 | 🟡 | **MiniMax 国内站 GroupId**：三种口径未定（第三方口径分裂：有带 / 不带；官方国际站确认不带）。影响 T8/T10 预设口径（02 §4.2） | 三种口径逐一实测（不带 / 带 GroupId query / 旧版路径）→ 结论回填 02 §4.2 |
| 4 | ✅ | ~~**国产渠道 base_url 未复核**（DeepSeek / Kimi / GLM / 百炼 / 硅基流动）~~ → **2026-11-29 已逐家按官方文档复核**：7 个预设的 base_url 与出站路径**全部对得上，无一需要改**（Kimi 文档站已迁 `platform.kimi.com` 但 API 域名不变；百炼官方**建议**迁业务空间专属域名、旧域名仍可用；硅基流动官方把 `/v1` 放 base_url、本项目放路径模板 → 最终 URL 等价）。结论回填 02 §6.1（v0.36），留档 `docs/reviews/2026-11-29-reality-check.md` §3.1。**附带发现**：§6.1.1 默认模型建议值已滞后官方 → 转 #22 | —（已闭环，提交 `8534b78`） |
| 5 | 🟡 | **国产渠道 `tools`（tool_calls）兼容性参差** —— 未测（需真实上游才能测） | 实测矩阵 02 §10.1；结果决定预设标 `stable` / `partial` |
| 6 | 🟡 | **T18 成功路径只剩 ②**：① ModelScope「**本次到账 > 0**」与 ③ 积分回写**已由真机自动达成**（2026-11-29 实查：11-28 与 11-29 的次日首次运行**各 +200 魔粒**，`checkin_result` id=22/23 `ok=1` + `reward_json.amount=200`；`account.quota_json` 已回写 `{"points":200,"source":"checkin"}` → 不再是 `{}`）。**② MiniMax Code `/signin/claim` 真正领取响应体与领取按钮文案仍未验**（只验到幂等路径：手动跑 = 「今天已经领过了（连签第 2 天）」；另 11-28 08:20 自动跑落库 `ok=0`「签到面板里没找到可点的『签到 / 领取』按钮」→ 同一个待验点）。**2026-12-14 实查补充 —— 这已是「连续 5 天真失败」，不是幂等跳过**：系统兜底计划任务 `LLM Router Checkin - site_be349863212e1e94368062b134468038`（每天 8:20）`Last Result = 1`；库内 `checkin_result` id **45/47/49/51/53 连续 5 条 `ok=0`**，message 全为「页面上没找到签到入口（页面可能改版了）」，`reward_json` 全空 → `account.quota_json` 仍是 `{}`。**定性**：此前只验到「已领过 → 幂等跳过」，现在证明**每天真正去领的那条路走不通**（页面改版 / 按钮文案变了）→ ② 的性质从「待验一个字段」变成「**功能实际不可用**」 | ② 需要一个**当天还没领过**的窗口（幂等路径拿不到 claim 响应体）；**且需先定位「签到入口」在页面上的当前形态**（DOM 变了 → 辅轨的选择器失效）→ 修好辅轨 + 验到真正领取（`ok=1` + `reward_json.amount>0`）→ 口径回填 02 §7.4 + 补 `docs/reviews/T18-site-plugins.md` §5 |
| 7 | 🟡 | **真实群机器人没打过真群** —— 只验过本地接收器 + 真实 HTTP 路径 + 企微形状请求体（`{"msgtype":"text","text":{"content":…}}`）。**系统通知横幅已于 2026-11-27 目视确认**（真根因：Windows 全局通知总开关关着 → `HKCU\…\PushNotifications\ToastEnabled = 0`，事件日志 `Id=3150 PolicyReason [GlobalSettingDisabled]`；**改完必须重启 `WpnUserService_<sid>`**；代码侧已如实报失败，不再谎报「已发送」） | 头头给一个群机器人地址（**当密文进保险库**，不经聊天记录留存）→ 贴到「签到 → 结果通知」→ 触发一次签到 → 回填 `docs/reviews/T19-notification.md` §5 + 02 §7.5 §6 |
| 8 | ✅ | ~~**Copilot 实测矩阵剩 3 格**（`tool_calls` / `多轮上下文` / `reasoning`）~~ → **2026-11-29 全部有结论**：`tool_calls` **✔已验证**（body 带 `tools` 1 个 function `get_weather` + `tool_choice=auto` → 上游回 **`tool_calls` 1 条**：`function.name=get_weather`、`arguments={"city":"北京"}`、**`finish_reason="tool_calls"`**）；多轮上下文 **✔已验证**（第一轮记自造词「紫罗兰七号」→ 第二轮问「那个词是什么」→ 答「紫罗兰七号」）；`reasoning` 字段 **n/a（不适用 ≠ 未测）** —— `gpt-4o` 家族不出 `reasoning_content`，上游带 reasoning 的模型走 `/responses` 端点、**不在 v1 收录范围**（§6.2.2）→ v2 支持 Responses 入站时才需重测。**前置条件也已验**：`ensure_token` 自动刷新成功（库里那份已过期 2026-11-28 22:55 仍换出新 token → **T20 自动续期机制真机成立**）｜模型目录 19 个｜**R-6 四头逐条一致**｜经真网关流式 + 非流式均成功（`usage_log` `estimated=0`）｜**Drop 守卫复查：渠道已还原 `enabled=0`** | —（已闭环，提交 `36cd86d`）；留档 `docs/reviews/2026-11-29-copilot-matrix-cells.md` |
| 9 | 🟡 | **T22 WorkBuddy 4 项未验 + 1 项待头头拍板**：① 请求体 / 响应体 JSON schema（daemon **字节级透传** body → 与「v1 入站仅 OpenAI chat」的兼容性未实测）② 真实 chat 端到端（WorkBuddy **未运行** → 本轮无活体抓包）③ `/v2/user/cloudagent/quota` 响应形状（额度查看降级档要用）④ `X-Device-Token` 在**非签到**场景是否也附带 ⑤ **T23 凭证策略 P4 待头头拍板**（a 用户显式提供 token / b 逆向定制 Electron 取构建期密钥 / c 降级档「保活 + 额度 + 模型目录」） | ①② 要等 **P4 定 + WorkBuddy 起来** → 跑一次真机（临时开渠道 → 测完还原，同 T21 的 Drop 守卫口径）；③ 走 a / b 任一凭证路后可测；④ 抓一次活体请求行（CDP 9222）；⑤ **头头一句话即可**，本卡**不自行决定** |
| 10 | 🟡 | **WorkBuddy 线付费前不可交付**（头头 2026-11-28 口述 + 本机补证）：**没有付费之前无法在 WorkBuddy 建立 token** → **M4 判据②付费前不可达**。本机事实：账号 `personal` / `openplatform` 登录、**会话是活的**、`session_usage` 46 行显示 credits 在消耗 —— 但那是**自己账号的额度**，**不是可对外反代的凭证**；发行版硬事实：**没有面向第三方的官方 API Key**（`/v2/api-keys` 只签 15 分钟临时 key）→ 唯一长期凭证是会话 `accessToken`（at-rest 加密） | **T23 延后到付费后**；付费后**第一件事查官方 API Key / 开发者通道**（发行版另有 `open.workbuddy.cn` / `api.skillhub.cn` / `open-test.workbuddy.cn` 等域**待查**），**不默认走逆向**；付费前可做的只有**免鉴权两件**（`GET /v3/config` 保活 + `product.cloudhosted.json` 模型目录）→「额度查看」需鉴权，付费前也不可达 |
| 11 | 🟡 | **T25 声明式站点没在真实第三方平台跑通** —— e2e 上游是 `127.0.0.1` mock（`checkin_spec_e2e.rs`），「**真实平台 + 真实登录态 + 真实积分字段**」这条链没验过；「查余额」同理（只在 mock 上验过 1200 与「本次拿到」400 分开）。内置目录只收了 2 个已实测条目（ModelScope / MiniMax Code）+ 空白模板 | ① 用户接一家真实平台后跑一次签到 → 看 `checkin_result.reward_json` 的 `amount` 是否与平台页面到账一致；② 余额查询看 UI「当前余额」与平台控制台是否一致；③ 验完把该平台 spec **回填进内置目录**（`checkin::catalog::builtin_catalog`），目录就是这样「实测后回填、慢慢长」；④ **不做**：验证码 / 指纹 / 签名类平台一律不接（AGENT.md §5.7） |
| 12 | 🟡 | **T24「启用后真实 Copilot 对外可用」——真实上游对话已于 2026-11-29 跑通**（`copilot_outbound` 实测：渠道临时打开 → 真网关 → 真实 Copilot 上游 → 流式 + 非流式均成功、`usage_log` `estimated=0`、测完渠道已还原 `enabled=0`）。**剩的只是 T24 产品路径**：本机鼠标被屏蔽 → 点不了「启用 Copilot 渠道」那个开关 → 「面板点选 → 勾选确认 → 别名数 0→19 → 拿别名走一次对话」这条**完整链**还没走通 | 用户自己在 Copilot 面板点一次「启用 Copilot 渠道」→ 勾选确认 → 看「模型预览」别名数从 0 变 19 → 拿一个别名走一次对话。**注意**：确认记录会**留在渠道上**（删渠道才清） |
| 13 | 🟡 | **T10 剩余：A 类 7 列真实矩阵 + 预设 `stable` / `partial` 标注** —— 头头 2026-11-26 决定「先不测真实上游」，本项按**挂起**收口（**非阻塞**）；未测单元格一律标「· 未测」，**不猜渠道能力** | 拿到任一 A 类渠道真实 API Key → `python scripts/channel_matrix.py --store "$env:APPDATA/llm-router/store.db"` 覆盖 `docs/reviews/channel-matrix-<日期>.md` → 按全绿 / 部分绿回填预设标注 |
| 14 | 🟡 | **M1 判据① 真实 DeepSeek 版**（「与 DeepSeek 完成一轮带工具调用的多轮对话」目前只有 **mock 上游**版本）—— 与 #13 **同一前提**（同一把 key 同时解锁两者） | 同 #13 |
| 15 | 🔴 | **T23 WorkBuddy adapter** —— 卡已存在（03 T23），**付费前不开** | 依赖 #10（付费）+ #9 ⑤（P4 拍板）；两者到位后按 03 T23 卡片执行 |
| 16 | 🔴 | **T24 的 WorkBuddy 半边** —— Copilot 半边已完成，WorkBuddy 那半边未做 | 依赖 T23；后置时**只加一行受限清单 + 一段声明**（`providers::compliance::RESTRICTED_PROVIDERS` + 与 `COPILOT_TOS_STATEMENT` 同构的声明），**不改 §6.8 结构** |
| 17 | ✅ | ~~**价目表编辑 UI** —— M2 明确「另排一张卡」，**至今未开卡**；当前价目表只能靠 `price_*` IPC / v8 迁移播种，用户改不了价。**2026-11-29 已补任务卡 03 T28（待头头批准）**：现状 = 后端 5 个 `price_*` IPC **全齐**（`lib.rs:185-189` 已注册）、前端**一个都没调**（`src/` 搜 `price_*` 零命中）→ 补一个「**运维**」组面板（按 provider 分组的列表 + 增删改 + 试算）；**后端只扩 `price_preview` 返回形状**（带上命中的 pattern → 不在前端复刻匹配规则）；**不改 schema、不加迁移**~~ → **2026-11-29 已闭环（T28，头头批准后落地）**：「**运维**」组新增价目表面板（组内顺序 **熔断 → 价目表 → 用量**）—— 按 provider 分组的列表 + provider 下拉过滤 + 模型名搜索 + 行内改三档单价 + 新增行 + 删除行（模态确认）+ 试算框（显示命中了哪条 pattern）；**改价回执「已重算 N 行历史成本」**（真机实测：临时加 `copilot/gpt-4o-mini-2024-07-18` → 回执「已重算 **15** 行历史成本。」→ 14 行历史成本由「未知」变已知；删价 → 成本回「未知」（NULL），**不是 ¥0**）；**后端只扩 `price_preview` 返回形状**（`Option<i64>` → `Option<PricePreview>{ cost_micros, entry }` → 前端**不自己复刻** `matches_pattern`，不造第二份匹配真值）；**不改 schema、不加迁移**；**Tauri IPC 参数名映射已双重钉死**（`input_per_1m` → **`inputPer1m`**，源码实证 + 运行时正反证）→ 新增「IPC 调用约定」口径进 02 §8.3.1；**10 条判据逐条实测全绿**；**副作用零**（一次性探针行全部删除 → 库与 UI 回到操作前状态） | —（已闭环，提交 `339c295`）；口径 02 §8.3.1 + §6.7 + §13 **v0.41**；任务卡 03 **T28**；留档 `docs/reviews/T28-price-table-ui.md` |
| 18 | 🔴 | **HAR 导入模板的人工维护面**：① **无断言编辑 UI** —— 导入的模板带**录制时的状态码**（ModelScope 匿名态 401 / 真实成功 200）→ **用户必须自己改**；② **csrf 不自刷新** —— 模板只固化录制那一刻的 Cookie，**重录 HAR** 才更新 | 已记 backlog，待开卡；开卡前先确认是否用声明式站点（T25）覆盖同类场景 → 避免做两套 |
| 19 | ✅ | ~~**macOS launchd 分支未在真机验证**（本机是 Windows）—— 代码有 plist 生成分支，但真机只验过 Windows 计划任务路径~~ → **2026-12-14 随「系统兜底移除」一并闭环**：头头指令「应用没有启动时不能使用 windows 计划任务（侵入性影响用户环境）」 → 方案 A 拍板 → **`checkin::system` 整模块删除**（含 macOS launchd plist 生成 + `launchctl` 加载分支）→ **launchd 分支不复存在，无从验**。本项**不是「验过了」，而是「机制已移除」** | —（已闭环，提交 `b3c4943`）；口径 02 **§7.2.1 §4** + §13 **v0.44**；任务卡 03 **T17**；留档 `docs/reviews/T17-drop-system-scheduled-task.md`；提案 `docs/reviews/proposal-drop-system-scheduled-task.md` |
| 20 | ✅ | ~~**Windows 计划任务默认「仅当用户登录时运行」** —— 用户**注销**后计划任务不触发 → 签到在注销态不跑（注意：与「**应用关闭**时仍触发」是两件事，后者已验 ✅）。**2026-11-29 实查补充**：两个任务都是 `Logon Mode: Interactive only` + `Power Management: Stop On Battery Mode, No Start On Batteries`；本机无电池，故电池条件本轮不构成因素~~ → **2026-12-14 随「系统兜底移除」一并闭环**：本条的待办是「**确认是否显式配置触发器 / 改用不依赖登录态的注册方式**」—— 头头拍板方案 A（**完全移除**）后**这条待办整体作废**：本项目**不再注册任何系统级调度对象** → **没有计划任务可配触发器**，「注销后不触发」的问题**不复存在**。本项**不是「验过了」，而是「机制已移除」** | —（已闭环，提交 `b3c4943`）；口径 02 **§7.2 / §7.2.1 §4** + §13 **v0.44**；任务卡 03 **T17**；留档 `docs/reviews/T17-drop-system-scheduled-task.md` |
| 21 | ✅ | ~~**【新发现 2026-11-29】计划任务在「用户会话未就绪」时被系统拒绝**：机器开机晚于任务触发时刻时（如本轮 `LastBootUpTime` = 08:49:25 vs MiniMax Code 任务 `Start Time` = 08:20:00），`Interactive only` 的任务被唤起时无交互桌面 → **`Last Result = 0x800710E0`（`ERROR_REQUEST_REFUSED`）** → **该站签到当日不跑**（应用关闭 → 无应用内补签兜底）。**已排除**：应用逻辑（手动 `schtasks /run` 立刻 `Last Result: 0` 且真跑成功、落库 `ok=1`）、「昨天忘了领」（同日 09:00 的 ModelScope 任务成功）。**2026-12-14 实查补充两条同族隐患**：① **两个兜底任务的动作都指向开发态构建** `"D:\Code\llm-router\src-tauri\target\debug\llm-router.exe" --checkin-once --site <id>` —— 换 release 或清掉 `target\debug\` 后 exe 不存在 → 任务**静默失败**（仍显示 Ready，跑起来直接找不到程序；`Last Result` 会是 0x1 或类似「无法启动」码）；② 仍为 `Logon Mode = Interactive only`（注销后不触发）~~ → **2026-12-14 已闭环（头头拍板，方案 A「完全移除」）**：判定**注册系统对象属擅自修改用户操作系统环境、侵入性不可接受** → **本项目不再注册任何系统级调度对象**（不建 Windows 计划任务、不写 macOS launchd agent）。改动：`checkin::system` 整模块删除、`checkin_system_sync` IPC 删除、`SiteSummary` 减 4 个 `systemTask*` 字段、UI 删「同步系统兜底任务」按钮、`CronShape` 删除、2 个真机计划任务 e2e 用例删除 → **代码净减约 960 行**。**保留 `--checkin-once` CLI**（不注册任何系统对象 → 零侵入）。**代价已知并被接受**：**用户不开应用 → 该签的周期就漏了**（下次打开补最近一个周期，更早的不补）—— 「补签」语义本身**完整保留**（原本三处判定 → 现两处：应用启动 + 每分钟 tick）。**已执行的止损**：本机两个计划任务已 `schtasks /delete /f` 注销（复核 = 0 个） | —（已闭环，提交 `b3c4943`）；口径 02 **§7.2 / §7.2.1 §3 §4 §5** + §13 **v0.44**；任务卡 03 **T17**；留档 `docs/reviews/T17-drop-system-scheduled-task.md`；提案 `docs/reviews/proposal-drop-system-scheduled-task.md` |
| 22 | ✅ | ~~**【新发现 2026-11-29】预设默认模型建议值已明显滞后官方**（02 §6.1.1 的 7 个「未实测建议值」）~~ → **2026-11-29 已按各渠道官方当前模型目录全部换新**（T27）：DeepSeek `deepseek-chat` → **`deepseek-flash`**（官方 2026-04-24 条：`deepseek-chat` 于 **2026-07-24 停用**；2026-09-10 起只认 `deepseek-flash`）｜Kimi `moonshot-v1-8k` → **`kimi-k3.1-pro`**（官方模型列表页把它列在「**已下线模型**」）｜GLM `glm-4-flash` → **`glm-5.3-flash`**（**`glm-5.4` 的模型 API 尚未开放**——官方概览页明写「模型 API 将在完成安全评估后开放」→ 只能取当前可用的普惠档；上一代是免费档 → 同档取）｜MiniMax 国际 / 国内 `abab6.5s-chat` → **`MiniMax-M3.1-Flash`**（官方 Model List 在售 LLM 只有 M3.1-Flash 与 M3）｜百炼 `qwen-plus` → **`qwen3.7-plus`**（官方「选择模型」页主推 `qwen4-max` / `qwen3.7-plus` / `qwen3.8-flash`，`qwen-plus` 已不在推荐；上一代是均衡档 → **同档**取）｜硅基流动 `deepseek-ai/DeepSeek-V3` → **`deepseek-ai/DeepSeek-V4.1-Flash`**（V3 **2025-10-09 已下线**）。**牌价联动**：新增 `dashscope/qwen3.7-plus`（2 / 8 / 0.4 元每百万 tokens，取主列表价不取限时 8 折）+ 修正 `glm-5.3-flash-x` → **`glm-5.3-flashx`**（官方 Model Code 精确拼写；旧拼写**永不命中**）+ **新增迁移 v9 补播**（改常量只对新建库生效 → 已有库靠 v9 拿到新行，`INSERT OR IGNORE` 不覆盖用户改过的价）。**定性不变**：仍是「未实测建议值」；**不擅自给预设打 `stable` / `partial` 标**（属 #13） | —（已闭环，提交 `d534c45`）；口径见 02 §6.1.1 / §8.3 / §13 **v0.38**；任务卡 03 **T27**；留档 `docs/reviews/2026-11-29-preset-default-models.md` |
| 23 | ✅ | ~~**【新发现 2026-11-29】`kimi-k3.1-pro` 的预填牌价本轮未重新核**~~ → **2026-11-29 已按三个官方一手来源逐项复核**：Kimi 官网定价说明页 `www.kimi.com/resources/kimi-k3-1-pro-pricing`（厂商第一手，内嵌静态价表）｜百炼官方文档站 `help.aliyun.com/zh/model-studio/kimi-k3-1-pro`（交叉验证，CNY 静态表）｜Kimi 官方新闻稿 `www.kimi.com/news/kimi-k3-1-pro`（旁证）→ **输入 13 / 输出 68 / 缓存命中 1.3 元每百万 tokens，与预填行完全一致 → 价目表零改动、零迁移**；顺带核到 `kimi-k3.1-pro-highspeed`（26 / 136 / 1.3）与 `kimi-k3`（20 / 100 / 2.0）同样一致；`kimi-k2.5 / k2.6 / k2.7-code` 已下线但**保留历史行**（02 §8.3「单一价目快照」口径）。**附带**：① 原计划的「英文静态表」路线在 Kimi 这家**不必走**——官网自营的资源页本身就是静态表（`platform.kimi.com/docs/pricing/chat.md` 的表格是客户端渲染、抓不到）；② **新发现**：Kimi K3 系列官方把「缓存写入」按 TTL 分两档单列计费 → 账本 **#24** | —（已闭环，提交 `4462f25`）；口径 02 §8.3 + §13 **v0.39**；留档 `docs/reviews/2026-11-29-kimi-price-verify.md` |
| 24 | ✅ | ~~**【新发现 2026-11-29】Kimi K3 系列的「缓存写入」官方按 TTL 分两档单列计费**（`5m` = 输入价、`1h` = **2× 输入价**；**官方默认 TTL 是 `5m`**），而本价目表只有三档（无独立缓存写档）→ 缓存写入按输入价计。**默认情形金额正确**（两档价恰好相同）；**客户端显式传 `prompt_cache_options.ttl="1h"` 时（R-8 透传、不拦），缓存写入那一段成本被低估约一半**。**另一处**：网关只认 Anthropic 的 `cache_creation_input_tokens`（`gateway/usage.rs:125`），**Kimi 的 `usage.prompt_tokens_details.cache_write_tokens` 采不到** → 那部分 token 混在 `prompt_tokens` 里按输入价计。**只影响成本显示，不影响功能**~~ → **2026-11-29 头头裁决取「方案 B（声明式）」**：口径已写进 02 §8.3 已知限制（默认 `5m` 准确 / 触发条件 = 显式 `ttl="1h"` / 低估约一半 / 只影响成本显示 / **预算告警会偏晚** / 采集缺口）+ §13 **v0.40**；**零产品代码改动、零 schema、零迁移**。精确修（方案 A）**备而不排** → 账本 **#25**（**2026-11-29 因 #17 开卡，重开触发线②命中 → 已升 🔴**；头头**预先裁决按「通用两档写价」做**） | —（已闭环，提交 `50d618a`）；口径 02 §8.3 + §13 **v0.40**；提案与裁决 `docs/reviews/proposal-kimi-cache-write-pricing.md` §8；证据 `docs/reviews/2026-11-29-kimi-price-verify.md` §4 |
| 25 | ✅ | ~~**Kimi 缓存写入计价的精确修（方案 A）** —— 提案 `docs/reviews/proposal-kimi-cache-write-pricing.md` 已备齐（官方事实基线 + **三个关键设计陷阱**：只补解析会**双计**、历史行迁移语义、TTL 档来源优先级 + 影响面 + 验收判据），**2026-11-29 头头裁决不排期**（先走 B 声明式）；将来若触发，价目表按「**通用两档写价**」表达（`cache_write_5m` / `cache_write_1h` 两列），**不再重复裁决**。**⚠ 2026-11-29 重开触发线②已命中**：账本 #17（价目表编辑 UI）已闭环 → **本项由 🟡 升为 🔴**（不再是挂起）~~ → **2026-11-29 已闭环（T29，头头批准开卡后按本卡口径落地）**：① **价目表加两列** `cache_write_5m_per_1m` / `cache_write_1h_per_1m`（**通用两档**，不绑死 Kimi）；⚠ **写价两列的空值语义与既有三列不同** —— `NULL` = **未配置 → 该档按输入价计**（保证迁移前后历史成本不变）｜`0` = **显式免费**｜`>0` = 单价；既有三列仍是 `NULL` ≡ `0` = 不计费。② **换算公式同改（防双计）** —— 可计费输入扣掉「已含在 `prompt_tokens` 里」的写入；**「是否已含」由来源字段判定**（OpenAI/Kimi `prompt_tokens_details.cache_write_tokens` → 已含；Anthropic `cache_creation_input_tokens` → 不含），**不做 provider 特判**，标记落库为 `cache_write_in_prompt`（v2 接 Anthropic 才靠它不双计）。③ **采集缺口补上** —— 解析 `cache_write_tokens` + 上游响应头 `Msh-Usage-Cache-Write-Tokens-5m/1h` 拆档 → 入站 `prompt_cache_options.ttl` 兜底 → 默认 **5m**（官方默认 TTL），**两档之和恒等于写入总数**。④ **迁移 v10 `cache_write_pricing`** —— 补列 → **老行写入一律归 5m 档**（→ 迁移前后 `cost_micros` **逐行不变**、历史行不重算、账目连续）→ `COALESCE` 补播 **Kimi 三行写价**（13/26、26/52、20/40 元每百万 tokens，1h = 2× 输入价），**不覆盖用户改过的价**（含用户显式填的 `0`）。⑤ **前端** —— 价目表面板 **5 列 → 7 列**（两列写价 + 新增行表单两个输入框 + 试算区加「缓存写入 token」与 TTL 档选择）；**真机发现并修掉一个 UI 问题**（7 列横向溢出把 `1h` 档与「操作」列挤出视口 → 表头换行 + 收窄输入框 + `.table-scroll` 横向滚动兜底）。**9 条判据逐条实测全绿**；**副作用零**（一次性探针行全部删除 → 真机库 `price` 48 行 / `usage_log` 15 行 / `cost_micros` 全 NULL，**迁移前后逐行一致**）。**回归**：`cargo test --all-targets` → **562 passed / 0 failed / 4 ignored / 0 告警**（基线 544 + 18）；前端 `node --test` → **90 / 90**（基线 86 + 4）；`npm run build` → **42 modules / gzip 73.21 kB**。**遗留限制**：采集链路证据来自 **mock 上游 e2e**，**未**用真凭证打真实 Kimi 上游（响应头字段名来自官方文档，未在真实上游抓包验证） | —（已闭环，提交 `df86c53`）；口径 02 **§8.3** + **§8.3.2** + §13 **v0.42**；任务卡 03 **T29**；留档 `docs/reviews/T29-cache-write-tiered-pricing.md` |
| 26 | ✅ | ~~**【新发现 2026-11-29】真机库 `store.db` 仍停在 schema v8，迁移 v9 尚未应用** —— 只读查库实测：`schema_migrations` 只有 v1–v8；`price` **47 行**；`dashscope` **只有 `qwen-plus`**（**缺 `qwen3.7-plus`**）｜`glm` 仍有**旧拼写 `glm-5.3-flash-x`**、**缺官方拼写 `glm-5.3-flashx`** → **这两个模型在真机上的成本显示为「未知」（NULL）**。**根因（非代码缺陷）**：v9 在**应用启动时**才跑，自 #22 那轮（2026-11-29 下午）落地后**真机应用未再启动**；v9 实现本身已单测验证（`INSERT OR IGNORE` 重播全表 + 清旧 pattern 行）~~ → **2026-11-29 已闭环**：用 `target/debug/llm-router.exe --checkin-once` 触发迁移（**不起 UI、不起网关**；两个签到站点均「本周期已跑过」→ 零副作用），随后**只读**复查库：`schema_migrations` = **v1–v9**、`price` **47 → 48 行**、`dashscope/qwen3.7-plus` 在、**`glm-5.3-flash-x` 消失且 `glm-5.3-flashx` 在** → 百炼 `qwen3.7-plus` 与 GLM `glm-5.3-flashx` 的成本不再显示「未知」（T28 真机复验：价目表面板列出 `qwen3.7-plus` = 2 / 8 / 0.4，`glm` 组 10 行含 `glm-5.3-flashx`） | —（已闭环，提交 `339c295`）；口径 02 §13 **v0.41**；任务卡 03 **T28**；证据 `docs/reviews/T28-price-table-ui.md` §6 |

| 27 | ✅ | ~~**【新发现 2026-11-29】T29 的采集链路证据来自 mock 上游，真实 Kimi 上游未验** —— ① **写价响应头字段名 `Msh-Usage-Cache-Write-Tokens-5m/1h` 来自官方文档，未在真实上游抓包验证**（大小写不敏感、缺档时的行为只在 mock 上验过）；② **真实 Kimi usage 样本未取**（Kimi 实际回的 `usage.prompt_tokens_details` 字段名 / 是否带 `cache_write_tokens` 未见实物）；③ **真实客户端显式传 `prompt_cache_options.ttl="1h"` 的端到端未跑**（只验了 mock 侧入站 ttl 兜底）。**本轮不自行用真凭证打真实上游**（配额 / 账号 / 成本风险）~~ → **2026-11-30 已闭环**：真实 Kimi 官方国内站（`api.moonshot.cn` + 模型 `kimi-k3.1-pro`）+ **真网关** 跑五条真实请求**逐笔对账** —— ① **写价响应头真实存在、头名全小写**（`msh-usage-cache-write-tokens-5m: 768` / `-1h: 0`；1h 档请求则相反）；② **`usage.prompt_tokens_details.cache_write_tokens` 字段名与官方文档一字不差**，值与响应头**逐笔一致**；③ **客户端显式传 `prompt_cache_options.ttl="1h"` 真产生 1h 档写入** —— 落库 `cache_write_1h_tokens=768` / `cache_write_in_prompt=1`，成本按 **26 元/百万**（2× 输入价）= **38 914 micros**，**与独立手算逐笔一致**（若错落 5m 档会少 **9 984** = 768×13）→ **分档计价在真实上游上成立**；④ **写入扣减防双计成立**（可计费输入 = `prompt_tokens − 缓存命中 − 已含在 prompt 里的写入`，五条真实请求成本全部手算一致）；⑤ **T29 的实现无需返工**。**顺带记三条**：上游还有第三个缓存头 `msh-context-cache-token-saved`（命中侧 → **不采集**，与 `usage.prompt_tokens_details.cached_tokens` 冗余、不影响成本）｜免费组 `msh-gid: free` **有速率限制**（连续两次请求会 429、冷却 60 s → 网关分类 `rate_limit_error` + 落一行 token 全 0 的 error 行）｜**验 1h 档必须用不同前缀**（同内容第二次请求会命中还没过期的 5m 缓存 → `cache_write=0`、两档都 0，看着像「1h 没生效」其实是「压根没写入」）。**副作用已清理**：一次性 client key **已删**、临时 Kimi 渠道**置 `enabled=0`**（配置与凭证保留、渠道面板可一键启用）、**明文 key 全程不进聊天记录 / 不进 git / 不落日志**（剪贴板 → 本地交接文件 → 保险库 → 交接文件立即删除） | —（已闭环，提交 `8173077`）；口径 02 **§8.3.2** + §13 **v0.43**；留档 `docs/reviews/T27-kimi-real-upstream.md`（含原始证据 `docs/reviews/t27-evidence.txt`） |

> 未列入本表的待办视为丢失：任何新待办必须入表。
