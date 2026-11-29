# 2026-11-29 — 实况核对留档（§8 账本对账 + 三个 ⏳ 验证点实测）

| 项 | 值 |
|---|---|
| 日期 | 2026-11-29 |
| 性质 | **不是新任务卡**——本轮不实现新功能，只做三件事：① 读 `HANDOFF.md` / `AGENT.md` / `03-delivery-plan.md` 确认账本口径；② **实查本机真况**（git / 库 / 计划任务 / 工具链），发现账本与现实有多处出入；③ 命中 ⏳ 验证点**先实测再实现**（AGENT.md §6-5），实测结论回填 02 与本留档 |
| 改动范围 | **仅文档**：`docs/reviews/2026-11-29-reality-check.md`（新增）＋ `docs/planning/02-technical-design.md`（§6.1 复核注 + §13 变更记录）＋ `HANDOFF.md`（§8 账本对账）。**未改任何代码**，**未改 schema**，**未动真机库**（只读查询 + 一次计划任务手动触发） |
| 回归 | `cargo test --all-targets` → **539 通过 / 0 失败 / 4 ignored**（与 T24 留档口径一致） |

---

## 1. 结论先行

**§8 账本 20 行里，付费前真正能推进的只有 3 条**（#4 / #8 / #12），本轮已把其中两条的**外部前提全部实测打通**，剩下一条（#8）需要改真机工具；另有一条**新发现**（计划任务在开机时刻被拒）必须当轮入表。

**账本与现实有 5 处出入**（§4），其中 2 处直接影响「下一步做什么」的判断。

---

## 2. 本机真况实查（不采信文档自述）

### 2.1 仓库与工具链

| 项 | 实测值 |
|---|---|
| 分支 / 提交 | `dev` @ `655697c`（与 `origin/dev`、`origin/main`、本地 `main` 四者同 commit） |
| 推送欠账 | **0**（`git log --oneline @{u}..` 空） |
| 工作区 | 仅 `?? .agents/`（工具目录，非本项目产物，见 §5） |
| 工具链 | cargo 1.90.0 / rustc 1.90.0 / node v22.16.0 / Python 3.13.5 |
| `cargo build --example copilot_outbound` | **成功**（24.45 s，0 告警） |

### 2.2 真机库实况（`%APPDATA%\llm-router\store.db`，只读）

| 表 | 实测内容 |
|---|---|
| `channel` | 4 行：ModelScope 签到（enabled=1）、MiniMax Code 签到（enabled=1）、通知占位（enabled=1）、**GitHub Copilot（enabled=0，`meta_json` = `{}`）** |
| `credential` | 4 条，全为**密文**（BLOB）：ModelScope `cookie`、Copilot `oauth_gh_token`、Copilot `oauth_copilot_token`（`expires_at` = 1795877725 = **2026-11-28 22:55**）、通知占位无凭据 |
| `model` | 22 行（19 个 enabled 全属 Copilot 渠道 + 3 个 embeddings 已禁用） |
| `price` | **47 行**（T13 播种，未动） |
| `client_key` | **0 行** |
| `checkin_site` | 2 行：ModelScope（`0 9 * * *`）、MiniMax Code（`20 8 * * *`），均 enabled=1 |
| `checkin_result` | 24 行；最新 id=24（2026-11-29 14:51:35） |
| `account` | 2 行；ModelScope 默认账号 `quota_json` = `{"points":200,"source":"checkin","unit":"magicube",...}` |
| `usage_log` | 8 行，全 `status=success`、**`estimated=0`**（真实上游 usage） |
| `circuit_state` | **空**（无熔断记录） |

### 2.3 Windows 计划任务实况

```
\LLM Router Checkin - site_182212017abbf1808375126911d9c85d   (ModelScope)
   Logon Mode: Interactive only   Power Management: Stop On Battery Mode, No Start On Batteries
   Last Run Time: 2026/11/29 9:00:01    Last Result: 0
\LLM Router Checkin - site_be349863212e1e94368062b134468038   (MiniMax Code)
   Start Time: 8:20:00   Start Date: 2026/11/27
   Last Run Time: 2026/11/29 8:55:25    Last Result: -2147020576  (0x800710E0)
```

> `-2147020576` = `HRESULT_FROM_WIN32(4320)` → **`ERROR_REQUEST_REFUSED`**（任务被拒绝执行，不是应用内部错误码）。

---

## 3. 三个 ⏳ 验证点的实测结论

### 3.1 ⏳ #4 —— 国产渠道 base_url 复核（**已完成，回填 02 §6.1**）

