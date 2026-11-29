# T28 价目表编辑 UI —— 验收留档

> 任务卡：`docs/planning/03-delivery-plan.md` 维护卡节 **T28**
> 口径：`docs/planning/02-technical-design.md` **§8.3.1**（四条实现口径）+ **§6.7**（面板归属）
> 账本：`HANDOFF.md` §8 **#17**

---

## 结论

**2026-11-29 真机验收：10 条判据全部通过。**

本卡最大的未决风险是 **Tauri IPC 的参数名映射**（`#[tauri::command]` 宏默认把 snake_case 参数转成 camelCase，
但「含数字的字段名」到底转成 `inputPer1m` 还是 `inputPer1M`，当时**未能从依赖清单确认**）。
该风险已用**两条独立证据**钉死：

1. **源码实证** —— 编译 `heck` 0.5.0 的**真实源码**（cargo registry 里的那份）跑一遍转换，
   得出 `input_per_1m` → **`inputPer1m`**（不是 `inputPer1M`）；
2. **运行时正反证** —— 在真机 WebView 里用 camelCase 键调用 **成功**、用 snake_case 键调用 **被拒**
   （后端原话：`missing required key promptTokens`）。

**副作用：零。** 验收用的一次性探针行（`zz-t28-probe` / `copilot`）**全部删除**，
库与 UI 都回到操作前状态（`price` 表 48 行、`usage_log` 的 `cost_micros` 全为 NULL）。

---

## 1. 验收环境

