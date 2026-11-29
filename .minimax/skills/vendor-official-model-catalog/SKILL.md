---
name: vendor-official-model-catalog
description: 当需要确认某 LLM 厂商（DeepSeek / Kimi / GLM / 百炼 / 硅基流动 / MiniMax）**当前在售的模型名、官方 Model Code、官方牌价**时使用；也用于改 `src-tauri/src/providers/presets/*.rs` 的 `default_models`、核对 `store/price.rs` 的预填牌价、或判断某个模型名是否已下线。包含各厂商**能直接抓取的官方入口**、**抓不到时改抓哪里**、以及本项目已定的判据口径（官方在售 / 官方主推 / 同档替换 / 牌价必须命中）。
---

# 厂商官方模型目录取证（本项目专属）

> 用途：把「某厂商现在能用哪些模型、叫什么、多少钱」从**猜**变成**有出处的事实**。
> 依据留档：`docs/reviews/2026-11-29-preset-default-models.md`（2026-11-29 逐家实抓）、`docs/reviews/2026-11-29-kimi-price-verify.md`（Kimi 牌价复核 + 缓存写入 TTL 档）、02 §6.1.1、02 §8.3。

## 1. 各厂商**能直接抓取**的官方入口（2026-11-29 实测可达）

| 厂商 | 入口 | 拿什么 |
|---|---|---|
| DeepSeek | `https://api-docs.deepseek.com/zh-cn/updates/` | **更新日志 = 模型改名 / 停用的唯一权威**（`deepseek-chat` 停用、`deepseek-flash` 改名都在这） |
| DeepSeek | `https://api-docs.deepseek.com/zh-cn/quick_start/pricing` | 价格页的**说明段落**（模型名怎么用）；**价格表抓不到** |
| Kimi | `https://platform.kimi.com/docs/models.md` | 模型列表：**「多模态模型」= 在售**、**「已下线模型」= 退役**两张表 |
| Kimi | `https://platform.kimi.com/docs/pricing/chat.md` | 定价页；**价格表抓不到**（空 `<table>`） |
| Kimi | `https://www.kimi.com/resources/kimi-k3-1-pro-pricing` | **官网定价说明页，内嵌静态价表**（五档：输入 / 输出 / 缓存命中 / 缓存写入 5min / 缓存写入 1h）——**Kimi 牌价的首选取证入口** |
| Kimi | `https://help.aliyun.com/zh/model-studio/kimi-k3-1-pro` | 百炼上架同模型的 **CNY 静态表**（华北2 = 13 / 68 / 1.3）→ **交叉验证用**（`/zh/` 是 CNY，`www.alibabacloud.com/help/en/...` 是 USD） |
| Kimi | `https://platform.kimi.com/docs/guide/context-caching.md` | **缓存写入 TTL 两档**的官方规则 + usage 字段名（`usage.prompt_tokens_details.cache_write_tokens`） |
| GLM | `https://docs.bigmodel.cn/cn/guide/start/model-overview.md` | 模型概览：最新模型 / 推荐模型 / 全部模型 |
| GLM | `https://docs.bigmodel.cn/cn/guide/start/pricing.md` | 定价页（**「最新模型」表就是当前 API 真正可用的**） |
| GLM | `https://docs.bigmodel.cn/llms.txt` | 全站索引（找页面用） |
| MiniMax | `https://platform.minimax.io/docs/faq/models.md` | Model List：Available / Retired 两张表 |
| 百炼 | `https://help.aliyun.com/zh/model-studio/models` | 「选择模型」页：主推哪几档 + 各自定位文案 |
| 硅基流动 | `https://siliconflow.cn/pricing` | **实时在售对话模型 + 价格**（SSR 文本，能抓） |
| 硅基流动 | `https://docs.siliconflow.cn/cn/release-notes/overview` | 上下线公告（**模型何时下线**看这里） |

## 2. 抓不到的东西 → 改抓哪里

- **抓厂商定价页的通用顺序（2026-11-29 定，按这个顺序试，别停在第一个）**：① **厂商自营站的「资源 / 定价说明」页**（Kimi：`www.kimi.com/resources/<model>-pricing`，**内嵌静态价表、厂商第一手**）→ ② **同名模型在第三方平台的静态文档页**（百炼：`help.aliyun.com/zh/model-studio/<model>` 是 **CNY**；`www.alibabacloud.com/help/en/model-studio/<model>` 是 **USD**，要按汇率换算再和本项目的「元」比）→ ③ **厂商官方新闻稿**（`www.kimi.com/news/<model>`，价格常写在一句话里）→ ④ **配套的计价规则文档**（如 `docs/guide/context-caching.md`，缓存写入 TTL 档的权威出处）。**四条都抓不到才写「无法核验」**——**抓不到 ≠ 不存在**。
- **价格表在 Mintlify 系站点（Kimi / GLM / DeepSeek / MiniMax）渲染为空** → 改抓**英文站静态表**：
  `https://www.alibabacloud.com/help/en/model-studio/<model>`（百炼国际文档，**价格表是静态的、能直接抓**；**China (Beijing) 区域也在里面，但单位是 USD**，要按汇率换算再和本项目的「元」比）。
