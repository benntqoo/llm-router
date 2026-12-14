# 提案：去掉 Windows 计划任务（系统兜底）—— 签到只由应用自身驱动

> 提案人：MCode　|　日期：2026-11-30（文档起草）/ 2026-12-14（执行）
> 指令来源：**头头 2026-12-14**：「现在应该要做调整 —— 应用没有启动时不能使用 windows 计划任务，
> 这样侵入式调用很影响用户环境。」
> 口径载体：`docs/planning/02-technical-design.md` **§7.2.1**（调度与补签）
> 账本：`HANDOFF.md` §8 **#21**（🔴 待拍板）｜**#19**（🟡 macOS launchd 未验）｜**#6**（🟡 MiniMax Code 失败）
> 状态：**待头头拍板**（AGENT.md §6-3：范围变更先提案 → 批准 → 更新 02/03 → 才动代码）

---

## 1. 背景与现状

### 1.1 指令要解决什么

系统兜底的落地方式是**在用户环境里注册 Windows 计划任务**（每个「启用 + 有 cron」的站点一个）：

```
LLM Router Checkin - <site_id>
  动作: "<exe>" --checkin-once --site <site_id>
  触发: 按 cron（每天 9:00 / 8:20 等）
  Logon Mode: Interactive only
```

这属于**擅自修改用户操作系统环境**（计划任务是系统级对象，用户在「任务计划程序」里能看见、
能删、也会与自己的任务混在一起）。头头认为这种侵入性**不可接受**。

### 1.2 本机实查（2026-12-14）

```
LLM Router Checkin - site_182212017abbf1808375126911d9c85d   （ModelScope 魔搭）
  cron 0 9 * * *  |  上次 12/14 09:00:01  |  Last Result = 0（成功）
LLM Router Checkin - site_be349863212e1e94368062b134468038   （MiniMax Code 网页版）
  cron 20 8 * * * |  上次 12/14 08:20:02  |  Last Result = 1（失败）
```

**已执行的止损（本次先做，不等提案批准）**：两个任务已 `schtasks /delete /f` 注销，
本机复核 **LLM Router 计划任务 = 0 个**。
> ⚠ 这是**立即生效**的（停止每天在用户环境里跑），但**代码仍会重新注册**——
> 只要用户在 UI 保存 cron 或点「同步系统兜底任务」，任务会再出现。
> → **必须配套改代码**，否则止损会被回滚。

### 1.3 一个关键事实：去掉计划任务，**「补签」能力不丢**

02 §7.2.1 §3 原本写的是「**补签：应用启动 / 每分钟 tick / 计划任务唤起，三处走同一套判定**」，
判定本身是落库去重（`last_attempt_at ≥ last_due_at` → 本周期跳过）。

去掉计划任务后 → **剩两处：应用启动 + 每分钟 tick**。
「应用关着期间漏掉的周期，打开应用时补上」这条**语义完整保留**，只是**触发者**从
「系统定时唤起」变成「用户打开应用」。

→ 真正失去的只有一件事：**用户不开应用，就完全不签到**。

---

## 2. 影响面清单（逐文件）

### 后端

| 文件 | 改动 |
|---|---|
| `src-tauri/src/checkin/system.rs` | **整模块删除**（Windows `schtasks` + macOS `launchd` + 其它平台 stub，约 450 行） |
| `src-tauri/src/checkin/mod.rs` | 去掉 `pub mod system;` |
| `src-tauri/src/commands/checkin.rs` | ① `checkin_set_schedule` 里的「保存 cron → 自动注册/注销计划任务」整段（约 363–378 行）；② `checkin_system_sync` **整个 IPC**（约 450–487 行）；③ `SiteSummary` 的 4 个字段（`system_task` / `system_task_registered` / `system_task_frequency` / `system_task_error`） |
| `src-tauri/src/lib.rs` | 去掉 `checkin_system_sync` 的 IPC 注册 |
| `src-tauri/src/checkin/cron.rs` | `CronShape` 枚举**只为频率映射而存在** → 随 `system.rs` 一起去掉（若确认无其它引用） |
| `src-tauri/src/checkin/cli.rs`、`main.rs` | `--checkin-once` CLI：**建议保留**（它是**通用一次性执行入口**，不注册任何系统对象 → 零侵入；用户可手动跑补签，e2e 也复用它） |
| `src-tauri/tests/checkin_scheduler_e2e.rs` | 删 2 个真机计划任务用例（`windows_scheduled_task_is_registered_queried_and_removed` / `scheduled_task_frequency_maps_cron_shapes`）；**cron 调度 + 去重 + 补签那几条保留** |

### 前端

| 文件 | 改动 |
|---|---|
| `src/checkin/CheckinPanel.tsx` | 删「**同步系统兜底任务**」按钮 + 相关说明文案 + 回执里的兜底分支（`systemTaskError` / `systemTaskRegistered`） |
| `src/checkin/types.ts` | 删 `SiteSummary` 的 4 个 `systemTask*` 字段 + `SystemSyncSummary` 类型 |
| `src/checkin/schedule.ts` | 删 `describeSystemTask` |
| `src/checkin/schedule.test.ts` | 删对应用例 |

### 文档

