# T17 修订 —— 去掉系统级兜底任务 —— 验收留档

> 任务卡：`docs/planning/03-delivery-plan.md` 维护卡节 **T17**（本卡 2026-12-14 修订段）
> 口径：`docs/planning/02-technical-design.md` **§7.2**（调度机制）+ **§7.2.1 §3**（错过补签）+ **§7.2.1 §4**（不使用系统级兜底任务）+ **§7.2.1 §5**（边界）+ **§13 v0.44**
> 方案裁决：`docs/reviews/proposal-drop-system-scheduled-task.md`（三方案 A/B/C，头头拍板 **A = 完全移除**）
> 账本：`HANDOFF.md` §8 **#21**（🔴→✅）、**#19**（🟡→✅）
> 历史留档（**不改写**）：`docs/reviews/T17-scheduler-and-system-fallback.md`

---

## 结论

**2026-12-14 落地完成：系统级兜底任务已从代码里彻底移除，用户操作系统环境零侵入。**

头头指令（原文）：

> 「现在应该要做调整 —— 应用没有启动时不能使用 windows 计划任务，这样侵入式调用很影响用户环境」

判定：注册 Windows 计划任务 / macOS launchd agent 属于**擅自修改用户操作系统环境**
（用户在「任务计划程序」里能看见、能删，也会与自己的任务混在一起）→ 侵入性不可接受。

**头头拍板方案 A（完全移除）**，并明确「**接受『不开应用 = 不签到』这个代价，不做替代**」。

**净效果：代码净减少 962 行**（`git diff --stat` 代码部分：11 个文件、+39 / −1001；
含文档的总量为 14 个文件、+75 / −1014），
本项目**不再有任何跨进程/跨平台的自启动路径**。

**副作用：零。** 本机两个历史计划任务已 `schtasks /delete /f` 注销（复核 = 0 个）；
真机验收只**原样回写**了站点已有的 cron（`0 9 * * *`），未改用户任何配置；
验收后进程与端口 8787 已释放。

---

## 1. 改动清单（逐文件）

### 1.1 后端

| 文件 | 改动 | 行数 |
|---|---|---|
| `src-tauri/src/checkin/system.rs` | **整模块删除**（Windows `schtasks` 注册/查询/列表/注销 + macOS launchd plist + 其它平台 stub） | −469 |
| `src-tauri/src/checkin/mod.rs` | 删 `pub mod system;`；改顶部文档注释（**`system_notify` 保留** —— 那是 Windows toast，与计划任务无关） | −8 |
| `src-tauri/src/checkin/cron.rs` | 删 `CronShape` 枚举 + `classify` + `parse_single_number` + `parse_step` + `parse_weekdays` + `normalize_days` + 3 个相关测试（`CronShape` **只为计划任务频率映射而存在**） | −232 |
| `src-tauri/src/commands/checkin.rs` | 删 `SiteSummary` 的 4 个 `systemTask*` 字段；删 `checkin_set_schedule_of` 里的「同步系统兜底任务」段；删 `checkin_system_sync` IPC 与 `SystemSyncSummary` 结构体；删 `summarize()` 里的 `system::query` | −90 |
| `src-tauri/src/lib.rs` | 删 `checkin_system_sync` 的 IPC 注册 | −1 |
| `src-tauri/examples/checkin_schedule_demo.rs` | 删 5 处 `system::` 引用（`query` / `list` / `register` / `action_for` / `unregister`）与 `register` 子命令 | −41 |
| `src-tauri/tests/checkin_scheduler_e2e.rs` | 删 `use llm_router_lib::checkin::system;` + 2 个真机计划任务用例（`windows_scheduled_task_is_registered_queried_and_removed` / `scheduled_task_frequency_maps_cron_shapes`）；**cron 调度 + 去重 + 补签那几条保留** | −77 |

### 1.2 前端

