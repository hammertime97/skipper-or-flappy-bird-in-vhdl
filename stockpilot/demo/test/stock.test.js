import assert from 'node:assert/strict';
import { test } from 'node:test';

import { demand, plan, weeklySales } from '../src/stock.js';

const DAY = 86_400_000, TODAY = Date.UTC(2026, 11, 31);
const steady = { weeks: [7, 7, 7, 7], spread: 0 }; // one a day

test('sales land in the right week, and empty weeks count as zero', () => {
  const sale = (daysAgo, quantity) => ({ date: TODAY - daysAgo * DAY, product: 'Mug', quantity, price: 2 });
  const { products, end } = weeklySales([sale(0, 1), sale(6, 1), sale(7, 5), sale(22, 3)]);
  assert.deepEqual(products[0].history, [3, 0, 5, 2]);
  assert.deepEqual([products[0].units, products[0].revenue, end], [10, 20, TODAY + DAY]);
});

test('demand past the forecast carries on at the last week’s rate', () => {
  assert.ok(Math.abs(demand([7, 14], 21) - 35) < 1e-9);
});

test('the order goes out early enough to arrive before the shelf is empty', () => {
  const p = plan(steady, 20, 10, TODAY);
  assert.deepEqual(p, { status: 'soon', daysLeft: 20, orderBy: TODAY + 10 * DAY, quantity: 4 }); // 10 days of delivery + 14 of cover - 20
});

test('sold out, too late, plenty, and not selling', () => {
  assert.equal(plan(steady, 0, 10, TODAY).status, 'out');
  assert.deepEqual([plan(steady, 5, 10, TODAY).status, plan(steady, 5, 10, TODAY).orderBy], ['order', TODAY]);
  assert.deepEqual([plan(steady, 100, 10, TODAY).status, plan(steady, 100, 10, TODAY).quantity], ['fine', 0]);
  assert.equal(plan({ weeks: [0, 0, 0, 0], spread: 0 }, 5, 10, TODAY).status, 'quiet');
});

test('unpredictable products get more spare stock', () => {
  assert.ok(plan({ ...steady, spread: 5 }, 0, 10, TODAY).quantity > plan(steady, 0, 10, TODAY).quantity);
});
