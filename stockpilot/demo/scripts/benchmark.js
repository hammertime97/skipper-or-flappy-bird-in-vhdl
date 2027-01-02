/**
 * Does the blend beat simple rules? Simulated products of many kinds, the newest 4 weeks hidden,
 * each rule asked to forecast them. Prints total miss as a share of sales (lower is better).
 */
import { errorOf, forecast, METHODS } from '../src/forecast.js';

let seed = 7;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const poisson = (rate) => {
  const limit = Math.exp(-rate);
  let k = 0;
  for (let p = random(); p > limit; p *= random()) k++;
  return k;
};
const KINDS = {
  steady: (rate) => () => rate,
  growing: (rate) => (t) => rate * (0.5 + t),
  fading: (rate) => (t) => rate * (1.5 - t),
  'sudden change': (rate) => (t) => (t < 0.6 ? rate : rate * 1.8),
  lumpy: (rate) => () => (random() < 0.4 ? rate : 0),
};
const HIDDEN = 4, WEEKS = 44, EACH = 60;
const names = ['Blend', ...Object.keys(METHODS), 'Same as last week'];
const all = Object.fromEntries(names.map((n) => [n, []]));
let inside = 0, weeks = 0;
const table = {};
for (const [kind, shape] of Object.entries(KINDS)) {
  const mine = Object.fromEntries(names.map((n) => [n, []]));
  for (let i = 0; i < EACH; i++) {
    const rate = shape(2 + random() * 28);
    const y = Array.from({ length: WEEKS }, (_, w) => poisson(rate(w / (WEEKS - 1))));
    const known = y.slice(0, -HIDDEN), hidden = y.slice(-HIDDEN), f = forecast(known, HIDDEN);
    const add = (name, guess) => hidden.forEach((actual, k) => mine[name].push({ actual, forecast: Math.max(0, guess[k]) }));
    add('Blend', f.weeks);
    for (const [name, run] of Object.entries(METHODS)) add(name, run(known, HIDDEN));
    add('Same as last week', hidden.map(() => known.at(-1)));
    hidden.forEach((v, k) => { weeks++; if (v >= Math.floor(f.low[k]) && v <= Math.ceil(f.high[k])) inside++; });
  }
  table[kind] = Object.fromEntries(names.map((n) => [n, `${Math.round(errorOf(mine[n]) * 1000) / 10}%`]));
  for (const n of names) all[n].push(...mine[n]);
}
table.ALL = Object.fromEntries(names.map((n) => [n, `${Math.round(errorOf(all[n]) * 1000) / 10}%`]));
console.table(table);
console.log(`${EACH * Object.keys(KINDS).length} products. The real number fell inside the range ${Math.round((inside / weeks) * 100)}% of the time (aim: 80%).`);
