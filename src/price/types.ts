/**
 * 价目表类型（T28；02 §8.3.1）。
 *
 * 字段名与后端 `store::price::PriceEntry` / `commands::price::PricePreview`
 * **逐字一致**——serde 默认按 snake_case 序列化，前端**不做 camelCase 改写**
 * （与 `src/usage/types.ts` 同一路子）。
 */

/** 一条价目（一行 = 一个 `(provider, model_pattern)`）。 */
export type PriceEntry = {
  /** 渠道 provider 标识（预设标识或用户自填）。 */
  provider: string;
  /** 模型名匹配模式：`*` 通配；**不含 `*` 即精确匹配**（02 §8.3）。 */
  model_pattern: string;
  /** 输入单价（1e-6 元 / 1M tokens）。 */
  input_per_1m: number;
  /** 输出单价（1e-6 元 / 1M tokens）。 */
  output_per_1m: number;
  /** 缓存命中单价（1e-6 元 / 1M tokens）。 */
  cache_read_per_1m: number;
  /**
   * 缓存写入单价（TTL = `5m` 档；1e-6 元 / 1M tokens）。
   *
   * **`null` = 未配置 → 该档写入按输入价计**（02 §8.3.2）；
   * `0` = **显式免费**（该档不计费）。
   */
  cache_write_5m_per_1m: number | null;
  /**
   * 缓存写入单价（TTL = `1h` 档；1e-6 元 / 1M tokens）。空值语义同 5m 档。
   */
  cache_write_1h_per_1m: number | null;
};

/**
 * 试算结果。
 *
 * `entry` 一起返回 → UI 能显示「命中了**哪条** pattern」。
 * **前端不自己复刻匹配规则**（那会造出第二份匹配真值，02 §8.3.1 口径 2）。
 */
export type PricePreview = {
  /** 成本（1e-6 元）。 */
  cost_micros: number;
  /** 命中的价目行。 */
  entry: PriceEntry;
};
