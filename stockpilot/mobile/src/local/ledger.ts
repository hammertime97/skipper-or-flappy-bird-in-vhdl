/**
 * What the seller did with the advice: supplier orders placed and received (stock follows by itself),
 * and the month-by-month money report, including the costs no sales file knows about (ads, shipping, apps).
 */
import { Engine as E, type LocalProduct, type LocalStore } from './engine';
import { settingsOf } from './settings';

const DAY = 86_400_000;

export interface PurchaseOrder {
  id: number;
  supplier: string;
  placed_at: number;
  /** When the supplier should deliver: placed_at plus the longest delivery time in the order. */
  due_at: number;
  items: { pid: number; qty: number; cost: number }[];
  status: 'open' | 'arrived' | 'cancelled';
  closed_at: number | null;
}

export interface MonthCosts {
  ads: number;
  shipping: number;
  other: number;
}

export interface MonthReport extends MonthCosts {
  /** "2026-11" */
  month: string;
  revenue: number;
  fees: number;
  product_cost: number;
  /** After fees and product cost, before the seller's own costs. */
  gross: number;
  /** What's really left. */
  net: number;
  units: number;
  orders: number;
  channels: { channel: string; revenue: number; profit: number }[];
  /** Units sold with no cost price: the profit looks higher than it is. */
  units_without_cost: number;
  /** The month isn't over yet. */
  so_far: boolean;
  /** The costs are the regular monthly ones from Settings, not typed in for this month. */
  regular: boolean;
}

export const orders = (s: LocalStore): PurchaseOrder[] => (s.orders ??= []);

export function placeOrder(store: LocalStore, supplier: string, items: { id: number; qty: number }[], now: number): PurchaseOrder | null {
  const lines: { p: LocalProduct; qty: number }[] = [];
  for (const it of items) {
    const p = store.products.find((x) => x.id === it.id && x.stage === 'active'), qty = Math.round(it.qty);
    if (p && qty > 0) lines.push({ p, qty });
  }
  if (!lines.length) return null;
  const list = orders(store);
  const o: PurchaseOrder = {
    id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1, supplier, placed_at: now, status: 'open', closed_at: null,
    due_at: now + Math.max(1, ...lines.map((l) => l.p.lead_time_days ?? 7)) * DAY,
    items: lines.map((l) => ({ pid: l.p.id, qty: l.qty, cost: l.p.cost_price })),
  };
  list.push(o);
  for (const l of lines) l.p.incoming_qty = (l.p.incoming_qty ?? 0) + l.qty;
  return o;
}

/** Closes an order. "arrived" adds it to the stock; "cancelled" only takes it off what's expected. */
export function closeOrder(store: LocalStore, id: number, how: 'arrived' | 'cancelled', now: number): boolean {
  const o = orders(store).find((x) => x.id === id && x.status === 'open');
  if (!o) return false;
  for (const it of o.items) {
    const p = store.products.find((x) => x.id === it.pid);
    if (!p) continue;
    p.incoming_qty = Math.max(0, (p.incoming_qty ?? 0) - it.qty);
    if (how === 'arrived') {
      p.stock_qty = (p.stock_known ? p.stock_qty : 0) + it.qty;
      p.stock_known = true;
      p.counted_at ??= now;
    }
  }
  o.status = how;
  o.closed_at = now;
  return true;
}

/** Stock booked in by hand on the product page: take it off the open orders too, so it isn't counted twice. */
export function receiveByHand(store: LocalStore, pid: number, qty: number, now: number) {
  let left = qty;
  for (const o of orders(store)) {
    if (o.status !== 'open') continue;
    for (const it of o.items) {
      if (it.pid !== pid || left <= 0) continue;
      const take = Math.min(left, it.qty);
      it.qty -= take;
      left -= take;
    }
    o.items = o.items.filter((it) => it.qty > 0);
    if (!o.items.length) {
      o.status = 'arrived';
      o.closed_at = now;
    }
  }
}

const NO_COSTS: MonthCosts = { ads: 0, shipping: 0, other: 0 };
const monthKey = (t: number) => new Date(t).toISOString().slice(0, 7);