- **模型广场 / 控制台是 JS 渲染**（百炼 `bailian.console.aliyun.com`、硅基流动 `cloud.siliconflow.cn/models`）→ 抓文档站 + `web_search` 摘要，别去啃 HTML。
- **`.md` 后缀技巧**：Mintlify 站（Kimi / GLM / MiniMax）把 URL 换成 `.../xxx.md` 就直接返回 markdown；`<site>/llms.txt` 给全站索引（**但 `platform.kimi.com/llms.txt` 是 404**——Kimi 是 Next.js，不吃这招）。

## 3. 判据口径（本项目已定，可复用）

1. **「当前在售」** = 官方模型列表里**没有**被标「已下线 / 已退役 / Retired」的。
2. **「官方主推」** = 出现在官方模型的**最新 / 推荐**区（或定价页的「最新模型」表）。
3. **换默认模型时的档位规则**：上一代值若有明确对位档位（普惠 / 均衡 / 同系列）→ 取**同档**的当前在售模型，**不擅自升旗舰**；无对位 → 取官方主推主力。
4. **牌价必须命中**：默认模型换了名，若价目表里查不到 → `cost_micros` 落 **NULL（未知）**，用户第一笔请求成本就是空的 → **换模型名与补牌价行必须同轮做**。
5. **pattern 不含 `*` 即精确匹配** → 预填牌价的 `model_pattern` **必须照抄官方 Model Code 的精确拼写**（例：GLM 官方是 `glm-5.3-flashx`，写成 `glm-5.3-flash-x` 就**永远命中不了**）。
6. **预填牌价改常量 ≠ 已有库生效** → 预填走迁移（只在**首次建库**跑一次）→ 新增 / 修正牌价行**必须配一个新迁移**补播（`INSERT OR IGNORE` 重播 + 清掉失效 pattern 行，**不覆盖用户改过的价**）。

## 4. 本机踩过的具体坑

- **GLM `glm-5.4` 的模型 API 尚未开放** —— 官方模型概览页顶部写「GLM-5.4 已向 GLM Coding Plan 全量用户开放。**模型 API 将在完成安全评估后开放**」→ **别把 Coding Plan 能用的模型当成 API 可用**；定价页「最新模型」表里没有它 = API 用不了。
- **MiniMax 两个站是同一批模型**（国际站 `api.minimax.io` / 国内站 `api.minimaxi.com`）→ 默认模型名相同；差别只在 `supports_groupid_query` 与币种（国际站 USD **不预填牌价**，02 §8.3）。
- **`alibabacloud.com` 英文站的 China(Beijing) 价格是 USD**，且**同一模型常有多档**（按输入长度分段）→ 本项目口径 = **取主列表价、分段计价取第一档、不取促销 / 限时折扣档**。
- **同一页上可能有同名不同价的兄弟模型**（百炼 `Qwen-Plus` 与 `Qwen-Plus-Character` 恰好都是 0.8 / 2）→ 判定某行牌价对不对，要**拿分档价表反算**（三个档位同时落上才算数），别只看一个数。
- **Kimi 定价页的表格是客户端渲染** —— `platform.kimi.com/docs/pricing/chat.md` 直取源码 **LEN≈1900、`<table>` 在但 `<td>` 数为 0**（源码里没有价格）→ 走 §2 的①~③，别在这条路上反复试。
- **Kimi K3 系列的「缓存写入」官方按 TTL 分两档单列计费** —— `5m` = 输入价、`1h` = **2× 输入价**，**默认 TTL 是 `5m`**；官网价表是**五列**（多出「缓存写入 5min / 1h」）→ **核价时别只对三档**，四/五档的厂商要把缓存写入一起记下来（本项目价目表只有三档 → 账本 #24）。
- **官方两页可能自相矛盾**（Kimi 官网价表给 `kimi-k3.1-pro-highspeed` 列了缓存写入，`context-caching.md` 的 FAQ 却只说 `kimi-k3.1-pro` / `kimi-k3` 支持）→ **记录冲突、不下结论**，别挑一边当定论。

## 5. 相关文件

- 预设：`src-tauri/src/providers/presets/*.rs`（`default_models` = `(上游模型名, 别名)`）
- 价目表：`src-tauri/src/store/price.rs`（`DEFAULT_PRICES` + `matches_pattern` 精确 / 通配匹配）
- 迁移：`src-tauri/src/store/migrations.rs`（补播迁移的 `up_fn` 入口在 `store/price.rs`）
- 口径：02 §6.1.1（默认模型与选取口径）、02 §8.3（牌价与匹配规则）