方法：逐家读**官方公开文档**（不需要真 key，因此**不依赖任何外部条件**）。

| 渠道 | 官方文档口径 | 与本项目预设比对 | 结论 |
|---|---|---|---|
| DeepSeek | `base_url (OpenAI)` = **`https://api.deepseek.com`**；chat 端点 `/chat/completions`（**不带 `/v1`**，SDK 用 `base_url` 补 `/v1` 亦可） | 预设 `https://api.deepseek.com` + `/v1/chat/completions` | **base_url 一致** ✅ 路径 `/v1/chat/completions` 官方 OpenAI SDK 写法同样支持 ✅ |
| Kimi | 官方示例（`platform.kimi.com/docs/guide/quickstart`）`base_url="https://api.moonshot.cn/v1"`、`curl https://api.moonshot.cn/v1/chat/completions`；**文档站已迁至 `platform.kimi.com`**（`platform.moonshot.cn/docs` 308 重定向到此，**API 域名不变**） | 预设 `https://api.moonshot.cn` + `/v1/chat/completions` | **base_url 一致** ✅（与官方字面量逐字符相同） |
| GLM | 官方示例（`docs.bigmodel.cn/cn/guide/develop/openai/introduction`）`base_url="https://open.bigmodel.cn/api/paas/v4/"`；当前主力模型 **`glm-5.3`**（思考模式示例用 `glm-5.2`） | 预设 `https://open.bigmodel.cn` + `/api/paas/v4/chat/completions` | **base_url 与路径一致** ✅（拼装结果 = 官方 `base_url` + `chat/completions`） |
| 阿里百炼 | **base_url 已变**：推荐 `https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`；**旧域名 `https://dashscope.aliyuncs.com` 仍可正常使用**（原文「现有域名仍可正常使用」） | 预设 `https://dashscope.aliyuncs.com` + `/compatible-mode/v1/chat/completions` | **现预设仍可用** ✅（官方只是**建议**迁移到业务空间专属域名） |
| 硅基流动 | `base_url` = **`https://api.siliconflow.cn/v1`** | 预设 `https://api.siliconflow.cn` + `/v1/chat/completions` | **拼装结果等价** ✅（预设把 `/v1` 放在路径模板里，官方放在 base_url 里 → 最终 URL 相同） |
| MiniMax 国际 | 文档站 `platform.minimax.io`，OpenAI 兼容端点 `POST /v1/chat/completions` 与 `/v1/text/chatcompletion_v2` 并存 | 预设 `https://api.minimax.io` + `/v1/text/chatcompletion_v2` | **与 02 §4.2 已核实口径一致** ✅ |

**结论**：**7 个预设的 base_url 与出站路径全部与官方文档对得上，没有一条需要改**。§6.1 那句「为通用常识，实现时以各自控制台文档复核」可以升级为「**已按官方文档逐家复核（2026-11-29）**」。

**同时发现一个「未实测建议值」的实际过期**（不影响 base_url，属 §6.1.1 默认模型建议值）：官方当前在用的模型名与预设里的默认建议值已明显不同代——DeepSeek 文档现用 `deepseek-flash`（旧名 `deepseek-v4-flash` 已退役）、Kimi 现用 `kimi-k3.1-pro` / `kimi-k3.1-pro-highspeed`、GLM 现用 `glm-5.3`（思考模式示例 `glm-5.2`）、百炼示例用 `qwen4-max`、MiniMax 现用 `MiniMax-M3.1-Flash` / `MiniMax-M3`。预设里的 `deepseek-chat` / `moonshot-v1-8k` / `glm-4-flash` / `abab6.5s-chat` / `qwen-plus` / `deepseek-ai/DeepSeek-V3` 属于**上一代公开常识值**。按 §6.1.1 口径它们本就标注「未实测建议值、可改」，**本轮不擅自改**（改预设属产品口径变更 → 走提案），**记为新待办**。

### 3.2 ⏳ #8 —— Copilot 实测矩阵（**外部前提已全部打通，剩「改真机工具」一步**）

跑 `cargo run --example copilot_outbound`（**全程真实上游**，渠道临时打开 → 测完自动还原）：

