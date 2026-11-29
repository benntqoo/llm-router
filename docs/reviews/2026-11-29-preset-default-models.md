# 预设默认模型对齐官方当前目录（账本 #22 / T27）

| 项 | 值 |
|---|---|
| 日期 | 2026-11-29 |
| 触发 | `HANDOFF.md` §8 账本 **#22**（头头 2026-11-29 直接指示「请推进账本 #22」） |
| 口径载体 | 02 §6.1.1（选取口径 + 默认模型表）、02 §8.3（牌价联动 / 补播机制）、02 §13 **v0.38** |
| 任务卡 | 03 §2 **T27**（维护卡） |
| 性质 | 改**产品口径**（预设默认值 = 用户开箱即用的建议值）→ 走 AGENT.md §6-1 补卡 + 头头批准后执行 |

> 本文件是**实测 / 查证证据**的权威载体；**口径**（该取什么、怎么取）在 02 §6.1.1，**任务与验收**在 03 T27，本文件不重复定义口径。

---

## 1. 为什么改：旧的 7 个建议值全部失效

2026-11-29 逐家核官方文档后确认，02 §6.1.1 里 7 个「未实测建议值」**没有一个还站在官方当前目录上**：

| 预设 | 旧值 | 旧值现状（官方原文佐证） |
|---|---|---|
| DeepSeek | `deepseek-chat` | 官方更新日志 2026-04-24 条：「旧有的 API 接口的两个模型名 `deepseek-chat` 与 `deepseek-reasoner` 将于三个月后（**2026-07-24**）停止使用」 |
| Kimi | `moonshot-v1-8k` | 官方模型列表页把它列在「**已下线模型**」表里 |
| GLM | `glm-4-flash` | 官方定价页「最新模型」表与模型概览「推荐模型」表里都已无它 |
| MiniMax 国际 | `abab6.5s-chat` | 官方 Model List 的「Available Models → LLM」只有两条，**不含它**；「Retired Models」表也未列（早已退场） |
| MiniMax 国内 | `abab6.5s-chat` | 同上（两站同一批模型） |
| 阿里百炼 | `qwen-plus` | 官方「选择模型」页的文本生成主推三档里**没有它** |
| 硅基流动 | `deepseek-ai/DeepSeek-V3` | 官方更新公告 2025-10-09：「`deepseek-ai/DeepSeek-V3` / `Pro/deepseek-ai/DeepSeek-V3` 下线」 |

**含义**：用户按 T8 的设计意图「选中预设后**仅剩填 key 一步**」，填完 key 得到的第一个模型名会直接撞上「已停用 / 已下线 / 不再主推」。这是**功能层面的坏默认值**，不是「不够新」。

---

## 2. 逐家查证记录（2026-11-29 实抓）

### 2.1 DeepSeek — `deepseek-flash`

- 出处：`api-docs.deepseek.com/zh-cn/updates/`（更新日志）+ `api-docs.deepseek.com/zh-cn/quick_start/pricing`（模型 & 价格）
- 2026-09-10 条（DeepSeek-V4.1-Flash 发布）：「DeepSeek V4.1 Flash 已同步上线 DeepSeek API…**将模型名称更改为 `deepseek-flash` 即可调用最新的 V4.1 Flash 模型**。旧版本模型 V4 Flash 与 V4 Flash Vision Exp 现已下线，出于兼容考虑，模型名 `deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` 将被暂时路由到 V4.1 Flash。」
- 2026-10-17 条：「DeepSeek V4.1 Flash 已升级至 **DeepSeek-V4.1-Flash-1017**，API 调用方式与价格保持不变，**仍使用 `deepseek-flash`** 即可访问最新模型。」
- 价格页注(1)：「**模型名请使用 `deepseek-flash`**。旧模型名 `deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` 仍可调用，但对应模型已下线，请求将由 DeepSeek-V4.1-Flash-1017 模型提供服务，并按 Flash 价格计费。」
- **判定**：`deepseek-flash` 是官方**唯一**在用的模型名 → 取它。

### 2.2 Kimi — `kimi-k3.1-pro`