| 文件 | 改动 | 行数 |
|---|---|---|
| `src/checkin/CheckinPanel.tsx` | 删「同步系统兜底任务」按钮 + `syncSystem` 回调 + `systemSummary` state + 回执里的 `systemTaskError` / `systemTaskRegistered` 分支 + 表格里的「系统兜底：已注册/未注册」行；**新增**准确文案（见 §4.2） | −82 |
| `src/checkin/types.ts` | 删 `SiteSummary` 的 4 个 `systemTask*` 字段 + `SystemSyncSummary` 类型 | −20 |
| `src/checkin/schedule.ts` | 删 `describeSystemTask` | −13 |
| `src/checkin/schedule.test.ts` | 删「系统兜底说明」用例 | −7 |

### 1.3 保留的东西（**刻意不删**）

- **`llm-router.exe --checkin-once [--site <id>]`** —— 通用一次性执行入口，
  **不注册任何系统对象** → 零侵入。用户可手动跑补签；e2e 与 UI 的「立即执行一次」共用同一套判定。
- **「错过补签」判定逻辑一个字没动** —— 原本是「应用启动 / 每分钟 tick / 计划任务唤起」
  **三处走同一套判定**，去掉第三处**还剩两处**，补签语义**完整保留**，
  只是触发者从「系统定时唤起」变成「用户打开应用」。
- **T17 当年的真机实证留档保留原样**（`docs/reviews/T17-scheduler-and-system-fallback.md`）
  —— **历史事实不改写**（02 §7.2.1 §4 已加说明）。

---

## 2. 文档改动（**先改文档，后改码**）

| 文档 | 改动 |
|---|---|
| `02-technical-design.md` **§7.2** | 「系统兜底」那条删除 → 写明「**不使用系统级兜底**（不注册任何系统对象）」 |
| `02-technical-design.md` **§7.2.1 §3** | 「错过补签」的三处判定 → **两处（应用启动 + 每分钟 tick）**；补「**补签只覆盖最近一个应触发周期**」 |
| `02-technical-design.md` **§7.2.1 §4** | 整节改写为「**不使用系统级兜底任务（2026-12-14 头头指令）**」（理由 / 取舍 / 移除清单 / 保留 `--checkin-once` 的理由 / 历史说明） |
| `02-technical-design.md` **§7.2.1 §5** | 边界补一条「不再有任何跨进程/跨平台的自启动路径」 |
| `02-technical-design.md` **§13** | 追加 **v0.44** |
| `03-delivery-plan.md` **T17** | 追加 2026-12-14 落地段 |
| `HANDOFF.md` §8 | **#21**（🔴→✅）、**#19**（🟡→✅），各带提交号 |

---

## 3. 验收环境