| 步骤 | 实测结果 |
|---|---|
| Copilot token | `ensure_token` **自动刷新成功**（库里那份 `expires_at` 已过期 2026-11-28 22:55，仍能换出新 token → **T20 的自动续期机制在真机上成立**） |
| 模型目录 | 真实拉取成功，收录 **19 个**（只收 chat 端点 + 策略启用）→ 落库「新增 0 / 更新 19 / 禁用 0」 |
| 出站 URL | `https://api.individual.githubcopilot.com/chat/completions`（**不带 `/v1`**） |
| R-6 四头 | `copilot-integration-id: vscode-chat` / `editor-version: vscode/1.104.1` / `editor-plugin-version: copilot-chat/0.26.7` / `user-agent: GitHubCopilotChat/0.26.7` ✅ 全部一致 |
| `x-request-id` | 每次不同（UUID v4）✅ |
| 经真网关流式 | **成功**，6 帧，上游真回话；`usage_log` → `status=success tokens=13/20 estimated=0` |
| 经真网关非流式 | **成功**，上游回「我是一个人工智能助手…」 |

**通道守卫复核**：跑完复查 `channel` 表 → Copilot 渠道 `enabled=0`、`meta_json` = `{}` → **Drop 守卫生效，渠道已还原**（AGENT.md §5.5「反代默认关闭」守住）。

**剩余唯一障碍**：#8 要的另外三格（`tool_calls` / 多轮上下文 / `reasoning`）**需要改真机工具**——`examples/copilot_outbound.rs` 当前只发单轮问答（`messages` 只有一条 user）。改法明确：给 `run_chat` 加 `tools` 参数分支 + 加一组带历史 messages 的多轮用例。

### 3.3 🟡 #12 —— T24「启用后真实 Copilot 对外可用」（**实测已完成，只差用户点一下确认**）

本轮实测证明：**渠道一旦启用，经真网关走真实 Copilot 上游对话完全可用**（§3.2 的流式 + 非流式都成功，`estimated=0`，`usage_log` 有落库）。

剩余的**唯一缺口**在 T24 的**产品路径**上：账本原文说「本机鼠标被屏蔽 → 点不了那个开关」，而真机验证是**绕过 UI 直接改库**跑的 → **「用户自己在 Copilot 面板点一次『启用 Copilot 渠道』→ 勾选确认 → 别名数从 0 变 19 → 拿一个别名走一次对话」这条完整链还没走通**。

⚠️ **一个必须写清的副作用**：`copilot_tos_accept` 的确认记录**留在渠道上**（`channel.meta_json`），**删渠道才清**。

### 3.4 🟡 #6 —— T18 成功路径剩余 3 项（**两条已被真机运行自动消解**）

- ① **ModelScope「本次到账 > 0」分支** —— **已自动达成**：本机 `checkin_result` id=22（2026-11-28 09:00:02）与 id=23（2026-11-29 09:00:02）**两条都是 `ok=1` + `reward_json={"amount":200,"unit":"magicube",...}`**，消息均为「ModelScope 签到成功（本次到账 +200 魔粒）」。这正是**次日首次运行**的差值 > 0 分支 —— **它自己跑出来了**，不需要人工干预。
- ③ **积分回写对真实站点** —— **已自动达成**：`account` 表 ModelScope 默认账号 `quota_json` = `{"points":200,"source":"checkin","unit":"magicube","updated_at":1795914002}` → **回写值 200 魔粒已落库**（不是 `{}`）。
- ② **MiniMax Code `/signin/claim` 真正领取响应体 + 领取按钮文案** —— **仍未验**。本轮手动跑 `llm-router.exe --checkin-once --site site_be3498…` 实测输出：「MiniMax Code（网页版）：MiniMax Code 今天已经领过了（连签第 2 天）」→ **走的是幂等路径**，仍是已领过分支。另：昨天（11-28 08:20）那次自动跑落库 id=21 `ok=0`，消息「签到面板里没找到可点的『签到 / 领取』按钮」→ **这条是「按钮找不到」的失败分支，与 #6② 同一个待验点**。

---

## 4. 账本与现实的 5 处出入（当轮修正）

| # | 账本原文 | 实测 | 修正 |
|---|---|---|---|
| A | #8「跑 `cargo run --example copilot_outbound`（临时开渠道 → 测完自动还原）」 | **已跑通**：token 自动刷新 + 19 模型 + R-6 四头 + 真网关流式/非流式全绿 | #8 的**外部前提已全部解除**，只剩「改真机工具补三格」 |
| B | #12「没有真的拿真实 Copilot 账号发起一次对话」 | **已经发过了**（本轮实测，真实上游 + `estimated=0` + 落库） | #12 收窄为「**T24 产品路径**（面板点选 → 确认 → 启用）未走通」，其余已验 |
| C | #6①③「要等次日首次运行」/「两站真机那次都是已领过 → 无新增积分」 | **次日首次运行已自动发生两次**（11-28 / 11-29 各 +200），`quota_json` 已回写 200 | #6 拆成「①②③ 已自然达成」+「② 仍待验」 |
| D | #6 ② 需要「一个**还没领过**的当天」 | 今天手动跑 = 「今天已经领过了（连签第 2 天）」 | 触发线细化：需一个**当天还没领过**的窗口（幂等路径拿不到 claim 响应体） |
| E | — | **新发现**：MiniMax Code 计划任务 `Last Result = 0x800710E0`（`ERROR_REQUEST_REFUSED`），而手动 `schtasks /run` 立刻返回 0 且真跑成功 | **新账本行 #21**（见 §5） |