- 出处：`platform.kimi.com/docs/models.md`（模型列表）
- 「**多模态模型**」（在售）表：`kimi-k3.1-pro`（旗舰：3 万亿级参数、原生视觉、1M 上下文）、`kimi-k3.1-pro-highspeed`、`kimi-k3`。
- 「**已下线模型**」表：`kimi-k2.7-code`、`kimi-k2.6`、`kimi-k2.5`、**`moonshot-v1-8k`**、`moonshot-v1-32k`、`moonshot-v1-128k`、`moonshot-v1-auto` … 以及全部 `kimi-k2-*`。
- **判定**：`moonshot-v1-8k` 已下线 → 取官方旗舰 `kimi-k3.1-pro`。
- 旁证：`platform.kimi.com/docs/pricing/chat.md` 正文写明「`kimi-k3.1-pro` 与 `kimi-k3` 支持批量推理」→ 与在售表一致。
- ⚠️ **未核项**：Kimi 定价页的**价格表格本次未渲染出来**（页面里是空 `<table>`）→ 价目表里 `kimi-k3.1-pro` 的 13 / 68 / 1.3 元仍是 **2026-11-26 的快照值**，本轮**未重新核价**。本轮只换**模型名**（该行 pattern 本就存在），不影响本卡结论。

### 2.3 GLM — `glm-5.3-flash`（注意：`glm-5.4` 不可用）

- 出处：`docs.bigmodel.cn/cn/guide/start/model-overview.md`（模型概览）+ `docs.bigmodel.cn/cn/guide/start/pricing.md`（API 定价）+ `docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash.md`
- 模型概览**顶部 TIP**：「GLM-5.4 已向 GLM Coding Plan 全量用户开放。**模型 API 将在完成安全评估后开放。**」
  → **`glm-5.4` 走模型 API 尚不可用**，不能当默认模型名（填了会 404 / model not found）。
- 模型概览「最新模型」卡片 = **GLM-5.4**（旗舰，模型 API 未开放）+ **GLM-5.3-Flash**（原生多模态）。
- 定价页「最新模型」表（**没有 GLM-5.4**）：GLM-5.3（输入 8 / 输出 28 / 缓存命中 2）｜GLM-5.3-Flash（0.8 / 2.8 / 0.23）｜GLM-5.3-FlashX（2 / 7 / 0.57）。
- GLM-5.3-Flash 页「如何使用 → **Model Code**」：`glm-5.3-flash` / `glm-5.3-flashx` / `glm-5.3-flashx-legal`。
- **判定**：旧值 `glm-4-flash` 属**免费 / 普惠档** → 同档取当前在售普惠档 **`glm-5.3-flash`**（不擅自升到 `glm-5.3` 旗舰档，价差 10 倍）。

### 2.4 MiniMax 国际 / 国内 — `MiniMax-M3.1-Flash`

- 出处：`platform.minimax.io/docs/faq/models.md`（Model List）
- 「**Available Models → LLM**」只有两条：`MiniMax-M3.1-Flash`（frontier multimodal coding model，1M 上下文，**tunable thinking depth**）、`MiniMax-M3`。
- 「**Retired Models**」：`MiniMax-M2.7` / `-highspeed`、`MiniMax-M2.5` / `-highspeed`、`MiniMax-M2.1` / `-highspeed`、`MiniMax-M2`、`M2-her` …（M2.5 / M2.7 已于 2026-11-18 退役）。
- **判定**：`abab6.5s-chat` 不在列表内 → 取最新且更便宜的 `MiniMax-M3.1-Flash`。国际站与国内站是同一批模型 → **两站同一个值**。
- 牌价：`minimax_cn` 有预填行（1 / 4 / 0.10 元每百万 tokens）；`minimax_intl` 按 **USD** 计价、**不预填**（02 §8.3 既有设计）→ 该渠道成本显示为「未知」是**预期行为**，不是本卡的缺陷。

### 2.5 阿里百炼 — `qwen3.7-plus`

- 出处：`help.aliyun.com/zh/model-studio/models`（选择模型）+ `bailian.console.aliyun.com` 模型广场（qwen3.7-plus 详情页）
- 「文本 → 文本生成」主推三档：
  - `qwen4-max` —— 「复杂推理与编程」
  - **`qwen3.7-plus`** —— 「性能、速度与成本均衡」
  - `qwen3.8-flash` —— 「快速且低成本」
- 另有三方模型：`deepseek-v4-pro-0813`、`deepseek-v4.1-flash`、`kimi/kimi-k3`、`kimi-k3`、`glm-5.3`、`ZHIPU/GLM-5.3`、`MiniMax-M3.1-Flash`、`mimo-v2.6-pro-ultraspeed`。
- `qwen-plus` **不在**推荐列表里。
- **判定**：上一代 `qwen-plus` 是**均衡档** → 同档取 `qwen3.7-plus`。
- **牌价（官方控制台模型广场，取主列表价不取限时 8 折）**：输入 **2 元** / 输出 **8 元** / 输入(缓存命中) **0.4 元**（每百万 tokens；输入 ≤256k 档；同页另有「限时 8 折」促销档 → 按 02 §8.3「取主列表价」口径**不取**折扣档）。