/** One row per month with sales or costs, newest first (at most `months`). Uses today's cost price for past sales. */
export function moneyReport(store: LocalStore, now: number, months = 13): MonthReport[] {
  const fees = E.feeTable(store.user.fees), byId = new Map(store.products.map((p) => [p.id, p]));
  const out = new Map<string, MonthReport & { _o: Set<string>; _c: Map<string, { revenue: number; profit: number }> }>();
  const { monthly, monthlyFrom } = settingsOf(store), any = monthly.ads + monthly.shipping + monthly.other > 0;
  const row = (m: string) => {
    let r = out.get(m);
    if (!r) {
      const regular = !store.costs?.[m] && any && m >= monthlyFrom, c = store.costs?.[m] ?? (regular ? monthly : NO_COSTS);
      out.set(m, (r = {
        month: m, revenue: 0, fees: 0, product_cost: 0, gross: 0, net: 0, units: 0, orders: 0, channels: [], units_without_cost: 0,
        so_far: m === monthKey(now), regular, ads: c.ads, shipping: c.shipping, other: c.other, _o: new Set(), _c: new Map(),
      }));
    }
    return r;
  };
  const d = new Date(now), oldest = monthKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months + 1, 1));
  row(monthKey(now));
  store.sales.forEach((s, i) => {
    const m = monthKey(s.when), p = byId.get(s.pid);
    if (s.when >= now || m < oldest || !p) return;
    const r = row(m), rev = s.qty * s.price, key = E.channelKey(s.channel), f = fees[key], fee = f ? (rev * f.pct) / 100 + f.fixed : 0, cost = s.qty * p.cost_price;
    r.revenue += rev;
    r.fees += fee;
    r.product_cost += cost;
    r.units += s.qty;
    if (p.cost_price <= 0) r.units_without_cost += s.qty;
    r._o.add(s.order || `line-${i}`);
    const c = r._c.get(key) ?? { revenue: 0, profit: 0 };
    c.revenue += rev;
    c.profit += rev - fee - cost;
    r._c.set(key, c);
  });
  for (const m of Object.keys(store.costs ?? {})) if (m >= oldest && m <= monthKey(now)) row(m);
  return [...out.values()].sort((a, b) => b.month.localeCompare(a.month)).map(({ _o, _c, ...r }) => {
    const gross = r.revenue - r.fees - r.product_cost;
    return {
      ...r, orders: _o.size, gross, net: gross - r.ads - r.shipping - r.other,
      channels: [..._c].map(([channel, v]) => ({ channel, ...v })).sort((a, b) => b.revenue - a.revenue),
    };
  });
}

export function setMonthCosts(store: LocalStore, month: string, c: MonthCosts) {
  const clean = { ads: Math.max(0, c.ads || 0), shipping: Math.max(0, c.shipping || 0), other: Math.max(0, c.other || 0) };
  const all = (store.costs ??= {});
  const { monthly } = settingsOf(store);
  // With regular monthly costs, a month set to nothing has to be remembered as nothing.
  if (clean.ads || clean.shipping || clean.other || monthly.ads || monthly.shipping || monthly.other) all[month] = clean;
  else delete all[month];
}

export interface GoalProgress {
  goal: number;
  /** What's left this month so far. */
  net: number;
  /** Where the month ends if it goes on like this. Null in the first days, when it would be a guess. */
  pace: number | null;
  days_left: number;
  /** What each remaining day has to bring to get there. */
  per_day: number;
}

/** This month against the seller's own goal; null without one. */
export function goalProgress(store: LocalStore, now: number): GoalProgress | null {
  const { goal } = settingsOf(store);
  if (!goal) return null;
  const r = moneyReport(store, now, 1)[0], d = new Date(now);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), gone = (now - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)) / DAY;
  const left = days - d.getUTCDate() + 1; // today still counts
  // Sales grow with the days; ads, shipping and other costs are totals for the month.
  const costs = r.ads + r.shipping + r.other;
  return { goal, net: r.net, pace: gone >= 4 ? (r.gross / gone) * days - costs : null, days_left: left, per_day: Math.max(0, goal - r.net) / left };
}
