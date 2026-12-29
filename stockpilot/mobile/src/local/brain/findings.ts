/**
 * What StockPilot found, for the reveal after a first import: the few facts in a seller's own numbers most
 * likely to surprise them. Each is one number, one sentence and one line of detail. Facts that need costs
 * or stock counts are left out until those are known, so nothing here is a guess.
 */
import { DAY, change, dayLabel, Facts, fmtMoney, fmtNum, fmtPct, plural } from './facts';
import { adPicks } from './guide';
import type { LeakReport } from './leaks';

export interface Finding {
  id: 'kept' | 'sales' | 'fees' | 'leaks' | 'soldout' | 'runout' | 'stars' | 'ads' | 'rising' | 'day' | 'next';
  tone: 'up' | 'flat' | 'down';
  /** A few words over the number. */
  label: string;
  value: number;
  unit: 'money' | 'cents' | 'percent' | 'count';
  /** Finishes the sentence the number starts. */
  title: string;
  body: string;
  link?: { label: string; href: string };
}

export interface FindingReport {
  items: Finding[];
}

const CHANNEL: Record<string, string> = { ebay: 'eBay', amazon: 'Amazon', shopify: 'Shopify', etsy: 'Etsy', tiktok: 'TikTok Shop' };
/** The most a seller should have to tap through. */
const MOST = 5;

