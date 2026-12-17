import assert from "node:assert/strict";
import { test } from "node:test";
import { addMoney, ratio, roundMoney, scaleMoney, subtractMoney, sumMoney, toCents } from "../../src/lib/finance/money.ts";

test("toCents parses numeric strings exactly", () => {
  assert.equal(toCents("12345678901.23"), 1234567890123);
  assert.equal(toCents("-0.05"), -5);
  assert.equal(toCents("10"), 1000);
  assert.equal(toCents(".5"), 50);
  assert.equal(toCents(null), 0);
  assert.equal(toCents(""), 0);
});

test("toCents rounds the third decimal half away from zero", () => {
  assert.equal(toCents("1.005"), 101);
  assert.equal(toCents("-1.005"), -101);
  assert.equal(toCents(1.005), 101); // binary 1.00499999… rounds as written
  assert.equal(toCents(-0.004), 0);
  assert.equal(toCents(1e-7), 0);
  assert.equal(toCents(1.5e21), 1.5e23);
});

test("sums do not drift like floating point", () => {
  assert.notEqual(0.1 + 0.2, 0.3);
  assert.equal(sumMoney([0.1, 0.2]), 0.3);
  const many = Array.from({ length: 10_000 }, () => 0.01);
  assert.equal(sumMoney(many), 100);
  assert.equal(addMoney("19.99", "0.01", -5), 15);
  assert.equal(subtractMoney("100.10", "0.20"), 99.9);
});

test("scale and round to cents", () => {
  assert.equal(roundMoney(2.675), 2.68);
  assert.equal(scaleMoney("1000.00", 1.03), 1030);
  assert.equal(scaleMoney("333.33", 1 / 3), 111.11);
});

test("ratio returns null instead of dividing by zero", () => {
  assert.equal(ratio(5, 0), null);
  assert.equal(ratio(null, 4), null);
  assert.equal(ratio(1, 4), 0.25);
});
