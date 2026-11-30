# T27 真实 Kimi 上游验证 —— 验收留档（账本 #27）

> 任务：账本 `HANDOFF.md` §8 **#27**（T29 遗留：采集链路的真实 Kimi 上游未验）
> 口径：`docs/planning/02-technical-design.md` **§8.3.2**（缓存写入分档计价）
> 前置留档：`docs/reviews/T29-cache-write-tiered-pricing.md`（T29 本体）

---

## 结论

**2026-11-30 真实 Kimi 官方上游（国内站 `api.moonshot.cn`）实测通过。**

#27 原本挂着三个疑点，**全部实证成立**：

| # | 疑点 | 结论 |
|---|---|---|
| ① | 上游到底回不回 `Msh-Usage-Cache-Write-Tokens-5m/1h` 这两个写价响应头？ | ✅ **真的回**，且**头名全小写**：`msh-usage-cache-write-tokens-5m: 768` / `msh-usage-cache-write-tokens-1h: 0` |
| ② | `usage.prompt_tokens_details.cache_write_tokens` 字段名是否如官方文档所写？ | ✅ **一字不差**，且值与响应头**逐笔一致**（都是 768） |
| ③ | 客户端显式传 `prompt_cache_options.ttl="1h"` 的端到端能否真产生 1h 档写入并按 2× 输入价计价？ | ✅ **能**，且**确实按 26 元/百万 tokens 计价**（落库 `cache_write_1h_tokens=768`，成本 38914 micros，手算逐笔一致） |

**T29 的三条核心口径全部被真实上游证实**：写入扣减防双计、TTL 档来源优先级（响应头优先）、历史行归 5m 档。

**副作用已清理**：一次性 client key 已删；临时 Kimi 渠道已置 `enabled=0`（配置与凭证保留，随时可启用）；
**明文 key 全程不进聊天记录、不进 git、不落日志**（剪贴板 → 本地交接文件 → 保险库 → 交接文件立即删除）。

---

## 1. 验收环境

| 项 | 值 |
|---|---|
| 上游 | **Kimi 官方国内站** `https://api.moonshot.cn`（`/v1/chat/completions`），模型 `kimi-k3.1-pro` |
| 账户 | `msh-gid: free`（免费组）、`msh-org-id: org-04788da…`、`msh-project-id: proj-90f5b3…` |
| 通道 | **真网关** `127.0.0.1:8787`（OpenAI 兼容入站）→ 真 Kimi 上游（非 mock） |
| 临时渠道 | `ch_ef944b3db5b157d71a9f05c68fd9a48e`（provider=`kimi`，照 `providers/presets/kimi.rs` 预设参数） |
| 凭证 | 进保险库 `cred_a3887e640bbe6253c153e9f50ad519a8`（DPAPI 包裹主密钥 → AES-256-GCM） |
| 价目表 | `kimi-k3.1-pro` = 输入 13 / 输出 68 / 缓存命中 1.3；**写入 5m=13、1h=26**（元每百万 tokens） |

**密钥交接链路（凭证零明文）**：

```
用户复制 key 到剪贴板
  → Get-Clipboard -Raw | python t27_write_key.py .git/kimi_key.txt   ← 内容不进上下文
  → t27_prep --key-file .git/kimi_key.txt                            ← 读明文 → 写保险库 → 删文件
```

---

## 2. 五条真实请求逐笔对账

### 2.1 响应头实证（请求①，`ttl="5m"`）

```
msh-usage-cache-write-tokens-1h: 0
msh-usage-cache-write-tokens-5m: 768
msh-gid: free
msh-org-id: org-04788da428e84a9384c1dcdfec06f5ab
msh-project-id: proj-90f5b3a2b8994ed984da6ae2d4a9ae33
msh-request-id: f05d836c-ecc3-11f1-8d90-de8e58700606
msh-trace-mode: on
msh-uid: dc6nmle1bb2vl9p3uasg
```