### 2.6 硅基流动 — `deepseek-ai/DeepSeek-V4.1-Flash`

- 出处：`siliconflow.cn/pricing`（实时价）+ `docs.siliconflow.cn/cn/release-notes/overview`（更新公告）
- 更新公告 2025-10-09 条：「`deepseek-ai/DeepSeek-V3`」「`Pro/deepseek-ai/DeepSeek-V3`」下线。
- 更新公告 2026-10-21 条：「已将 `deepseek-ai/DeepSeek-V4.1-Flash` 升级至 `DeepSeek-V4.1-Flash-1017` 版本。**升级后模型 ID 保持不变**」→ **`deepseek-ai/DeepSeek-V4.1-Flash` 仍在售**。
- 实时价格页「对话模型 → DeepSeek」在售依次为：`DeepSeek-V4.1-Flash`（¥2 / ¥8 / ¥0.04，另有 2:00–8:00 夜间档 ¥1 / ¥4 / ¥0.02）、`DeepSeek-V4-Flash`（¥3 / ¥9 / ¥0.30）、`DeepSeek-V4-Pro`（¥12 / ¥24 / ¥1.00）、`DeepSeek-V3.2`、`DeepSeek-V3.2 (Pro)`、`DeepSeek-V3.1-Terminus`。
- **判定**：取在售列表首个 `deepseek-ai/DeepSeek-V4.1-Flash`（预填牌价 2 / 8 / 0.04 与实时页一致）。

---

## 3. 新旧对照与「牌价能否查到」自检

| 预设 | 旧值 | **新值** | 价目表 pattern | 牌价（输入 / 输出 / 缓存命中，元每百万 tokens） | 命中？ |
|---|---|---|---|---|---|
| deepseek | `deepseek-chat` | **`deepseek-flash`** | `deepseek-flash` | 2 / 8 / 0.04 | ✅ |
| kimi | `moonshot-v1-8k` | **`kimi-k3.1-pro`** | `kimi-k3.1-pro` | 13 / 68 / 1.30 | ✅ |
| glm | `glm-4-flash` | **`glm-5.3-flash`** | `glm-5.3-flash` | 0.8 / 2.8 / 0.23 | ✅ |
| minimax_intl | `abab6.5s-chat` | **`MiniMax-M3.1-Flash`** | —（**USD，不预填**） | — | ➖ 设计如此 |
| minimax_cn | `abab6.5s-chat` | **`MiniMax-M3.1-Flash`** | `MiniMax-M3.1-Flash` | 1 / 4 / 0.10 | ✅ |
| dashscope | `qwen-plus` | **`qwen3.7-plus`** | `qwen3.7-plus` | 2 / 8 / 0.40 | ✅ **本轮新增** |
| siliconflow | `deepseek-ai/DeepSeek-V3` | **`deepseek-ai/DeepSeek-V4.1-Flash`** | `deepseek-ai/DeepSeek-V4.1-Flash` | 2 / 8 / 0.04 | ✅ |

> **为什么必须同步牌目表**：`cost_micros` 落库时算（02 §8.3）——**没命中价目 → NULL（未知），不是 0**。默认模型换名后若没有对应牌价行，用户第一笔请求的成本就是「未知」。百炼原本只有 `qwen-plus` 一行 → 换 `qwen3.7-plus` 后**必须补行**。

---

## 4. 顺带发现与本轮修法

### 4.1 `glm-5.3-flash-x` 这个 pattern **永远命中不了**（已修）

- 官方 Model Code（`docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash.md`）明写：`glm-5.3-flash` / `glm-5.3-flashx` / `glm-5.3-flashx-legal`。
- 价目表预填的是 **`glm-5.3-flash-x`**（多一个连字符）→ pattern 不含 `*` 即**精确匹配** → 官方真实模型名 `glm-5.3-flashx` **匹配不上** → 用 GLM-5.3-FlashX 的人，成本一直是「未知」。
- **修法**：常量改成 `glm-5.3-flashx`；迁移 v9 里清掉旧行。

### 4.2 改常量对**已有安装不生效** → 必须补迁移 v9

- 预填牌价走迁移 **v8**（`seed_default_prices`），而迁移**只在未应用的版本上跑一次** → v8 跑过的库**不会**因为常量改了而多出新行。
- 已有库（如本机真机 `store.db`，v8 已应用）要拿到 `dashscope/qwen3.7-plus`，**必须新增迁移 v9**。
- v9 语义：`INSERT OR IGNORE` **重播全表**（不覆盖用户改过的价）+ 清掉已失效的 `glm-5.3-flash-x` 行。

