<!-- memory-loop -->
# llm-router 项目长期记忆

> **真值载体优先**：规则见 `AGENT.md`；进度与待办见 `HANDOFF.md` §8；口径见
> `docs/planning/02-technical-design.md`；任务卡见 `docs/planning/03-delivery-plan.md`；
> 证据见 `docs/reviews/`。**本文件只放这些文档没写、但会复发的环境事实与坑。**

## Windows / PowerShell 下的文件写删改（2026-12-14 实测）

- **写 / 删 / 改名命令前面带 `cd` 会被硬安全策略拦**（报 `write/delete targets cannot be verified
  safely after a command working directory change`）→ 改用**绝对路径**，且命令里**不带 `cd`**。
- **`Remove-Item` 被硬安全策略拦**（提示「Use mavis-trash for recoverable removal」）→ 删文件用
  `rm -- "<绝对路径>"`（**顶层单条命令、命令里只有删除目标**）；它会被路由到 `mavis-trash`（**进回收站、可恢复**）。
- **`git mv` 不能搬未跟踪的新文件**（报 `not under version control`）→ 用
  `Move-Item -Path <绝对路径> -Destination <绝对路径>`。
- **PowerShell 双引号内的 markdown 反引号会被当转义符**，吃掉 `python -c "…"` 里的正则 / 字面量
  → 要改文件就把脚本先写成 `.py` 再 `python <file>`。
- **`Get-Content -Raw` 读 UTF-8 无 BOM 的中文文件按 GBK 解码成乱码**，再 `|` 给 native 程序会二次损坏
  → 改用**命令行传参**（如 `--fact`），或先落 `.py` 处理。

## 常用真值指针

- 签到调度口径与「**不注册任何系统级调度对象**」的决策 → `docs/planning/02-technical-design.md`
  §7.2 / §7.2.1 §3 §4 §5（账本 #19 / #20 / #21 已闭环；方案 A = 完全移除）。
- 改「砍功能 / 去侵入」类需求 → 项目技能 `.minimax/skills/feature-removal-checklist/`（含真机复核步骤）。