`usage`：

```json
{"prompt_tokens": 833, "completion_tokens": 363, "total_tokens": 1196,
 "completion_tokens_details": {"reasoning_tokens": 330},
 "prompt_tokens_details": {"cache_write_tokens": 768}}
```

### 2.2 落库与成本（`usage_log` id 16 / 17 / 18 / 19 / 20）

| id | 入站 ttl | 响应头 5m / 1h | usage | 落库 5m / 1h | `in_prompt` | `cost_micros` | **手算复算** |
|---|---|---|---|---|---|---|---|
| 16 | `5m` | **768** / 0 | `cw=768` | **768** / 0 | **1** | 34 278 | 38×13 + 350×68 + 768×13 = **34 278** ✅ |
| 17 | `1h`（**内容与 16 相同 → 命中 5m 缓存**） | 0 / 0 | `cw=0`、`cached=768` | 0 / 0 | 0 | 41 748 | 38×13 + 592×68 + 768×1.3 = **41 748** ✅ |
| 18 | `5m`（新前缀） | **768** / 0 | `cw=768` | **768** / 0 | **1** | 35 513 | 65×13 + 363×68 + 768×13 = **35 513** ✅ |
| 19 | `1h` | —— | **429 限流** | —— | —— | 0 | 失败行：token 全 0、`error_kind=rate_limit_error` ✅ |
| 20 | `1h`（新前缀） | 0 / **768** | `cw=768` | 0 / **768** | **1** | **38 914** | 66×13 + 266×68 + **768×26** = **38 914** ✅ |

**手算口径**（可计费输入 = `prompt_tokens − cache_read − 已含在 prompt 里的写入`）：

- id 16：806 − 0 − 768 = **38**；`38×13 + 350×68 + 768×13` = 494 + 23 800 + 9 984 = **34 278** ✅
- id 17：806 − 768 − 0 = **38**；`38×13 + 592×68 + 768×1.3` = 494 + 40 256 + 998.4 → **41 748** ✅
- id 18：833 − 0 − 768 = **65**；`65×13 + 363×68 + 768×13` = 845 + 24 684 + 9 984 = **35 513** ✅
- id 20：834 − 0 − 768 = **66**；`66×13 + 266×68 + 768×26` = 858 + 18 088 + 19 968 = **38 914** ✅

### 2.3 分档计价的决定性证据（id 20）

id 20 与 id 18 的写入 token 数**完全相同**（都是 768），差别只在 TTL：

| 落哪一档 | 成本 | 差 |
|---|---|---|
| **正确：1h 档 @ 26 元/百万** | **38 914** | —— |
| 若错落 5m 档 @ 13 元/百万 | 28 930 | **少 9 984**（= 768×13） |

落库 38 914 = **按 1h 档（2× 输入价）算的** → **T29 的分档计价在真实上游上成立**。

### 2.4 第三轮复现（id 21 / 22 / 23，同一结论再次成立）

| id | ttl | 响应头 5m / 1h | 落库 5m / 1h | `cost_micros` | 手算复算 |
|---|---|---|---|---|---|
| 21 | `5m` | 768 / 0 | 768 / 0 | 39 389 | 65×13 + 420×68 + 768×13 = **39 389** ✅ |
| 22 | `5m` | 768 / 0 | 768 / 0 | 33 418 | 66×13 + 332×68 + 768×13 = **33 418** ✅ |
| 23 | `1h` | 0 / **768** | 0 / **768** | **69 326** | 62×13 + 714×68 + **768×26** = **69 326** ✅ |

原始输出见 `docs/reviews/t27-evidence.txt`（UTF-8，含两条请求的**全部响应头**与 `usage` 全文）。
**三轮下来结论完全稳定**：5m 档请求 → 落 5m 档、按 13 元/百万计；1h 档请求 → 落 1h 档、按 26 元/百万计。

---

## 3. 顺带发现（已入账本 / 已回填口径）