### 4.3 「`qwen-plus` 牌价疑似取错行」——**已排除，非缺陷**

查证过程中曾怀疑预填的 `dashscope/qwen-plus`（0.8 / 2 / 0.16 元）取错了相邻的 **`Qwen-Plus-Character`**（同页显示也是 0.8 / 2）。**已用官方分档价表排除**：

- 出处：`alibabacloud.com/help/en/model-studio/qwen-plus`（官方英文文档，**价格表是静态的**，能直接抓到；`platform.kimi.com` 那种 Mintlify 页的表格反而抓不到）
- 该页 **China (Beijing)** 区域的 `qwen-plus` **Input<=128k** 档（原币 USD）：Input **0.115** / Output **0.287** / Input(Implicit Cache) **0.023**
- 按 ~7.0–7.1 元/USD 反算：0.115 → **0.80~0.82 元**｜0.287 → **2.01~2.04 元**｜0.023 → **0.16~0.163 元**
- **三个数字同时落在预填值上，且共用同一个汇率** → 预填的 0.8 / 2 / 0.16 **就是 qwen-plus 的「输入 ≤128k」档**（符合 02 §8.3「分段计价取第一档」口径），**不是**取错行。

> 巧合的是 `Qwen-Plus-Character` 也是 0.8 / 2（比例恰好相同），这是当初起疑的原因；靠缓存档 0.16 对上 + 三数同汇率才排除。
> **结论：预填行无误，无需改动，也无需入账本。**

### 4.4 未核项（不构成缺陷，不入账本）

- **`kimi-k3.1-pro` 的牌价本轮未重新核**：`platform.kimi.com/docs/pricing/chat.md` 的价格表在抓取时渲染为空（`<table>` 无内容）→ 仍是 **2026-11-26 的快照值**（13 / 68 / 1.3 元）。本卡只换**模型名**（该 pattern 本就存在）→ 不影响结论。**换官方价目表复核时改抓英文站静态表**（见 §4.3 的 `alibabacloud.com/help/en/model-studio/...` 形式）。

---

## 5. 改动清单

| # | 文件 | 改动 |
|---|---|---|
| 1 | `docs/planning/02-technical-design.md` | §6.1 复核注收口；§6.1.1 默认模型表 + 选取口径 + 官方出处；§8.3 补「补播机制」+ `glm`/`dashscope` 来源行细化；§13 **v0.38** |
| 2 | `docs/planning/03-delivery-plan.md` | 新增「维护卡」节 + **T27** 卡片 |
| 3 | `src-tauri/src/providers/presets/*.rs`（7 个） | `default_models` 换新值 |
| 4 | `src-tauri/src/store/price.rs` | `DEFAULT_PRICES`：新增 `dashscope/qwen3.7-plus`；`glm-5.3-flash-x` → `glm-5.3-flashx`；新增 `reseed_default_prices_migration` |
| 5 | `src-tauri/src/store/migrations.rs` | 新增 **v9 `reseed_default_prices`** |
| 6 | `src-tauri/src/providers/presets/mod.rs` + `store/price.rs` | 新增单测（默认模型 = 官方在售名；默认模型在价目表里能查到牌价；v9 后老库补播 + 旧 pattern 被清） |
| 7 | `docs/reviews/2026-11-29-preset-default-models.md` | 本文件 |

---

## 6. 验收结果（2026-11-29）

| # | 判据 | 结果 |
|---|---|---|
| ① | 七个预设的 `default_models` 全部指向**官方当前在售**的模型名 | ✅ §2 逐家查证记录 |
| ② | 除 `minimax_intl` 外，每个默认模型都能在价目表里查到牌价 | ✅ §3 自检表 + 单测 |
| ③ | v9 迁移后**已有库**也能补上新行，`INSERT OR IGNORE` 不覆盖用户改过的价 | ✅ 单测（老库 → 跑 v9 → 新行在 / 改过的价没被动） |
| ④ | 旧失效 pattern 行（`glm-5.3-flash-x`）被清掉 | ✅ 单测 |
| ⑤ | `cargo test --all-targets` 全绿 | ✅ **543 passed / 0 failed / 4 ignored / 0 告警**（基线 539 + 本卡新增 4 条单测） |
| ⑥ | 定性不变 —— 仍是「未实测建议值」 | ✅ 02 §6.1.1 保留「未实测建议值」标题与说明；UI 文案未动 |