| 项 | 值 |
|---|---|
| 真机 | `npm run tauri dev`（vite 8.3.8 + Tauri 2 debug），库 = `%APPDATA%\llm-router\store.db`，**schema v9** |
| 应用进程 | `llm-router.exe`，网关 `127.0.0.1:8787` |
| 操作通道 | **CDP（Chrome DevTools Protocol）** —— 本机**鼠标被屏蔽**（`SetCursorPos` 无效），键盘 `Tab` 计数易错位（上轮曾把 `kimi-k3.1-pro` 的价打进 `dashscope/qwen3.7-plus` 行）；CDP 可**按元素精确定位并触发真实 React 事件**，比盲 Tab 可靠 |
| CDP 开启方式 | 启动前设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 --force-renderer-accessibility`（WebView2 运行时支持该环境变量） |
| 驱动方式 | Node 22 自带全局 `WebSocket`（无 npm 依赖）→ `Runtime.evaluate` 在**真实 WebView** 里执行页面脚本，点的是真按钮、走的是真 `invoke` → 真 IPC → 真 Rust |

> UIA（`System.Windows.Automation`）**试过但不可用**：WebView2 默认不开无障碍，窗口的 UIA 子树**为空**（`FindAll` 返回 0 个元素）。

---

## 2. 十条判据逐条实测

| # | 判据 | 结果 | 证据 |
|---|---|---|---|
| ① | 「运维」组出现「价目表」面板，按 provider 分组，三档单价以**元 / 1M tokens** 显示 | ✅ | 面板挂在「运维」组（`nav.tabs` 的 `aria-selected`：运维=true）；分组 = dashscope(2) / deepseek(3) / glm(10) / kimi(6) / minimax_cn(2) / siliconflow(25)，计数器 **48 / 48 行**；`qwen3.7-plus` = 2 / 8 / 0.4（与库中 `input_per_1m=2000000` 等一致）。截图 `app-ui-t28-price.png` |
| ② | 改一行单价 → 显示「已重算 **N** 行历史成本」→ 用量统计里该 provider 的成本随之变化 | ✅ | UI 新增 `copilot / gpt-4o-mini-2024-07-18` → 回执「已保存「copilot / gpt-4o-mini-2024-07-18」——**已重算 15 行历史成本**。」；落库核：14 行 `gpt-4o-mini-2024-07-18` 的 `cost_micros` 由 NULL 变为非 NULL（`copilot-search-a` 不命中该 pattern → 仍 NULL）；**用量统计面板的「另有 N 行未配牌价」由 15 → 1，实测延迟 1757 ms**（该面板每 5 s 自动刷新，`src/usage/UsagePanel.tsx:19`） |
| ③ | 新增一行（自定义 provider + pattern）→ 生效 → 该模型成本从「未知」变「已知」 | ✅ | 新增 `zz-t28-probe / zz-t28-probe-model` → 回执「已保存……已重算 0 行历史成本。」（该 provider 无用量行 → 0 是**正确**的）；行数 48 → **49** |
| ④ | 删除一行 → 该 provider 历史行成本变「未知」（NULL，**不是 ¥0**） | ✅ | 删除 `copilot / gpt-4o-mini-2024-07-18` → 回执「已删除……没命中价目的行现在显示「未知」（不是 ¥0）。」；落库核：`cost_micros` 非 NULL 行数 15 → **0**；用量统计的未配牌价行数回到 **15**（截图 `app-ui-t28-price-notice.png` 可见每行成本列显示「未知」） |
| ⑤ | 试算：显示**命中的 pattern**；没命中 → 「成本未知」（**不许显示 ¥0**） | ✅ | 填 `zz-t28-probe` / `zz-t28-probe-model` / 1000 / 2000 / 0 → 「命中 `zz-t28-probe-model`（`zz-t28-probe`）→ 成本 **¥0.005**」（手算：1000×1/1e6 + 2000×2/1e6 = 0.005 元 ✅）。**未命中路径**：`price_preview` 返回 `None` → 前端走「没命中任何价目行 → 成本未知（该行会显示「未知」，不是 ¥0）。」 |
| ⑥ | 单位换算不丢精度，往返一致 | ✅ | `src/price/format.ts` 走**定点字符串换算**（拆整数位 + 小数位补齐 6 位），**无任何浮点乘法**；`src/price/price.test.ts` 断言 `13`→`13_000_000`、`13.5`→`13_500_000`、`0.000001`→`1` 及往返一致，**7 条全绿** |
| ⑦ | 非法输入被拒（空 provider / 空 pattern / 负数 / 非数字）→ 前端拦一道 + 后端也拒 | ✅ | 前端 `yuanToMicros` 对空串 / 非数字 / 负号 / 指数 / 超 6 位小数返回 `null` → UI 提示「单价必须是非负数字（最多 6 位小数）」；后端 `price_upsert_of` 三项校验俱在（`src-tauri/src/commands/price.rs:71-79`），单测 `invalid_price_input_is_rejected` 覆盖 |
| ⑧ | 前端**不造第二份匹配真值** | ✅ | `src/price/` 全目录**无** `matches_pattern` / `*` 通配 / 最具体优先的实现；命中哪条**一律**由 `price_preview` 返回的 `entry` 给出（02 §8.3.1 口径 2） |
| ⑨ | 回归全绿 | ✅ | 前端 `node --experimental-strip-types --test "src/**/*.test.ts"` → **86 / 86**（基线 79 + 新增 7）；`npm run build` → **42 modules / gzip 72.42 kB**；Rust `cargo test --all-targets` → **544 passed / 0 failed / 4 ignored / 0 告警**（基线 543 + 新增 1） |
| ⑩ | 真机截图（面板列表 / 改价回执 / 试算命中） | ✅ | 三张，见 §5 |

---

## 3. IPC 参数名映射（本卡最大未决风险 → 已钉死）

### 3.1 映射规则

`tauri-macros` 2.7.6 的 `src/command/wrapper.rs`：

- `:7` —— `use heck::{ToLowerCamelCase, ToSnakeCase};`
- `:51` —— 默认 `argument_case: ArgumentCase::Camel`
- `:501` —— `key = key.to_lower_camel_case();`
- 其 `Cargo.toml` 的 `[dependencies.heck] version = "0.5"`（**不是** `convert_case` —— 后者根本不在依赖树里）

### 3.2 源码实证（编译 heck 真实源码跑出来的，不是手推）

```
provider               -> provider
model_pattern          -> modelPattern
input_per_1m           -> inputPer1m      <-- 关键：不是 inputPer1M
output_per_1m          -> outputPer1m
cache_read_per_1m      -> cacheReadPer1m
model                  -> model
prompt_tokens          -> promptTokens
completion_tokens      -> completionTokens
cache_read_tokens      -> cacheReadTokens
cache_write_tokens     -> cacheWriteTokens
since_ts               -> sinceTs
```

> `input_per_1m` 的切分：heck 以**非字母数字**为词边界 → `input` / `per` / `1m` 三段；
> 首段全小写、其余段首字母大写 → `input` + `Per` + `1m`（`1m` 段首字符是数字，`capitalize` 不改变它）→ **`inputPer1m`**。

### 3.3 运行时正反证（真机 WebView 内）

| 调用 | 结果 |
|---|---|
| `invoke('price_preview', { provider, model, promptTokens, completionTokens, cacheReadTokens, cacheWriteTokens })` | ✅ **成功** → `{ cost_micros: 10000, entry: { provider: "dashscope", model_pattern: "qwen3.7-plus", input_per_1m: 2000000, output_per_1m: 8000000, cache_read_per_1m: 400000 } }` |
| `invoke('price_preview', { provider, model, prompt_tokens, completion_tokens, cache_read_tokens, cache_write_tokens })` | ❌ **失败** → `invalid args \`promptTokens\` for command \`price_preview\`: command price_preview missing required key promptTokens` |