| 项 | 值 |
|---|---|
| 真机 | `npm run tauri dev`（vite 8.3.8 + Tauri 2 debug），库 = `%APPDATA%\llm-router\store.db`（schema v10，**未因本轮改动迁移**） |
| 操作通道 | **CDP（Chrome DevTools Protocol）** —— 本机**鼠标被屏蔽**（`SetCursorPos` 无效），键盘 `Tab` 计数易错位 |
| CDP 开启方式 | 启动前设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 --force-renderer-accessibility` |
| 驱动方式 | 项目技能 `.minimax/skills/tauri-cdp-ui-acceptance/`（`cdp_ui.mjs` + **本轮新增 `cdp_checkin_panel.js`**），走真按钮 → 真 `invoke` → 真 IPC → 真 Rust |
| 系统查询 | `schtasks /query /fo LIST /v`（Windows 计划任务真查询） |

---

## 4. 真机证据

### 4.1 「保存一次 cron 不会注册任何计划任务」

**基线**（改码后、验收前）：

```text
schtasks /query /fo LIST /v | Select-String 'LLM Router'   →  匹配条数 = 0
```

**动作**：CDP 切到「签到与积分」tab → 在「站点调度」表第一行（ModelScope 魔搭）
把 cron **原样回写** `0 9 * * *` → 点真「保存」按钮 → 等 IPC 回执。

**回执**（`p.ok`）：

```text
「ModelScope（魔搭）」已按 每天 09:00 调度（应用开着才会跑；关掉应用期间错过的，下次打开会补最近一次）
```

`p.error` = **空**。

**复核**（保存后）：

```text
schtasks /query /fo LIST /v | Select-String 'LLM Router'   →  匹配条数 = 0
```

→ **保存路径不再注册任何系统对象。**

### 4.2 UI 里「系统兜底」零残留

CDP `open` phase 的读数：

```json
{
  "scheduleSectionFound": true,
  "rowCount": 2,
  "syncButtonExists": false,
  "bodyHasSystemFallbackText": false
}
```

→ 「同步系统兜底任务」按钮**不存在**；整页正文**没有任何「系统兜底」字样**。

截图（`docs/reviews/T17-drop-system-scheduled-task-ui.png`）：「调度（cron）」列只剩
输入框 + 「保存」+ 「每天 09:00」+ **「仅在应用运行时调度；关掉应用期间错过的，下次打开会补最近一次」**。

### 4.3 IPC 已从 Tauri 注册表移除

在真 WebView 里直接 `__TAURI_INTERNALS__.invoke("checkin_system_sync")`：

```json
{ "stillExists": false, "invokeError": "Command checkin_system_sync not found" }
```

### 4.4 调度主链路未受影响

应用启动日志（`npm run tauri dev` 实跑）：

```text
[checkin] ModelScope（魔搭）: 跳过（本周期已跑过（应触发时刻 1797210000））
[checkin] MiniMax Code（网页版）: 跳过（本周期已跑过（应触发时刻 1797207600））
```

→ 每分钟 tick 照常工作，去重判定（落库 `last_attempt >= due_at`）照常生效。

---

## 5. 回归

| 项 | 基线 | 本轮 | 说明 |
|---|---|---|---|
| `cargo test --all-targets` | 562 passed / 0 failed / 4 ignored | **557 passed / 0 failed / 4 ignored** | 正好减去删掉的 5 条（cron 3 + e2e 2） |
| Rust 编译告警 | 0 | **0** | `cargo check --all-targets` 零 error 零 warning |
| `node --test src/**/*.test.ts` | 90 / 90 | **89 / 89** | 减去删掉的「系统兜底说明」1 条 |
| `npm run build` | 42 modules / gzip 73.21 kB | **42 modules / gzip 72.78 kB** | TS 编译零错 |

---

## 6. 代价与影响（**已知并被接受**）

- ❌ **用户不开应用 → 该签的周期就漏了**。下次打开会补**最近一个**应触发周期，更早的不补
  （02 §7.2.1 §3 的判定本来就是 `due_at` = 最近一次应触发时刻）。
- ✅ **补签语义完整保留**、**去重语义完整保留**、**失败不在同周期重打上游**全部不变。
- ✅ 用户操作系统环境**零侵入**：不再新增任何计划任务 / launchd agent / 开机自启项。
- ⚠️ 本机历史遗留的两个 `LLM Router Checkin - *` 计划任务**已注销**（`schtasks /delete /f`）。
  若用户从旧版本升级，这两项**不会**自动出现 —— 这正是预期。
- ℹ️ 若以后需要「不开应用也签到」，建议路线是**应用自启动 + 常驻**，
  而不是让应用去改用户的任务计划程序（头头 2026-12-14 未采纳替代方案）。

---

## 7. 连带闭环的账本条目

| # | 原状态 | 现状态 | 说明 |
|---|---|---|---|
| **#21** | 🔴 | ✅ | 「计划任务在用户会话未就绪时被系统拒绝」——**根因随机制一起消失**（不再有计划任务 → 不会再被系统拒绝） |
| **#19** | 🟡 | ✅ | 「macOS launchd 分支未在真机验证」——**机制已移除 → 无从验**（**不是「验过了」**） |
| **#20** | 🟡 | ✅ | 「计划任务默认仅当用户登录时运行」——该条待办是「确认是否显式配置触发器 / 改用不依赖登录态的注册方式」，**头头拍板完全移除后整体作废**（没有计划任务可配触发器）→ **问题不复存在** |

---

## 8. 本轮新增的可复用资产

- `.minimax/skills/tauri-cdp-ui-acceptance/cdp_checkin_panel.js` —— **签到面板**的 CDP 页面脚本
  （phase：`open` / `save` / `shot` / `ipc-gone`），可复用于后续任何「签到调度」的真机验收。
- 一次性脚本（**不入库**，都在 `.git/` 下）：`t27_*.py` / `t_sched_check.py`。
