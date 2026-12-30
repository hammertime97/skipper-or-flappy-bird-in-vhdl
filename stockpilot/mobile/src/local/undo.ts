/** "Undo last import": what an import changed, so exactly that can be taken back, even days later. */
import type { LocalProduct, LocalStore } from './engine';

const FIELDS = ['name', 'category', 'cost_price', 'sell_price', 'stock_qty', 'stock_known', 'counted_at', 'supplier', 'lead_time_days'] as const;
type Fields = Partial<Pick<LocalProduct, (typeof FIELDS)[number]>>;

export interface LastImport {
  at: number;
  file: string;
  /** Where its sales start in the list, and how many there are. */
  from: number;
  count: number;
  keys: string[];
  created: number[];
  changed: { id: number; before: Fields; after: Fields }[];
}

const pick = (p: LocalProduct): Fields => Object.fromEntries(FIELDS.map((f) => [f, p[f]]));

export function beforeImport(s: LocalStore) {
  return { sales: s.sales.length, keys: new Set(s.keys), products: new Map(s.products.map((p) => [p.id, pick(p)])) };
}

export function rememberImport(s: LocalStore, was: ReturnType<typeof beforeImport>, file: string, now: number) {
  const changed: LastImport['changed'] = [], created: number[] = [];
  for (const p of s.products) {
    const before = was.products.get(p.id), after = pick(p);
    if (!before) created.push(p.id);
    else {
      const diff = FIELDS.filter((f) => before[f] !== after[f]);
      if (diff.length) changed.push({ id: p.id, before: Object.fromEntries(diff.map((f) => [f, before[f] ?? null])), after: Object.fromEntries(diff.map((f) => [f, after[f]])) });
    }
  }
  const count = s.sales.length - was.sales;
  // A file that added nothing leaves the import before it as the one to undo.
  if (!count && !created.length && !changed.length) return;
  s.lastImport = { at: now, file, from: was.sales, count, keys: [...s.keys].filter((k) => !was.keys.has(k)), created, changed };
}

/** Takes the last import back (`src`: the linked sheet it came from). What the seller changed since then stays. */
export function undoImport(s: LocalStore): { sales: number; products: number; src?: string } | null {
  const u = s.lastImport;
  if (!u) return null;
  const out = s.sales.splice(u.from, u.count);
  for (const k of u.keys) s.keys.delete(k);
  for (const { id, before, after } of u.changed) {
    const p = s.products.find((x) => x.id === id);
    if (!p) continue;
    const recounted = (p.counted_at ?? null) !== ((('counted_at' in after ? after.counted_at : p.counted_at) as number | undefined) ?? null);
    for (const f of FIELDS) {
      if (!(f in before) || f === 'counted_at') continue;
      if (p[f] === after[f]) Object.assign(p, { [f]: before[f] });
      // Stock moved since (a sale, a delivery): take back only what the import did to it.
      else if (f === 'stock_qty' && !recounted) p.stock_qty = Math.max(0, p.stock_qty + (before.stock_qty as number) - (after.stock_qty as number));
    }
    if ('counted_at' in before && !recounted) p.counted_at = before.counted_at ?? undefined;
  }
  // Products it made go too, unless they have been used since.
  const used = new Set([...s.sales.map((x) => x.pid), ...(s.orders ?? []).flatMap((o) => o.items.map((it) => it.pid))]);
  const gone = new Set(u.created.filter((id) => !used.has(id)));
  s.products = s.products.filter((p) => !gone.has(p.id));
  s.lastImport = null;
  return { sales: u.count, products: gone.size, src: out[0]?.src };
}
