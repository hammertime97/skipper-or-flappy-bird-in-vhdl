/**
 * Weekly demand forecasts for small shops.
 *
 * No single method suits every product, so each one is tested on the product's own past weeks.
 * The best three are blended, weighted by how well they did, and the seller sees the score.
 */
const sum = (a) => a.reduce((s, v) => s + v, 0);
const mean = (a) => (a.length ? sum(a) / a.length : 0);
const repeat = (value, n) => new Array(n).fill(value);

// ---------------------------------------------------------------- methods: (history, weeks ahead) => forecast

const lastFourWeeks = (y, h) => repeat(mean(y.slice(-4)), h);

/** Simple exponential smoothing. The smoothing factor is the one that would have worked best so far. */
function smoothed(y) {
  let best = { error: Infinity, level: y.at(-1), alpha: 0.3 };
  for (let alpha = 0.1; alpha < 1; alpha += 0.1) {
    let level = y[0], error = 0;
    for (const v of y.slice(1)) {
      error += (v - level) ** 2;
      level += alpha * (v - level);
    }
    if (error < best.error) best = { error, level, alpha };
  }
  return best;
}
const smoothing = (y, h) => repeat(smoothed(y).level, h);

/** Holt's trend, damped so that growth flattens out instead of running away. */
function dampedTrend(y, h) {
  let best = { error: Infinity };
  for (const alpha of [0.1, 0.3, 0.5, 0.7]) for (const beta of [0.05, 0.15, 0.3]) for (const phi of [0.8, 0.9, 0.98]) {
    let level = y[0], trend = y[1] - y[0], error = 0;
    for (const v of y.slice(1)) {
      const expected = level + phi * trend;
      error += (v - expected) ** 2;
      const next = alpha * v + (1 - alpha) * expected;
      trend = beta * (next - level) + (1 - beta) * phi * trend;
      level = next;
    }
    if (error < best.error) best = { error, level, trend, phi };
  }
  let damp = 0;
  return repeat(0, h).map((_, k) => best.level + (damp += best.phi ** (k + 1)) * best.trend);
}

/** Theta: smoothing plus half of the long-run slope. */
function theta(y, h) {
  const { level } = smoothed(y), middle = (y.length - 1) / 2, average = mean(y);
  const slope = sum(y.map((v, t) => (t - middle) * (v - average))) / (sum(y.map((_, t) => (t - middle) ** 2)) || 1);
  return repeat(0, h).map((_, k) => level + (slope / 2) * (k + 1));
}

/** Croston (with Syntetos and Boylan's correction): for products that skip weeks, size and gap are smoothed apart. */
function croston(y, h, alpha = 0.15) {
  let size = null, gap = 1, since = 1;
  for (const v of y) {
    if (v > 0) {
      size = size === null ? v : size + alpha * (v - size);
      gap += alpha * (since - gap);
      since = 1;
    } else since++;
  }
  return repeat(size === null ? 0 : ((1 - alpha / 2) * size) / gap, h);
}

export const METHODS = {
  'Last 4 weeks': lastFourWeeks,
  Smoothing: smoothing,
  'Damped trend': dampedTrend,
  Theta: theta,
  Croston: croston,
};

// ---------------------------------------------------------------- testing and blending

/** Forecasts each of the last weeks using only what was known before it. */
export function backtest(y, method, weeks) {
  return repeat(0, weeks).map((_, i) => {
    const at = y.length - weeks + i;
    return { actual: y[at], forecast: Math.max(0, method(y.slice(0, at), 1)[0]) };
  });
}

/** Total miss as a share of total sales (WAPE): 0 is perfect. Works when some weeks are zero, unlike MAPE. */
export const errorOf = (tests) => sum(tests.map((t) => Math.abs(t.actual - t.forecast))) / (sum(tests.map((t) => t.actual)) || 1);

const MIN_HISTORY = 6, MAX_TESTS = 8, BLENDED = 3;

/**
 * @param {number[]} history units sold per week, oldest first
 * @returns {{weeks: number[], low: number[], high: number[], error: number|null, spread: number, methods: {name: string, error: number, weight: number}[]}}
 */
export function forecast(history, horizon = 4) {
  const start = history.findIndex((v) => v > 0);
  const y = start < 0 ? [] : history.slice(start);
  if (y.length < MIN_HISTORY) {
    // Too new to test anything: the average, with an honest wide range.
    const rate = mean(y), spread = Math.sqrt(rate) + rate / 2;
    return { ...range(repeat(rate, horizon), spread), error: null, spread, methods: [] };
  }
  const weeks = Math.min(MAX_TESTS, y.length - 4);
  const ranked = Object.entries(METHODS)
    .map(([name, run]) => ({ name, run, tests: backtest(y, run, weeks) }))
    .map((m) => ({ ...m, error: errorOf(m.tests), weight: 0 }))
    .sort((a, b) => a.error - b.error);
  const best = ranked.slice(0, BLENDED), total = sum(best.map((m) => 1 / Math.max(m.error, 0.02)));
  for (const m of best) m.weight = 1 / Math.max(m.error, 0.02) / total;

  const blend = (pick) => sum(best.map((m) => m.weight * pick(m)));
  const futures = new Map(best.map((m) => [m, m.run(y, horizon)]));
  const point = repeat(0, horizon).map((_, k) => blend((m) => Math.max(0, futures.get(m)[k])));
  const tests = repeat(0, weeks).map((_, i) => ({ actual: best[0].tests[i].actual, forecast: blend((m) => m.tests[i].forecast) }));
  const spread = Math.sqrt(mean(tests.map((t) => (t.actual - t.forecast) ** 2)));
  return { ...range(point, spread), error: errorOf(tests), spread, methods: ranked.map(({ name, error, weight }) => ({ name, error, weight })) };
}

/** Aims to hold 8 weeks out of 10. Never narrower than the chance in counting a few sales, and wider further ahead. */
function range(point, spread) {
  const reach = point.map((v, k) => 1.28 * Math.sqrt(Math.max(spread ** 2, v) * (1 + 0.15 * k)));
  return { weeks: point, low: point.map((v, k) => Math.max(0, v - reach[k])), high: point.map((v, k) => v + reach[k]) };
}
