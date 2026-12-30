/** Keeping connected shops and linked sheets in step: their newest version replaces what they sent before. */
import { ENGINE_CONFIG as CFG, type Extracted, type LocalSale, type LocalStore } from './engine';

/** Takes sales out, puts back the stock they used, and forgets their import keys so they can come in again. */
export function removeSales(s: LocalStore, gone: (x: LocalSale) => boolean): number {
  const u = s.lastImport, kept: LocalSale[] = [];
  let removed = 0, below = 0, within = 0;
  const back = new Map<number, number>();
  s.sales.forEach((x, i) => {
    if (!gone(x)) return void kept.push(x);
    removed++;
    if (x.took) back.set(x.pid, (back.get(x.pid) ?? 0) + x.took);
    if (x.key) s.keys.delete(x.key);
    if (u && i < u.from) below++;
    else if (u && i < u.from + u.count) within++;
  });
  if (!removed) return 0;
  s.sales = kept;
  if (u) {
    u.from -= below;
    u.count -= within;
  }
  if (back.size) for (const p of s.products) if (p.stock_known && back.has(p.id)) p.stock_qty += back.get(p.id)!;
  return removed;
}

const byHand = (x: LocalSale) => (x.order ?? '').startsWith('manual-');

/** Takes out every sale of these orders from one platform, whether a file or the connection brought it. */
export function removeOrders(s: LocalStore, platform: string, refs: Set<string>): number {
  if (!refs.size) return 0;
  const name = (CFG.platform_names[platform] ?? platform).toLowerCase();
  // Shopify files used to come in under their "Source" column.
  const mine = (x: LocalSale) => !byHand(x) && refs.has(x.order) && (x.channel === name || (platform === 'shopify' && /^(web|pos|shopify.*|\d+)$/.test(x.channel)));
  const removed = removeSales(s, mine);
  if (removed) {
    for (const k of s.keys) {
      const [p, ref] = k.split('|');
      if (p === platform && refs.has(ref)) s.keys.delete(k);
    }
  }
  return removed;
}

/** Orders a connection looks after: a file with the same orders must not add them a second time. */
export const orderMark = (platform: string, ref: string) => `@${platform}|${ref}`;

export function skipLookedAfter(s: LocalStore, platform: string, x: Extracted): number {
  const n = x.orders.length;
  x.orders = x.orders.filter((o) => !o.order_ref || !s.keys.has(orderMark(platform, o.order_ref)));
  return n - x.orders.length;
}

/** A linked sheet says "12 in stock" every time it's read. Only a number that changed there may change the count here. */
export function onlyChanges(s: LocalStore, src: string, xs: Extracted[]) {
  const had = s.sheets?.[src] ?? {}, now: Record<string, string> = {};
  for (const x of xs) {
    x.stock = x.stock.filter((r) => {
      now[r.key] = JSON.stringify([r.stock, r.cost, r.price]);
      return had[r.key] !== now[r.key];
    });
  }
  (s.sheets ??= {})[src] = now;
}
