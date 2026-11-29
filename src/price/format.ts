/**
 * 价目表金额换算（02 §8.3.1 口径 1；T28）。
 *
 * 后端存的是 **1e-6 元 / 1M tokens 的整数**（`13 元` = `13_000_000`）。
 *
 * **为什么不用浮点**：`2.01 * 1_000_000` = `2009999.9999999998`（**少 1 个 micros**）；
 * `1.001 * 1_000_000` = `1000999.9999999999` —— 价目表上真实会出现的价就会漂。
 * （`13.5` 这类二进制可精确表示的十进制恰好不漂，**不能拿它当证据**。）
 * → 一律走**定点字符串换算**（拆整数位 + 小数位，小数位补齐 6 位），
 * **不做任何浮点乘法**。
 *
 * 这些函数**不碰 Tauri**、不碰 DOM —— 可以用 `node --test` 直接跑单测。
 */

/** 单价单位：1e-6 元（即「1 元 / 1M tokens」记 `1_000_000`）。 */
export const MICROS_PER_YUAN = 1_000_000;

/** 单价最多几位小数（1e-6 元 → 6 位；再多就超出单位精度了）。 */
export const MAX_DECIMALS = 6;

/**
 * 「元」字符串 → micros（1e-6 元）。
 *
 * 非法输入返回 `null`：**空 / 非数字 / 负数 / 超过 6 位小数 / 超出安全整数**。
 * 前端拦一道，后端也拒（AGENT.md：前后端都校验，不靠前端当唯一防线）。
 */
export function yuanToMicros(input: string): number | null {
  const text = input.trim();
  if (text === "") {
    return null;
  }
  // 只允许「数字」或「数字.数字」——负号、指数、空格、一律拒绝
  if (!/^\d+(\.\d+)?$/.test(text)) {
    return null;
  }
  const [intPart, fracPart = ""] = text.split(".");
  if (fracPart.length > MAX_DECIMALS) {
    return null;
  }
  const frac = fracPart.padEnd(MAX_DECIMALS, "0");
  const micros = Number(intPart) * MICROS_PER_YUAN + Number(frac);
  if (!Number.isSafeInteger(micros)) {
    return null;
  }
  return micros;
}

/**
 * micros（1e-6 元）→ 「元」字符串（**整数运算**，去掉多余的 0）。
 *
 * `13_500_000` → `"13.5"`；`13_000_000` → `"13"`；`1` → `"0.000001"`。
 * 与 `yuanToMicros` **往返一致**（单测里钉死这条）。
 */
export function microsToYuan(micros: number): string {
  const negative = micros < 0;
  const abs = Math.abs(Math.trunc(micros));
  const intPart = Math.floor(abs / MICROS_PER_YUAN);
  const frac = String(abs % MICROS_PER_YUAN)
    .padStart(MAX_DECIMALS, "0")
    .replace(/0+$/, "");
  const sign = negative ? "-" : "";
  return frac ? `${sign}${intPart}.${frac}` : `${sign}${intPart}`;
}

/** 单价显示：`¥13.5 / 1M`（0 = 该档不计费，照实显示 0）。 */
export function formatPrice(micros: number): string {
  return `¥${microsToYuan(micros)} / 1M`;
}

/**
 * 写档价输入的解析结果（T29；02 §8.3.2）。
 *
 * - `unset` = **未配置**（空输入）→ 后端按**输入价**计（写价列的 `NULL` 语义）
 * - `value` = 填了具体单价
 * - `invalid` = 非法输入（空 / 非数字 / 负数 / 超 6 位小数）
 */
export type WritePriceInput =
  | { kind: "unset" }
  | { kind: "value"; micros: number }
  | { kind: "invalid" };

/**
 * 写档价输入 → micros。
 *
 * **空串 = 未配置**（不是非法）→ 对应后端的 `NULL` → 该档按输入价计。
 */
export function parseWritePrice(input: string): WritePriceInput {
  if (input.trim() === "") {
    return { kind: "unset" };
  }
  const micros = yuanToMicros(input);
  if (micros === null) {
    return { kind: "invalid" };
  }
  return { kind: "value", micros };
}

/**
 * 写档价的显示文案（用作输入框的 placeholder 提示）。
 *
 * `null`（未配置）→ 「按输入价（¥x）」；已配置 → 「¥x」。
 */
export function formatWritePrice(
  micros: number | null,
  inputMicros: number,
): string {
  if (micros === null) {
    return `按输入价（¥${microsToYuan(inputMicros)}）`;
  }
  return `¥${microsToYuan(micros)}`;
}

/** 成本显示（1e-6 元 → 元，最多 6 位小数）。 */
export function formatYuan(micros: number): string {
  return `¥${microsToYuan(micros)}`;
}