### 3.1 上游还有第三个缓存相关响应头：`msh-context-cache-token-saved`

真实上游在**缓存命中**时回 `msh-context-cache-token-saved: 768`（= 本次省下的缓存 token）。
**本项目没有采集它** —— 但**不影响成本**：命中 token 从 `usage.prompt_tokens_details.cached_tokens` 取，
已正确落库 768（id 17 的 `cache_read_tokens=768`）。两者冗余，**保持不采集**。

### 3.2 响应头名必须**小写**查（`http::HeaderMap` 内部小写存储）

真实上游回的头是**全小写**。代码用小写名 `msh-usage-cache-write-tokens-5m` 才命中。
若有人改成大写 → **静默取不到** → 分档回落成「入站 ttl」→ 金额仍对（回退路径正确），
但**失去「响应头优先」的权威性**（上游给了真实分档却没用上）。已把这条写进 02 §8.3.2。

### 3.3 验 1h 档**必须用不同前缀**（否则会被上一条刚建的 5m 缓存挡住）

id 17 是踩坑样本：入站 `ttl="1h"`，但**内容与 id 16 完全相同** → 命中了还没过期的 5m 缓存 →
`cache_write=0`、两档都 0、响应头 `msh-usage-cache-write-tokens-5m: 0`。
**看起来像「1h 档没生效」，其实是「压根没发生写入」**。
→ 验证方法固定为：**每次请求的前缀加唯一标记**（本轮用 `[run-<tag>-<uuid>]`），强制缓存 miss。

### 3.4 免费组有速率限制（连带验证了「失败尝试记 error 行」）

连续两次请求 → 第二次 **429**（`retry-after: 60`）→ 网关分类为 `rate_limit_error`、
落一行 `usage_log`（id 19，token 全 0、`estimated=0`、**不估 token**）—— 与 02 §8.1 的既有口径一致。

---

## 4. 副作用清理

| 项 | 处置 |
|---|---|
| 一次性 client key（`ck_09fc792f03bbd1b37ab6c573f7da16b4`，label「t27 一次性」） | **已删除** |
| 临时 Kimi 渠道 `ch_ef944b3db5b157d71a9f05c68fd9a48e` | **置 `enabled=0`**（照 T21 / #12 的 Drop 守卫口径）——配置与凭证保留，渠道面板可一键启用 |
| 凭证 `cred_a3887e640bbe6253c153e9f50ad519a8` | **保留**（在保险库内，密文；用户以后要用不必重录） |
| 明文交接文件 `.git/kimi_key.txt` | **已删除**（录完立刻删） |
| 明文 key | **全程未进聊天记录 / 未进 git / 未落日志** |
| 一次性 Rust 工具 `src-tauri/examples/t27_prep.rs` | **已删除**（不入库） |
| 真实请求产生的 **8 行** `usage_log`（id 16–23，含 1 行 429 错误行） | **保留**（是真实验证的证据，不清） |

---

## 5. 复现命令

```powershell
# 起真网关
cd D:/Code/llm-router/src-tauri; .\target\debug\llm-router.exe

# 两条真实验证（唯一前缀强制 miss）
cd D:/Code/llm-router
python .git/t27_verify.py <client_key> all <证据文件路径>
```

> ⚠️ 免费组有限速，连续两次请求会 429（冷却 60 s）→ 补跑要等冷却。
> ⚠️ 验 1h 档必须用**不同前缀**，否则会命中上一条刚建的 5m 缓存。

---

## 6. 与 T29 留档的衔接

T29 留档 §6「已知限制」第 5 条写的是：

> 采集链路的真机证据来自 mock 上游 e2e —— 本轮**未**用真凭证发真实流量……
> 响应头字段名 `Msh-Usage-Cache-Write-Tokens-5m/1h` 来自官方文档，**未在真实上游上抓包验证**。

**该限制已由本留档解除**（02 §8.3.2 与 T29 留档同步改写）。