export function findFindings(f: Facts, leaks: LeakReport): FindingReport {
  const now = f.now, m = (v: number) => fmtMoney(v, f.cur), out: Finding[] = [];
  const report: FindingReport = { items: out };
  if (f.lastSale == null) return report;
  // An older file still gets its story: the 30 days up to its last sale.
  const fresh = now - f.lastSale < 14 * DAY, end = fresh ? now : f.lastSale + 1, from = end - 30 * DAY;
  const weeksOfSales = (end - (f.firstSale ?? end)) / (7 * DAY);
  const over = weeksOfSales < 4 ? `Since ${dayLabel(f.firstSale!)}` : fresh ? 'Over the last 30 days' : `Over the 30 days to ${dayLabel(f.lastSale)}`;
  const a = f.agg(from, end), before = f.agg(from - 30 * DAY, from);
  if (!a.revenue) return report;
  const full = f.firstSale != null && f.firstSale <= from - 25 * DAY, moved = full ? change(a.revenue, before.revenue) : null;
  const costsKnown = a.costMissingUnits <= a.units * 0.1;

  // 1. What's really left (or, without costs, what came in and what the platforms took).
  if (costsKnown) {
    const won = a.profit > 0, fees = a.fees >= 1 ? `${m(a.fees)} went to platform fees and ` : '';
    out.push({
      id: 'kept', tone: won ? 'up' : 'down', label: won ? 'What you really kept' : 'What selling cost you', value: Math.abs(a.profit), unit: 'money',
      title: won ? `is yours, out of ${m(a.revenue)} in sales` : `lost, on ${m(a.revenue)} in sales`,
      body: `${over}, ${fees}${m(a.cost)} ${fees ? '' : 'went '}to your products. ${won ? `You keep ${fmtPct(a.profit / a.revenue)}, before ads and shipping.` : 'You’re paying to sell, even before ads and shipping.'}`,
    });
  } else {
    out.push({
      id: 'sales', tone: moved == null || Math.abs(moved) < 0.03 ? 'flat' : moved > 0 ? 'up' : 'down', label: 'What came in', value: a.revenue, unit: 'money',
      title: `in sales, from ${plural(a.orders, 'order')}`,
      body: `${over}.${moved != null && Math.abs(moved) >= 0.03 ? ` That’s ${fmtPct(Math.abs(moved))} ${moved > 0 ? 'more' : 'less'} than the 30 days before.` : ''}`,
    });
    if (a.fees >= 1) {
      const by = [...f.aggBy(from, end, (s) => f.channelOf(s)).entries()].sort((x, y) => y[1].fees - x[1].fees)[0];
      const one = by && by[1].fees > a.fees * 0.95 ? CHANNEL[by[0]] : null;
      out.push({ id: 'fees', tone: 'down', label: 'The quiet cost', value: a.fees, unit: 'money', title: `went to ${one ?? 'platform'} fees`, body: `That’s ${fmtPct(a.fees / a.revenue)} of every sale, before you’ve paid for a single product.`, link: { label: 'Check my fee rates', href: '/fees' } });
    }
  }

  // 2. Money slipping away.
  if (fresh && leaks.monthly_total >= 5) {
    const top = leaks.items.find((l) => l.monthly >= 1), fix = top?.fix.split(/, or |\. /)[0].replace(/\.$/, '');
    out.push({ id: 'leaks', tone: 'down', label: 'Slipping away', value: leaks.monthly_total, unit: 'money', title: 'a month is leaking out of your store', body: top ? `The biggest: ${top.title}. ${fix}.` : leaks.headline, link: { label: leaks.count > 1 ? `See all ${leaks.count} leaks` : 'See the fix', href: '/leaks' } });
  }

  // 3. The best seller that needs stock most.
  if (fresh) {
    const rank = [...f.aggBy(from, end, (s) => s.pid).entries()].filter(([id]) => f.active(id)).sort((x, y) => y[1].revenue - x[1].revenue).slice(0, 20).map(([id]) => id);
    const at = (id: number) => (rank[0] === id ? 'It’s your best seller.' : `It’s your #${rank.indexOf(id) + 1} product.`);
    const plans = rank.map((id) => f.fc.get(id)).filter((it) => it?.stock_plan && !it.locked && it.product.stock_known && it.product.fulfilment !== 'dropship').map((it) => it!);
    const gone = plans.filter((it) => it.stock_plan!.status === 'out_of_stock'), soon = plans.filter((it) => it.stock_plan!.status !== 'on_the_way' && it.stock_plan!.stockout_in_days != null && it.stock_plan!.stockout_in_days > 0 && it.stock_plan!.stockout_in_days <= Math.max(14, it.product.lead_time_days + 3));
    const order = (it: (typeof plans)[number]) => (it.stock_plan!.reorder_qty ? ` Order ${fmtNum(it.stock_plan!.reorder_qty)}${it.product.supplier ? ` from ${it.product.supplier}` : ''}.` : '');
    if (soon.length) {
      const it = soon[0], d = it.stock_plan!.stockout_in_days!;
      out.push({ id: 'runout', tone: 'down', label: 'Running out', value: d, unit: 'count', title: `${d === 1 ? 'day' : 'days'} until ${it.product.name} sells out`, body: `${at(it.product.id)} New stock takes ${it.product.lead_time_days} days to arrive.${order(it)}`, link: { label: 'See the order', href: '/orders' } });
    } else if (gone.length) {
      out.push({ id: 'soldout', tone: 'down', label: 'Sold out', value: gone.length, unit: 'count', title: `of your best sellers ${gone.length === 1 ? 'is' : 'are'} sold out`, body: `Customers still want ${gone[0].product.name}.${order(gone[0])}`, link: { label: 'See the orders', href: '/orders' } });
    }
  }

  // 4. What to push.
  const settled = fresh && weeksOfSales >= 3; // a few days say little about what sells
  const pick = costsKnown && settled ? adPicks(f).good[0] : undefined;
  if (pick) {
    out.push({ id: 'ads', tone: 'up', label: 'Worth advertising', value: pick.keeps, unit: 'cents', title: `is what each ${pick.product.name} leaves you`, body: `It sells steadily${pick.product.stock_known ? ' and it’s in stock' : ''}. Pay up to ${m(pick.keeps / 2)} in ads per sale and you still keep half.`, link: { label: 'Try the ad numbers', href: '/calculator' } });
  } else if (settled) {
    const up = f.F.items.filter((it) => !it.locked && it.forecast?.trend === 'rising' && it.forecast.trend_pct >= 0.15 && it.forecast.next_week >= 2).sort((x, y) => (y.next_week_revenue ?? 0) - (x.next_week_revenue ?? 0))[0];
    if (up) out.push({ id: 'rising', tone: 'up', label: 'Taking off', value: up.forecast!.trend_pct, unit: 'percent', title: `more ${up.product.name} sold than 4 weeks ago`, body: 'Push it while people want it: a short video or a better spot in your shop.', link: { label: 'Open the product', href: `/product/${up.product.id}` } });
  }

  // 5. Next week.
  const s = f.F.store, next = s.next_weeks_revenue[0] ?? 0;
  if (fresh && next >= 1 && weeksOfSales >= 4) {
    const lo = s.revenue_band?.lower[0], hi = s.revenue_band?.upper[0];
    out.push({ id: 'next', tone: s.trend === 'declining' ? 'flat' : 'up', label: 'Next week', value: next, unit: 'money', title: f.F.locked_count ? 'in sales expected next week, from your top products' : 'in sales is what we expect next week', body: `About ${plural(Math.round(s.next_weeks_units[0] ?? 0), 'item')}.${lo != null && hi != null && next >= lo && next <= hi ? ` Most likely between ${m(lo)} and ${m(hi)}.` : ''}`, link: { label: 'See the forecast', href: '/forecast' } });
  }

  // Room left? How few products carry the store, then the strongest day.
  const extra: Finding[] = [];
  const by = [...f.aggBy(from, end, (x) => x.pid).values()].map((x) => x.revenue).sort((x, y) => y - x);
  if (by.length >= 6) {
    let n = 0, sum = 0;
    while (sum < a.revenue * 0.5) sum += by[n++];
    if (n <= by.length * 0.3) {
      const best = [...f.aggBy(from, end, (x) => x.pid).entries()].sort((x, y) => y[1].revenue - x[1].revenue)[0][0];
      extra.push({ id: 'stars', tone: 'up', label: 'Your stars', value: sum / a.revenue, unit: 'percent', title: `of your sales come from just ${plural(n, 'product')}`, body: `Out of ${fmtNum(by.length)} that sold. ${f.byId.get(best)!.name} leads. Never let these run out.` });
    }
  }
  if (weeksOfSales >= 6) {
    const days = f.aggBy(end - 56 * DAY, end, (x) => new Date(x.when).getUTCDay()), rows = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, r: days.get(d)?.revenue ?? 0 })).sort((x, y) => y.r - x.r);
    const avg = rows.reduce((n, x) => n + x.r, 0) / 7;
    if (avg > 0 && rows[0].r >= avg * 1.15) extra.push({ id: 'day', tone: 'up', label: 'Your best day', value: rows[0].r / avg - 1, unit: 'percent', title: `more sales on a ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][rows[0].d]} than on an average day`, body: 'Start offers and post new listings the day before.' });
  }
  const last = out[out.length - 1]?.id === 'next' ? out.pop() : undefined;
  while (extra.length && out.length + (last ? 1 : 0) < MOST) out.push(extra.shift()!);
  if (last) out.push(last);
  report.items = out.slice(0, MOST);
  return report;
}
