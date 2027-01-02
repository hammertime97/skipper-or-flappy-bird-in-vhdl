import assert from 'node:assert/strict';
import { test } from 'node:test';

import { backtest, errorOf, forecast, METHODS } from '../src/forecast.js';

const near = (a, b, within) => assert.ok(Math.abs(a - b) <= within, `${a} is not within ${within} of ${b}`);

test('steady sales stay steady', () => {
  for (const v of forecast(new Array(20).fill(10)).weeks) near(v, 10, 0.01);
});

test('growth carries on, and levels off', () => {
  const { weeks } = forecast(Array.from({ length: 24 }, (_, i) => 10 + i));
  assert.ok(weeks[0] > 32 && weeks[3] < 40, weeks.join());
});

test('a product that sells every other week is forecast at its average rate', () => {
  near(forecast(Array.from({ length: 30 }, (_, i) => (i % 2 ? 6 : 0))).weeks[0], 3, 1);
});

test('the backtest never shows a method the week it has to predict', () => {
  const seen = [];
  backtest([1, 2, 3, 4, 5], (y) => { seen.push([...y]); return [0]; }, 2);
  assert.deepEqual(seen, [[1, 2, 3], [1, 2, 3, 4]]);
});

test('three methods are blended, the better ones count for more', () => {
  const { methods } = forecast([5, 7, 6, 9, 8, 11, 10, 12, 14, 13, 15, 17, 16, 18]);
  assert.equal(methods.length, Object.keys(METHODS).length);
  const used = methods.filter((m) => m.weight);
  assert.equal(used.length, 3);
  near(used.reduce((t, m) => t + m.weight, 0), 1, 1e-9);
  assert.ok(used[0].weight >= used[2].weight && used[0].error <= used[2].error);
});

test('odd histories give finite, never negative numbers inside their range', () => {
  for (const y of [[], [0, 0, 0], [3], [0, 0, 4], [50, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0, 1], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0], [1e6, 1, 1e6, 1, 1e6, 1, 1e6]]) {
    const f = forecast(y);
    f.weeks.forEach((v, k) => assert.ok(Number.isFinite(v) && f.low[k] >= 0 && f.low[k] <= v && v <= f.high[k], `${y}: ${v}`));
  }
});

test('error is the total miss as a share of sales', () => {
  assert.equal(errorOf([{ actual: 10, forecast: 8 }, { actual: 0, forecast: 3 }]), 0.5);
});