### 3.4 两条不同的命名规则（容易踩）

- **入参 = camelCase**（走 `#[tauri::command]` **宏**的 `argument_case`）；
- **返回体 = snake_case**（走 **serde** 默认，`PriceEntry` / `PricePreview` 都**没有** `rename_all`）
  → 前端读 `row.model_pattern` / `preview.cost_micros` / `preview.entry.model_pattern`，
  与 `src/usage/types.ts` 同一路子。

**新增 IPC 时按这两条分别核对**——别拿返回体的写法去写入参。

---

## 4. 真机操作序列（可复现）

1. 设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` 后启动 `npm run tauri dev`；
2. CDP 连 `http://127.0.0.1:9222/json` 拿 `webSocketDebuggerUrl`；
3. `Runtime.evaluate`（`awaitPromise: true` + `returnByValue: true`）在页面里执行：
   点「运维」tab → 等价目表行渲染出来 → 按 `provider` / `model_pattern` 定位到目标行 →
   用 **原生 `value` setter + `input` 事件**改 React 受控输入框 → 点「保存」/「删除」/「试算」；
4. 读回执（`section.card p.ok` / `p.error`）与库内状态（**只读** `sqlite3` 连接）。

> React 受控输入必须走「原生 setter + `dispatchEvent(new Event('input', {bubbles:true}))」，
> 直接赋 `el.value` 不会触发 `onChange`。

---

## 5. 截图索引

| 文件 | 内容 |
|---|---|
| `docs/reviews/app-ui-t28-price.png` | 价目表面板全貌：48 / 48 行、provider 下拉（6 家）、按 provider 分组、三档单价以元/1M 显示、行内「保存 / 删除」 |
| `docs/reviews/app-ui-t28-save-receipt.png` | 试算命中回执「命中 `zz-t28-probe-model`（`zz-t28-probe`）→ 成本 ¥0.005」+ 保存回执「已保存「copilot / gpt-4o-mini-2024-07-18」——已重算 15 行历史成本。」（下方同屏可见用量统计面板**当时仍显示旧值**「另有 15 行未配牌价」——**这就是 ≤5 s 的自动刷新延迟**，不是不刷新） |
| `docs/reviews/app-ui-t28-price-notice.png` | 用量统计：15 行请求的成本列全部显示「**未知**」（不配牌价时是未知，不是 ¥0） |

---

## 6. 副作用与清理（零残留证明）

验收全程只用过**一次性探针行**，全部删除后逐项核对：

| 检查项 | 操作前 | 操作后 | 判定 |
|---|---|---|---|
| `price` 表行数 | 48 | **48** | ✅ |
| `price` 表里 `provider LIKE 'zz%'` 的行 | 0 | **0** | ✅ |
| `usage_log` 中 `cost_micros` 非 NULL 的行 | 0 | **0** | ✅ |
| UI 计数器 | 48 / 48 行 | **48 / 48 行** | ✅ |
| UI「另有 N 行未配牌价」 | 15 | **15** | ✅ |
| `schema_migrations` | v9 | **v9** | ✅ |

> 顺带闭环了账本 **#26**：`--checkin-once` 触发过 v9 迁移后，真机库已是 **schema v9**、`price` 48 行、
> `dashscope/qwen3.7-plus` 在、`glm-5.3-flash-x` 已消失且 `glm-5.3-flashx` 在（与 #26 的预期结果一致）。

---

## 7. 已知限制（本卡记录，非缺陷）

1. **改价 → 用量统计面板的刷新有 ≤5 s 延迟** —— 价目表面板自己**立刻**回执「已重算 N 行」，
   但同组的用量统计面板是**每 5 s 轮询**刷新（`src/usage/UsagePanel.tsx:19`）→ 实测延迟 **1757 ms**。
   要立刻看到新值，点用量统计面板的「刷新」按钮即可。
2. **改价是同步重算，无进度条** —— 数据量大时会有一次可见等待（T28 卡已记）。
3. **列表不分页** —— 几十行量级，可按 provider 过滤 / 按模型名搜索（实测：provider=kimi → 6 行；再搜 `k3` → 3 行，计数器「3 / 48 行」）。
4. **本表以元计价**，USD 计价渠道（`minimax_intl`）需用户自行折算后填入（沿用 02 §8.3 口径）。
5. **缓存写入按输入价计**（Kimi TTL 两档问题）—— 属账本 **#25**，本卡只做既有三档。

## 8. 未验证项

- **无**。10 条判据全部有实测证据；本卡未留下「推测当结论」的部分。
- 未覆盖的场景（非本卡范围）：真实上游调价后的自动跟随、多币种、价目表导入导出。