| 文件 | 改动 |
|---|---|
| `02-technical-design.md` **§7.2.1 §4** | 「系统兜底任务」整节改写为「**不使用系统级计划任务**」+ 写清代价与取舍；§13 追加版本行 |
| `03-delivery-plan.md` **T17** | 卡片落地状态补注「系统兜底已按头头指令移除」 |
| `HANDOFF.md` §8 **#21** | 🔴 → ✅（本次就是拍板）；**#19**（macOS launchd 未验）→ ✅（机制已移除，无从验） |

**净效果**：代码 **减**约 600 行（含测试），少 1 个 IPC、少 4 个返回字段、少 1 个按钮；
（**2026-12-14 实测落地后：代码净减 962 行**，`git diff --stat` 代码部分 11 个文件、+39 / −1001）
**用户环境零侵入**（不再注册任何系统对象）。

---

## 3. 三个方案

### 方案 A：完全移除系统兜底（**推荐**）

- 删 `checkin::system` 整个模块 + `checkin_system_sync` IPC + UI 按钮与字段 + 相关测试；
- **不再注册任何系统级对象**；
- 签到只在**应用运行时**发生（每分钟 tick）+ **打开应用时补签**；
- 用户不开应用 → 该签的周期就漏了（下次打开会补，但只有「当天」之前的周期会补、
  更早的漏签不补 —— 现有去重逻辑按「最近一次应触发时刻」判定，跨多天只补最近一个周期）。

**代价**：失去「电脑开着、人没开应用也能签到」。

### 方案 B：降级为「默认关闭的显式开关」

- 代码基本不动，**只在 UI 加一个默认关闭的开关**；
- 开启后才注册计划任务，并在 UI 明示「将在你的系统里创建 N 个计划任务」；
- 侵入性由用户**主动承担**。

**代价**：机制复杂度全留（~600 行代码 + 2 个真机测试）；且用户可能误开。

### 方案 C：改成「单个任务启动应用」

- 只在用户环境注册 **1 个** 计划任务（不是 N 个），动作是**启动应用**（不是逐站点签到）；
- 应用起来后由它自己的每分钟 tick 逐站点调度；
- 侵入性从「N 个逐站点任务」降到「1 个启动项」（与「开机自启」同类，用户更熟悉）。

**代价**：仍注册了系统级对象（与头头指令的字面要求相悖）；且「用户不登录 → 应用起不来」
（与现在的 `Interactive only` 同性质）。

---

## 4. 推荐

**推荐方案 A**：

1. 直接命中头头指令（「不能使用 windows 计划任务」「侵入性影响用户环境」）；
2. **代码量净减少**（删代码而不是加开关），长期维护面更小；
3. 「补签」语义**完整保留**（只是触发者变了）——不是能力倒退，是触发方式换了；
4. 顺带闭环两个挂了很久的账本项（#21、#19）；
5. 方案 B 保留的是**头头明确不想要的**东西（系统计划任务），只是加了道闸；
6. 方案 C 仍注册系统对象，与指令字面相悖。

> **如果头头确实需要「不开应用也签到」**，建议走**应用自启动 + 常驻**（托盘常驻 / 用户自己设开机自启），
> 而不是让应用去改用户的任务计划程序 —— 那条路的侵入性更小、也更符合「不擅自改用户环境」。

---

## 5. 验收判据（方案 A）

| # | 判据 | 验证方法 |
|---|---|---|
| ① | **不再注册任何系统级对象** | `schtasks /query /fo LIST /v` 里 **无 `LLM Router Checkin - *`**；macOS 下无 `~/Library/LaunchAgents/com.llmrouter.*` |
| ② | 保存 cron / 启用开关**不再触发**任何注册 | UI 保存后 `schtasks` 查询仍为 0 |
| ③ | 调度与去重照旧 | `checkin_scheduler_e2e.rs` 的 cron 调度 / 同一周期只跑一次 / 错过补签三条仍全绿 |
| ④ | 打开应用时**补签**照旧 | 造一条「该跑但没跑」的行 → 启动应用 → 补上且只补一次 |
| ⑤ | UI 无残留 | 签到面板没有「同步系统兜底任务」按钮、没有「系统兜底：已注册」字样；站点摘要不再返回 `systemTask*` |
| ⑥ | 回归全绿 | `cargo test --all-targets` + 前端 `node --test` + `npm run build` |
| ⑦ | 文档同步 | 02 §7.2.1 §4 改写 + §13 版本行 + 03 T17 补注 + HANDOFF #21/#19 划销 |

---

## 6. 执行顺序（批准后）

1. **先改文档**：02 §7.2.1 §4 → §13 → 03 T17 → HANDOFF #21 / #19；
2. **再改码**：删 `checkin::system` → 改 `commands/checkin.rs` → 改 `lib.rs` IPC 注册 →
   删 `CronShape`（若无其它引用）→ 改前端 4 个文件 → 删 2 个真机测试；
3. **回归**（Rust + 前端 + build）；
4. **真机复核**：起应用 → 保存一次 cron → `schtasks` 复核仍为 0；
5. **留档** `docs/reviews/T29x-drop-system-scheduled-task.md`；
6. 提交推送。

> `--checkin-once` CLI **保留**（零侵入，且 e2e 与手动补签都用它）。
