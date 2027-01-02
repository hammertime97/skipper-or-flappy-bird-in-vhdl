/** Writes data/sales.csv and data/stock.csv: a made-up shop, the same on every run. */
import { writeFileSync } from 'node:fs';

let seed = 20261;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const poisson = (rate) => {
  const limit = Math.exp(-rate);
  let k = 0;
  for (let p = random(); p > limit; p *= random()) k++;
  return k;
};
const WEEKS = 40, DAY = 86_400_000, END = Date.UTC(2026, 11, 27);
// name, price, units a week at the start and at the end, chance of a week with sales, in stock, delivery days
const PRODUCTS = [
  ['Insulated Water Bottle 750ml', 24.99, 18, 31, 1, 46, 12],
  ['Bamboo Desk Organiser', 34.5, 12, 12, 1, 74, 10],
  ['LED Strip Lights 5m', 19.99, 26, 14, 1, 120, 21],
  ['Linen Cushion Cover', 15.0, 20, 21, 1, 22, 9],
  ['Ceramic Plant Pot', 22.0, 9, 13, 1, 0, 14],
  ['Cast Iron Tea Kettle', 58.0, 5, 5, 0.45, 11, 28],
  ['Wireless Charging Pad', 27.99, 15, 16, 1, 33, 10],
  ['Yoga Mat 10mm', 29.0, 10, 19, 1, 88, 12],
  ['Scented Candle Set', 21.5, 8, 17, 1, 41, 7],
  ['Folding Laptop Stand', 32.0, 13, 11, 1, 52, 15],
  ['Hand-Carved Chess Set', 89.0, 3, 3, 0.35, 6, 30],
  ['Kitchen Herb Scissors', 11.99, 11, 10, 1, 64, 8],
];
const rows = ['Order ID,Date,Product,Quantity,Price,Status'], orders = [];
for (const [name, price, from, to, active] of PRODUCTS) {
  for (let w = 0; w < WEEKS; w++) {
    if (random() > active) continue;
    let units = poisson(from + ((to - from) * w) / (WEEKS - 1));
    while (units > 0) {
      const quantity = Math.min(units, random() < 0.2 ? 2 : 1);
      orders.push({ date: END - (WEEKS - 1 - w) * 7 * DAY - Math.floor(random() * 7) * DAY, name, quantity, price, status: random() < 0.03 ? 'Cancelled' : 'Completed' });
      units -= quantity;
    }
  }
}
orders.sort((a, b) => a.date - b.date);
orders.forEach((o, i) => rows.push([1001 + i, new Date(o.date).toISOString().slice(0, 10), o.name, o.quantity, o.price.toFixed(2), o.status].join(',')));
writeFileSync(new URL('../data/sales.csv', import.meta.url), rows.join('\n') + '\n');
writeFileSync(new URL('../data/stock.csv', import.meta.url), ['Product,In stock,Delivery days', ...PRODUCTS.map((p) => [p[0], p[5], p[6]].join(','))].join('\n') + '\n');
console.log(`${orders.length} order lines, ${PRODUCTS.length} products`);
