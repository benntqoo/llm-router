---
name: secure-credential-handoff
description: 把用户提供的敏感值（API Key / token / cookie）安全交给本机应用——**明文全程不进模型上下文、不进聊天记录、不进 git**。当需要「用户给一把真实密钥，让应用真连一次上游做验证」时使用。触发词：API Key、密钥、凭证、token、录进保险库、vault、真机验证要真 key、怎么给我 key、剪贴板取 key、凭证零明文。
---

# secure-credential-handoff —— 凭证安全交接（明文不进上下文）

## 何时用

- 账本里某条待办的解除条件是「**需要头头给一把真实 API Key**」（本项目 #27 即如此）；
- 需要「真连一次真实上游」做端到端验证，但明文 key **不能**出现在聊天记录里；
- 本项目红线：**凭证零明文**（AGENT.md §5.3）——明文只在「入库那一刻」经过保险库，
  不进 IPC / 不进日志 / 不进 git / 不进聊天。

## 为什么不能「让用户把 key 发给我」

明文一旦进了聊天记录，就等于落进了**会话历史文件**（且可能被同步到别处）——
这正是 #27 的解除条件明写「**当密文进保险库、不经聊天记录留存**」的原因。
所以**不要问「把 key 发给我」**，要走下面的管道。

## 三步管道（Windows）

```
① 用户：复制 key 到剪贴板（Ctrl+C），不用发给我
② 管道：Get-Clipboard -Raw | python <skill>/clip_to_keyfile.py <目标路径>
        —— 内容经 stdin 进脚本，**不经过模型上下文**
③ Rust ：t27_prep 之类的工具读该文件 → 写进保险库（Vault::put_credential）
        → **立刻删掉该文件**
```

第 ② 步的脚本只打印「长度 / 形状」这类元信息，**绝不打印内容**。

## 本项目现成资产

| 件 | 位置 |
|---|---|
| 剪贴板 → 无 BOM UTF-8 文件 | 本技能 `clip_to_keyfile.py`（也可临时写一份） |
| 录凭证进保险库 | `channel_put_key_of` / `vault_put_secret_for_channel`（`commands/channel.rs`、`commands/vault.rs`） |
| 保险库实现 | `src-tauri/src/vault/`（DPAPI 包裹主密钥 → AES-256-GCM 逐条加密） |

## 坑（都实测过）

| 坑 | 正解 |
|---|---|
| **PowerShell 5.1 的 `-Encoding UTF8` 会写 BOM** | 用 `[System.IO.File]::WriteAllText($p, $s, (New-Object Text.UTF8Encoding $false)))`，或让 Python 用 `encoding="utf-8", newline=""` 写 |
| Rust 侧读文件时 BOM 粘在 key 前面 → 401 | `trim().trim_start_matches('\u{feff}').trim()`（`\u{feff}` **不是** whitespace，`trim()` 单独用**去不掉**） |
| 剪贴板里不是 key（是别的敏感内容） | 脚本先做**形状校验**（非空 / 长度 ≥ 20 / 无空白 / 不含 `your`/`xxxx`/`placeholder` 等占位符）→ 不合格就**直接失败**，绝不写入、更不打印 |
| 复制 key 时带进换行/空格 | 写入前把**所有空白字符剔除**（不是只 trim 端点） |
| 工具用 `-m` 传明文参数 → 进进程命令行（`ps` 可见） | 明文只走**文件 / stdin**，绝不走 argv |
| 录完忘了删交接文件 | **录完立刻删**（工具里 `remove_file`），删不掉也要在报告里如实写「文件仍在」 |
| `rm -- "<path>"` 被拦 | 必须是**顶层单条命令**、命令里**只有删除目标**；前面加 `cd` 或串别的命令都会被策略拦 |

## 验收要点

录完凭证后，**只读**复核（不要打印密文）：

```python
# 只列元数据
SELECT id, channel_id, kind, key_version FROM credential WHERE channel_id = ?;
```

确认 `credential` 行已建、渠道 `has_credential` 变 true，再去发真实请求。