### 4.1 #21 的根因（已定位到「哪一层」，但**不自行裁决修法**）

- **不是应用逻辑坏了**：同一时刻手动 `schtasks /run` → `Last Result: 0`，`checkin_result` id=24 `ok=1`（消息「今天已经领过了（连签第 2 天）」）→ **CLI 路径完全正常**。
- **不是「昨天忘了领」**：ModelScope 任务 09:00 触发 → `Last Result: 0` → 同一台机器同一时段另一个任务成功。
- **时间线**：本机 `LastBootUpTime` = **2026-11-29 08:49:25**；MiniMax Code 任务的 `Start Time` 是 **8:20:00** → **08:20 时机器还没开机**，任务在 08:55:25 被唤起时**用户会话尚未就绪** → `Logon Mode: Interactive only` + 无交互桌面 → **任务被拒绝**（`ERROR_REQUEST_REFUSED`）。
- **旁证**：两个任务都带 `Power Management: Stop On Battery Mode, No Start On Batteries`（本机无电池，故本轮不构成因素，但**换机器就会变成第二个坑**）。
- **修法涉及产品口径**（`schtasks` 注册要不要显式指定不依赖登录态的运行方式）→ 按 AGENT.md §6-3「先改文档后改码 + 涉及范围变更要上报」，**本卡不自行裁决**，列为待办交头头。

---

## 5. 新发现（当轮入表）

**#21（🔴→🟡 视拍板）Windows 计划任务在「用户会话未就绪」时被系统拒绝**：机器开机晚于任务触发时刻时（如本轮 08:49 开机 vs 08:20 触发），`Interactive only` 的任务以 `0x800710E0`（`ERROR_REQUEST_REFUSED`）失败，**签到当日不跑**（应用关闭 → 无应用内补签兜底）。手动触发可绕过。修法涉及是否放弃「仅当用户登录时运行」→ 需头头拍板。

**#22（🔴）预设默认模型建议值已明显滞后官方**：§6.1.1 的 7 个「未实测建议值」与官方当前在用模型名（`deepseek-flash` / `kimi-k3.1-pro` / `GLM-5.2` / `qwen4-max` / `MiniMax-M3.1-Flash` 等）已不同代。改预设属**产品口径变更** → 需补任务卡 + 头头批准（AGENT.md §6-1）。

**关于 `.agents/` 未跟踪目录**：本轮工作区唯一未跟踪项，内容是 `memory/candidates.jsonl`（工具侧会话摘要，**非本项目产物**）。**未提交、未删除**——归属未定，留给头头裁决（可加 `.gitignore` 或移出工作区）。

---

## 6. 本轮**没有**做的事（边界自证）

- **未改任何产品代码**（`src-tauri/src/**`、`src/**` 零改动）→ 无需新回归。
- **未改 schema、未加迁移、未动真机库**：所有库操作均为 **SQLite 只读连接**（`mode=ro`）；唯一的写操作是**手动触发一次计划任务**（`schtasks /run`），它按设计只追加一条 `checkin_result`（id=24，`ok=1`）—— 这是产品的正常行为，不是副作用。
- **未擅自改预设默认模型**（#22）—— 属口径变更，按 §6-3 上报而非自决。
- **未动 WorkBuddy 线**（付费前提未变，账本 #10 / #15 / #16 维持原判）。
- **未开新任务卡**（#17 / #18 仍待头头批准）。

---

## 7. 证据索引

| 类型 | 位置 |
|---|---|
| 实测命令 | 本文件 §2~§4（命令与输出原文见会话记录） |
| 回归 | `cargo test --all-targets` → 539 / 0 / 4 |
| 示例工具 | `src-tauri/examples/copilot_outbound.rs`（本轮**未改**，只跑） |
| 官方文档 | DeepSeek `api-docs.deepseek.com`｜Kimi `platform.kimi.com/docs/api/chat`｜GLM `docs.bigmodel.cn/cn/guide/develop/openai/introduction`｜百炼 `help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope`｜硅基流动 `docs.siliconflow.cn/docs/userguide/quickstart`｜MiniMax `platform.minimax.io/docs` |
