# T29 缓存写入分档计价 —— 验收留档

> 任务卡：`docs/planning/03-delivery-plan.md` 维护卡节 **T29**
> 口径：`docs/planning/02-technical-design.md` **§8.3**（换算公式）+ **§8.3.2**（缓存写入分档计价）+ **§8.3.1**（IPC 调用约定）
> 方案裁决：`docs/reviews/proposal-kimi-cache-write-pricing.md` §8 Q2（头头预先裁决「通用两档写价」）
> 账本：`HANDOFF.md` §8 **#25**

---

## 结论

**2026-11-29 真机验收：9 条判据全部通过。**

本卡解决的是账本 #25 的核心问题：**Kimi 客户端显式传 `prompt_cache_options.ttl="1h"` 时，
缓存写入成本被低估约一半**（旧口径所有写入都按输入价计，官方 1h 档是输入价的 2 倍）。

修完后口径从「缓存写入按输入价一档」升级为「**按 TTL 分两档精确计价**」。

**副作用：零。** 验收用的一次性探针行（`zz-t29-probe` / `zz-t29-probe-model`）**全部删除**；
真机库回到「`price` 48 行、`usage_log` 15 行、`cost_micros` 全为 NULL（迁移前后一致）」，
只多了迁移 v10 带来的**两列价目**（Kimi 三行预填，其余留 `NULL`）。

**真机发现并修掉一个 UI 问题**：价目表从 5 列变 7 列后**横向溢出**，`缓存写入 1h` 档与
「操作」列被挤出视口（截图见 §5 修订前）→ 已修（表头换行 + 收窄输入框 + 横向滚动兜底）。

---

## 1. 验收环境

