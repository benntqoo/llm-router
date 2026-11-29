import assert from "node:assert/strict";
import test from "node:test";

import {
  formatPrice,
  formatWritePrice,
  MAX_DECIMALS,
  MICROS_PER_YUAN,
  microsToYuan,
  parseWritePrice,
  yuanToMicros,
} from "./format.ts";

test("元 → micros 是定点换算（不丢精度）", () => {
  assert.equal(yuanToMicros("13"), 13_000_000);
  assert.equal(yuanToMicros("13.5"), 13_500_000);
  assert.equal(yuanToMicros("0.000001"), 1);
  assert.equal(yuanToMicros("0"), 0);
  assert.equal(yuanToMicros("68"), 68_000_000);
});

test("浮点会漂、这里不漂", () => {
  // 浮点写法：2.01 * 1e6 = 2009999.9999999998（**少 1 个 micros**，价目表上真实会出现的价）
  assert.notEqual(2.01 * MICROS_PER_YUAN, 2_010_000);
  assert.equal(yuanToMicros("2.01"), 2_010_000);
  // 13.5 这类「二进制可表示」的十进制恰好不漂 → 不能拿它当证据
  assert.equal(13.5 * MICROS_PER_YUAN, 13_500_000);
  assert.equal(yuanToMicros("13.5"), 13_500_000);
});

test("非法输入一律拒绝（返回 null）", () => {
  assert.equal(yuanToMicros(""), null);
  assert.equal(yuanToMicros("   "), null);
  assert.equal(yuanToMicros("abc"), null);
  assert.equal(yuanToMicros("-1"), null);
  assert.equal(yuanToMicros("1.5元"), null);
  assert.equal(yuanToMicros("1e3"), null);
  assert.equal(yuanToMicros("1."), null);
  assert.equal(yuanToMicros(".5"), null);
});

test("超过 6 位小数一律拒绝（超出单位精度）", () => {
  assert.equal(yuanToMicros(`0.${"0".repeat(MAX_DECIMALS - 1)}1`), 1);
  assert.equal(yuanToMicros(`0.${"0".repeat(MAX_DECIMALS)}1`), null);
});

test("micros → 元 是整数运算", () => {
  assert.equal(microsToYuan(13_000_000), "13");
  assert.equal(microsToYuan(13_500_000), "13.5");
  assert.equal(microsToYuan(1), "0.000001");
  assert.equal(microsToYuan(0), "0");
  assert.equal(microsToYuan(68_000_000), "68");
});

test("往返一致（改价框里回填再存回去，数值不变）", () => {
  for (const yuan of ["0", "1", "13", "13.5", "68", "0.04", "0.000001"]) {
    const micros = yuanToMicros(yuan);
    assert.notEqual(micros, null, `${yuan} 应能解析`);
    assert.equal(microsToYuan(micros as number), yuan, `${yuan} 往返不一致`);
  }
});

test("单价显示带单位", () => {
  assert.equal(formatPrice(13_500_000), "¥13.5 / 1M");
  assert.equal(formatPrice(0), "¥0 / 1M");
});

test("写档价：空 = 未配置（不是非法）", () => {
  assert.deepEqual(parseWritePrice(""), { kind: "unset" });
  assert.deepEqual(parseWritePrice("   "), { kind: "unset" });
});

test("写档价：填了具体单价", () => {
  assert.deepEqual(parseWritePrice("13"), { kind: "value", micros: 13_000_000 });
  assert.deepEqual(parseWritePrice("13.5"), {
    kind: "value",
    micros: 13_500_000,
  });
  // 显式 0 = 该档免费（**不是**未配置）
  assert.deepEqual(parseWritePrice("0"), { kind: "value", micros: 0 });
});

test("写档价：非法输入一律拒绝", () => {
  assert.deepEqual(parseWritePrice("-1"), { kind: "invalid" });
  assert.deepEqual(parseWritePrice("abc"), { kind: "invalid" });
  assert.deepEqual(parseWritePrice("1.5元"), { kind: "invalid" });
  assert.deepEqual(parseWritePrice(`0.${"0".repeat(MAX_DECIMALS)}1`), {
    kind: "invalid",
  });
});

test("写档价显示：未配置 → 按输入价；已配置 → 照实显示", () => {
  assert.equal(formatWritePrice(null, 13_000_000), "按输入价（¥13）");
  assert.equal(formatWritePrice(26_000_000, 13_000_000), "¥26");
  assert.equal(formatWritePrice(0, 13_000_000), "¥0");
});
