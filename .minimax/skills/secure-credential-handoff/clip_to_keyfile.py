#!/usr/bin/env python3
"""剪贴板 → 本地交接文件（**无 BOM 的 UTF-8**），内容**不打印、不进模型上下文**。

用法（PowerShell）：
    Get-Clipboard -Raw | python clip_to_keyfile.py D:\\path\\to\\key.txt

配套：录进保险库后**立刻删掉**这个文件（见 SKILL.md「三步管道」第 ③ 步）。

安全约束：
- 内容只经 **stdin** 进来，不经过命令行参数、不打印；
- 写盘前做**形状校验**（长度 / 空白 / 占位符），不合格直接失败，绝不写文件；
- 输出只有「路径 + 长度」这类元信息。
"""

import sys

MIN_LEN = 20
PLACEHOLDER_MARKERS = ("your", "xxxx", "placeholder", "todo", "在此", "你的")


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: python clip_to_keyfile.py <目标文件路径>")
        return 2
    path = sys.argv[1]

    raw = sys.stdin.read()
    # 去 BOM + 剔掉所有空白字符（复制时可能带进换行/空格）
    key = "".join(ch for ch in raw.replace("\ufeff", "") if not ch.isspace())

    if not key:
        print("FAIL: 剪贴板是空的")
        return 1
    if len(key) < MIN_LEN:
        print(f"FAIL: 长度只有 {len(key)}，不像一把 API Key（至少 {MIN_LEN}）")
        return 1
    low = key.lower()
    bad = [m for m in PLACEHOLDER_MARKERS if m in low]
    if bad:
        print(f"FAIL: 看起来是占位符（含 {', '.join(bad)}），不是真的 key")
        return 1

    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(key)
    print(f"OK: 已写入 {path}（{len(key)} 字符，utf-8 无 BOM；内容未打印）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
