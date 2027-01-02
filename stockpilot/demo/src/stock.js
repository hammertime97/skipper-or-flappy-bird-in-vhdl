/** From a forecast to a decision: when does it run out, when must the order go out, and how many? */
const DAY = 86_400_000;
export const COVER_DAYS = 14; // how long an order should last once it arrives
const SAFETY = 1.28; // about 9 times out of 10 there is enough
const LOOK_AHEAD = 180;

/** Sales per product per week, oldest first. The last week ends with the newest sale in the file. */
export function weeklySales(sales) {
  const end = Math.max(...sales.map((s) => s.date)) + DAY, first = Math.min(...sales.map((s) => s.date));
  const weeks = Math.max(1, Math.ceil((end - first) / (7 * DAY)));
  const products = new Map();
  for (const s of sales) {
    if (!products.has(s.product)) products.set(s.product, { name: s.product, history: new Array(weeks).fill(0), revenue: 0, units: 0 });
    const p = products.get(s.product);
    p.history[weeks - 1 - Math.floor((end - DAY - s.date) / (7 * DAY))] += s.quantity;
    p.revenue += s.quantity * s.price;
    p.units += s.quantity;
  }
  return { end, products: [...products.values()].sort((a, b) => b.revenue - a.revenue) };
}

/** Units expected to sell in the next `days` days. */
export function demand(weeks, days) {
  let total = 0;
  for (let d = 0; d < days; d++) total += weeks[Math.min(Math.floor(d / 7), weeks.length - 1)] / 7;
  return total;
}

/**
 * @param {{weeks: number[], spread: number}} forecast
 * @param {number} stock units on the shelf
 * @param {number} leadDays days between ordering and arriving
 */
export function plan(forecast, stock, leadDays, today) {
  const horizon = leadDays + COVER_DAYS;
  const safety = SAFETY * forecast.spread * Math.sqrt(horizon / 7);
  const target = Math.ceil(demand(forecast.weeks, horizon) + safety);
  if (demand(forecast.weeks, 28) < 0.5) return { status: 'quiet', daysLeft: null, orderBy: null, quantity: 0 };

  let daysLeft = 0;
  while (daysLeft < LOOK_AHEAD && demand(forecast.weeks, daysLeft + 1) <= stock) daysLeft++;
  const slack = daysLeft - leadDays; // days until the order has to go out
  const status = stock <= 0 ? 'out' : slack <= 3 ? 'order' : slack <= 14 ? 'soon' : 'fine';
  return {
    status,
    daysLeft,
    orderBy: status === 'fine' ? null : today + Math.max(0, slack) * DAY,
    quantity: status === 'fine' ? 0 : Math.max(0, target - stock),
  };
}