| 项 | 值 |
|---|---|
| 真机 | `npm run tauri dev`（vite 8.3.8 + Tauri 2 debug），库 = `%APPDATA%\llm-router\store.db`，**schema v9 → v10** |
| 迁移触发 | `cargo build --bin llm-router` → `.\target\debug\llm-router.exe --checkin-once`（**不起 UI、不起网关**，只开库跑迁移） |
| 操作通道 | **CDP（Chrome DevTools Protocol）** —— 本机**鼠标被屏蔽**（`SetCursorPos` 无效），键盘 `Tab` 计数易错位；CDP 可按元素精确定位并触发真实 React 事件 |
| CDP 开启方式 | 启动前设 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` |
| 驱动方式 | 项目技能 `.minimax/skills/tauri-cdp-ui-acceptance/`（`cdp_ui.mjs` + `cdp_price_panel.js`），走真按钮 → 真 `invoke` → 真 IPC → 真 Rust |
| 采集链路证据 | **mock 上游真网关 e2e**（`src-tauri/tests/usage_e2e.rs`）—— 真实上游（Kimi 官方）需要真凭证与真流量，本轮**不做**（见 §6 限制 5） |

---

## 2. 九条判据逐条实测

| # | 判据 | 结果 | 证据 |
|---|---|---|---|
| ① | 一条模拟 Kimi 响应（`prompt_tokens` 含写入 + `prompt_tokens_details.cache_write_tokens` + `Msh-Usage-Cache-Write-Tokens-5m/1h`）→ 落库**两档写入 token 正确**、`cost_micros` 与**独立复算**逐笔一致 | ✅ | e2e `acceptance_cache_write_split_and_cost_match_independent_recompute`（`src-tauri/tests/usage_e2e.rs`）。落库：`prompt=1_000_000` / `completion=100_000` / `cache_read=200_000` / `cache_write=300_000` / **5m=100_000** / **1h=200_000** / `cache_write_in_prompt=1`；两档之和恒等于写入总数。**独立复算**（手算、不调后端公式函数）：可计费输入 = 1_000_000 − 200_000 − 300_000 = 500_000 → `500_000×10 + 100_000×20 + 200_000×0.5 + 100_000×3 + 200_000×6` = 8.6 元 = **8_600_000 micros**，与落库 `cost_micros` 逐笔一致 |
| ② | **不双计** —— 同一 token 集合在「改公式前 / 改公式后」成本**不翻倍** | ✅ | e2e 内置反证：漏掉「写入扣减」时成本会是 **13_600_000**（可计费输入误算成 1_000_000），实际落库 **8_600_000** → `assert_ne!` 钉死。Rust 单测另有 5 条公式用例（含「不双计」「未配置回落」「显式 0 免费」） |
| ③ | **5m 默认档金额不变** —— 老行归 5m → 迁移前后 `cost_micros` **逐行相等** | ✅ | Rust 单测 `migrate_cache_write_tokens_to_5m` 断言迁移前后逐行相等（老行写入价 = 输入价 = 旧口径）；真机库复核：迁移前 `cost_sum = NULL`（15 行）、迁移后 `cost_sum = NULL`（15 行）、`usage_rows` 15 → 15 → **历史行未重算、账目连续** |
| ④ | **1h 档与官方口径一致** —— 写入按 2× 输入价 | ✅ | 预填（`DEFAULT_CACHE_WRITE_PRICES`，官方两页互证）：`kimi-k3.1-pro` 5m=13 / 1h=**26**（= 2×13）；`kimi-k3.1-pro-highspeed` 26 / **52**；`kimi-k3` 20 / **40**。e2e `…falls_back_to_inbound_ttl_then_default_5m`：全部写入归 1h 档 @ 6 元/1M → **8_900_000** micros（独立复算一致） |
| ⑤ | 老库跑迁移 v10 → 新列有值 / 老行成本不变 / `price` 补播新行且**不覆盖用户改过的价** | ✅ | 真机库 v9 → **v10**（`schema_migrations` = 1..10 连续）；`price` 增 `cache_write_5m_per_1m` / `cache_write_1h_per_1m`，`usage_log` 增 `cache_write_5m_tokens` / `cache_write_1h_tokens` / `cache_write_in_prompt`；Kimi 三行写价补播到位，**其余 45 行两列仍为 `NULL`**（= 未配置 → 按输入价计）。「不覆盖用户改过的价」由 `backfill_cache_write_prices` 的 `COALESCE` 保证 + Rust 单测覆盖（含用户显式填 `0` = 免费档不被覆盖） |
| ⑥ | **前端可改这两档价** —— 能填、能存、存后回执「已重算 N 行历史成本」 | ✅ | 真机 CDP：新增 `zz-t29-probe / zz-t29-probe-model`（输入 10 / 输出 20 / 缓存命中 0 / **写入 5m=3** / **写入 1h=4**）→ 回执「已保存「zz-t29-probe / zz-t29-probe-model」——已重算 **0** 行历史成本。」（该 provider 无用量行 → 0 是**正确**的）；改写档价为 **7.5 / 9** → 回执再次出现 → 回填值 `7.5` / `9` 正确。**IPC 键名**按 02 §8.3.1：`cache_write_5m_per_1m` → `cacheWrite5mPer1m`、`cache_write_1h_per_1m` → `cacheWrite1hPer1m`（与 T28 已钉死的 `input_per_1m` → `inputPer1m` 同一规则） |
| ⑦ | **试算能反映两档** —— `price_preview` 返回的 `entry` 含两档写价，且能按 TTL 档算出不同成本 | ✅ | 真机 CDP 试算（写入 1_000_000 token、写入价 5m=7.5 / 1h=9）：TTL **5m** → 「命中 `zz-t29-probe-model`（`zz-t29-probe`）→ 成本 **¥7.5**」；TTL **1h** → 「→ 成本 **¥9**」。**可计费输入归零**（写入已含在输入 token 里，会从可计费输入扣掉 → 不双计）。Rust 单测 `preview_reflects_the_cache_write_tier` 另断言返回的 `entry` 两档写价都在 |
| ⑧ | **回归** —— `cargo test --all-targets` 全绿 + 前端 `node --test` 全绿 + `npm run build` 通过 | ✅ | Rust → **562 passed / 0 failed / 4 ignored / 0 告警**（基线 544 → +18：公式 5 + 迁移 2 + 采集 5 + 入站 ttl 2 + 预览 1 + e2e 3）；前端 → **90 / 90**（基线 86 + 新增 4 条写档价解析/显示用例）；`npm run build` → **42 modules / gzip 73.21 kB** |
| ⑨ | **真机** —— 迁移后价目表面板截图 + 改写档价后的回执截图 | ✅ | 三张，见 §5 |

---

## 3. 口径落点（本次改动写进了哪几个文件）

### 3.1 后端

| 文件 | 改动 |
|---|---|
| `src-tauri/src/store/schema.rs` | `PRICE_DDL` 加两列；`USAGE_LOG_DDL` 加三列；新增幂等 `ensure_price_cache_write_columns` / `ensure_usage_log_cache_write_columns` + DROP 常量 |
| `src-tauri/src/store/migrations.rs` | **迁移 v10 `cache_write_pricing`**（up_fn `price::cache_write_pricing_migration`；down 丢两处新列） |
| `src-tauri/src/store/price.rs` | `PriceEntry` 加两字段；`BillableTokens` 加三字段；`compute_cost_micros` 改公式；`DEFAULT_CACHE_WRITE_PRICES`（Kimi 三行）；`backfill_cache_write_prices`；`migrate_cache_write_tokens_to_5m`；`recompute_provider_costs` 读新列 |
| `src-tauri/src/store/usage.rs` | `UsageRecord` 加三字段；`insert_usage` 写新列 + 用新公式算成本 |
| `src-tauri/src/gateway/usage.rs` | `UsageTokens` 加三字段；解析 OpenAI/Kimi `prompt_tokens_details.cache_write_tokens`（**并置 `cache_write_in_prompt`**）；新增 `CacheWriteSplit`（`from_headers` + `split`）与 `apply_cache_write_split`；`UsageContext` 加 `cache_write_ttl`；`UsageTap` 持 split 并在 `build_record` 里拆档 |
| `src-tauri/src/gateway/fallback.rs` | 从 `response.headers` 取 split → 传给 `record_non_stream_success` 与 `UsageTap::new`；`usage_context` 填 `cache_write_ttl`；失败记录补三字段 |
| `src-tauri/src/gateway/inbound/openai.rs` | `cache_write_ttl(body)` —— 只认 `5m` / `1h`（大小写不敏感），其它值当作没声明 |
| `src-tauri/src/commands/price.rs` | `price_upsert` 加 `cache_write_5m_per_1m` / `cache_write_1h_per_1m`（`Option<i64>`，负值拒）；`price_preview` 加 `cache_write_tokens` + `cache_write_ttl`（按 OpenAI/Kimi 语义预览） |

### 3.2 前端

| 文件 | 改动 |
|---|---|
| `src/price/types.ts` | `PriceEntry` 加 `cache_write_5m_per_1m` / `cache_write_1h_per_1m`（`number \| null`） |
| `src/price/format.ts` | 新增 `parseWritePrice`（空 → `unset` / 有值 → `value` / 非法 → `invalid`）与 `formatWritePrice`（`null` → 「按输入价（¥x）」）；`yuanToMicros` 仍是**定点换算**（无浮点） |
| `src/price/PricePanel.tsx` | 表格 5 列 → **7 列**；新增一行表单加两个输入框；试算区加「缓存写入 token」+ TTL 档选择；`price_upsert` / `price_preview` 的 `invoke` 补两个键 |
| `src/App.css` | `.price-table th` 换行、`.price-table input` 收窄（64px）、`.table-scroll` 横向滚动兜底（见 §4） |
| `src/price/price.test.ts` | 新增 4 条：`parseWritePrice`（空/有值/非法）、`formatWritePrice` |

---

## 4. 真机发现并修掉的 UI 问题（7 列横向溢出）

**现象**：价目表从 5 列变 7 列后，窄窗口下**横向溢出** —— `缓存写入 1h` 档与「操作」列（保存 / 删除按钮）被挤出视口。

**根因**：`.price-table` 有 `white-space: nowrap`；表头「缓存写入 5m（元 / 1M）」本身就很长；
且 `.field input { min-width: 180px }` 让每个价格输入框至少 180px。

**修法**（三条叠加）：

1. 表头改成**两行**（`缓存写入 5m` + 小字 `元 / 1M`）+ `.price-table th { white-space: normal }`；
2. `.price-table input { min-width: 64px; width: 100%; padding: 5px 6px; font-size: 12px }`；
3. 表格外包 `.table-scroll { overflow-x: auto }` —— **兜底**：再窄的窗口也能横向滚到全部列。

同时 `model_pattern` 列允许在连字符处换行（`overflow-wrap: break-word`），不再逐字符断开。

**效果**：真机 1001px 宽的 WebView 视口下，**7 列全部可见、无横向滚动条**（截图 §5-1）。

---

## 5. 真机截图

| 截图 | 内容 |
|---|---|
| `screenshots/app-ui-t29-write-columns.png` | **价目表 7 列**（Kimi 组）。`kimi-k3.1-pro` 两档写价 = **13 / 26**（回填自库）；`kimi-k2.5`（未配置）两档**留空**，placeholder 显示「按输入价（¥4）」——**空值语义与前三列不同**，UI 已显式区分 |
| `screenshots/app-ui-t29-write-default.png` | **未配置写价的行**（deepseek 组）：两档留空 + placeholder「按输入价（¥2）/（¥9）」 |
| `screenshots/app-ui-t29-write-preview.png` | **试算区**：TTL 档选择（5m / 1h）+「缓存写入 token」输入 + 回执「命中 `zz-t29-probe-model`（`zz-t29-probe`）→ 成本 **¥9**」（1h 档） |

---

## 6. 已知限制（随卡记录）

1. **迁移 v10 是不可回退的业务变更** —— 老行一旦按新公式重算，数字回不去。故口径要求**老行归 5m 档使历史成本不变**（本卡已满足，见判据 ③）。
2. **5m / 1h 之外**的 TTL（厂商若将来加档）→ 本卡**表达不了**（仍是三档形状的同族限制）。
3. **只有 Kimi 有实测过的写价** → 其余厂商两列留 `NULL`（= 按输入价计，与旧口径一致）；预填**不**覆盖 Anthropic 等。
4. 上游若**不发**写价响应头且客户端**不传** `prompt_cache_options.ttl` → 一律按 **5m** 档（官方默认 TTL）。
5. ~~采集链路的真机证据来自 mock 上游 e2e，不是真实 Kimi 上游 —— 本轮**未**用真凭证发真实流量（成本 / 配额 / 账号风险）。响应头字段名 `Msh-Usage-Cache-Write-Tokens-5m/1h` 来自官方文档，**未在真实上游上抓包验证**。~~ → **2026-11-30 已由账本 #27 解除**：真实 Kimi 官方国内站（`api.moonshot.cn` + `kimi-k3.1-pro`）跑通真网关验证 —— 响应头字段名（**全小写**）、`usage.prompt_tokens_details.cache_write_tokens` 字段名、`ttl="1h"` 真产生 1h 档写入并按 26 元/百万计价，**五条真实请求的成本与独立手算逐笔一致**。留档 `docs/reviews/T27-kimi-real-upstream.md`。
6. **价目表写价预填是 2026-11-29 的快照** —— 厂商调价不会自动跟随（与 T13 起一致的性质）；用户改一行只改本地。

---

## 7. 复现命令

```powershell
# 回归
cd D:/Code/llm-router/src-tauri
cargo test --all-targets --message-format short      # 562 passed / 0 failed / 4 ignored
cd D:/Code/llm-router
node --test --experimental-strip-types "src/**/*.test.ts"   # 90 / 90
npm run build                                          # 42 modules / gzip 73.21 kB

# 迁移 v10（真机库，不起 UI 不起网关）
cd D:/Code/llm-router/src-tauri
cargo build --bin llm-router
.\target\debug\llm-router.exe --checkin-once

# 真机 UI 验收（CDP）
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9222'
cd D:/Code/llm-router; npm run tauri dev              # 后台
node .minimax/skills/tauri-cdp-ui-acceptance/cdp_ui.mjs `
     .minimax/skills/tauri-cdp-ui-acceptance/cdp_price_panel.js write-columns
```

**CDP phase**：`open` / `create` / `preview` / `delete` / `filter` / `show`（T28 原有）
\+ `write-columns` / `write-create` / `write-edit` / `write-preview` / `write-delete` /
`shot[:kimi|:deepseek|:preview]`（T29 新增）。
