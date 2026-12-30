/** Reads orders, products and stock from the seller's own WooCommerce shop, with a read-only key they make in it. */
import { base64, call, firstDay, json, problem, type Fetch, type Pulled } from './web';

export interface WooLogin {
  url: string;
  key: string;
  secret: string;
}

export function shopUrl(raw: string): string {
  const v = raw.trim().replace(/^http:\/\//i, 'https://');
  const url = (/^https:\/\//i.test(v) ? v : `https://${v}`).replace(/[?#].*$/, '').replace(/\/(wp-admin|wp-json|wp-login|shop|cart)(\/.*|\.php)?$/i, '').replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i.test(url)) throw problem('Type your shop’s address, for example myshop.com');
  return url;
}

const PAID = new Set(['completed', 'processing', 'on-hold', 'refunded', 'cancelled', 'failed', 'pending']);

export async function pullWoo(login: WooLogin, since: number | null, fetch: Fetch, onProgress: (orders: number) => void = () => {}): Promise<Pulled> {
  const base = shopUrl(login.url), key = login.key.trim(), secret = login.secret.trim();
  if (!/^ck_/.test(key) || !/^cs_/.test(secret)) throw problem('The key starts with ck_ and the secret with cs_. Copy both from WooCommerce.');
  let plain = false, inUrl = false; // two kinds of web hosts need the question asked differently

  async function get<T>(path: string, query: Record<string, string | number>): Promise<T> {
    for (;;) {
      const all: Record<string, string | number> = { ...query, ...(inUrl ? { consumer_key: key, consumer_secret: secret } : {}) };
      const q = Object.entries(all).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
      const url = plain ? `${base}/?rest_route=${encodeURIComponent(`/wc/v3/${path}`)}&${q}` : `${base}/wp-json/wc/v3/${path}?${q}`;
      const res = await call(fetch, url, { headers: { Accept: 'application/json', ...(inUrl ? {} : { Authorization: `Basic ${base64(`${key}:${secret}`)}` }) } });
      const body = json<T & { code?: string; message?: string }>(await res.text());
      if (res.ok && body && typeof body === 'object') return body;
      const code = (body as { code?: string } | null)?.code ?? '';
      if (res.status === 401 || res.status === 403) {
        // Some hosts drop the sign-in header; WooCommerce then also takes the key in the (encrypted) address.
        if (!inUrl) {
          inUrl = true;
          continue;
        }
        if (!body) throw problem('Your shop’s security plugin or host is blocking StockPilot. Allow the WooCommerce REST API there, then try again.');
        throw problem('WooCommerce didn’t accept this key. Make a new one with Read permission and copy both parts.', 'sign-in');
      }
      if (!body && !plain) {
        plain = true;
        continue;
      }
      if (/no_route/.test(code) || !body || res.status === 404) throw problem('We found the website, but no WooCommerce shop there. Check the address.');
      throw problem(`Your shop said: ${(body as { message?: string }).message?.replace(/<[^>]+>/g, '') || `error ${res.status}`}`);
    }
  }

  async function every<T>(path: string, query: Record<string, string | number>, seen: (page: T[]) => void | Promise<void>) {
    for (let page = 1; page <= 500; page++) {
      const got = await get<T[]>(path, { ...query, per_page: 100, page });
      if (!Array.isArray(got)) throw problem('Your shop gave an answer we couldn’t read. Try again in a few minutes.');
      await seen(got);
      if (got.length < 100) return;
    }
  }

  type Item = { name: string; sku: string | null; quantity: number; total: string; product_id: number; variation_id: number };
  type Order = { id: number; number: string; status: string; date_created: string; currency: string; line_items: Item[]; refunds?: { id: number }[] };
  const rows: string[][] = [['Date', 'Order number', 'Status', 'SKU', 'Product', 'Items sold', 'Net sales']];
  const refs: string[] = [];
  let currency = '';
  await every<Order>(
    'orders',
    { status: 'any', orderby: 'date', order: 'asc', _fields: 'id,number,status,date_created,currency,line_items,refunds', ...(since === null ? { after: `${firstDay()}T00:00:00` } : { modified_after: new Date(since).toISOString().slice(0, 19), dates_are_gmt: 'true' }) },
    async (page) => {
      for (const o of page) {
        if (!PAID.has(o.status)) continue; // half-finished checkouts, bin
        refs.push(String(o.number));
        currency = o.currency || currency;
        const back = new Map<string, { qty: number; total: number }>(), id = (i: Item) => `${i.product_id}:${i.variation_id}`;
        if (o.refunds?.length && o.status !== 'refunded') {
          for (const r of await get<{ line_items: Item[] }[]>(`orders/${o.id}/refunds`, { _fields: 'line_items', per_page: 100 })) {
            for (const i of r.line_items ?? []) back.set(id(i), { qty: (back.get(id(i))?.qty ?? 0) + Math.abs(i.quantity), total: (back.get(id(i))?.total ?? 0) + Math.abs(Number(i.total)) });
          }
        }
        for (const i of o.line_items) {
          const off = back.get(id(i));
          const returned = off ? Math.min(i.quantity, off.qty) : 0;
          if (off) off.qty -= returned;
          const qty = i.quantity - returned;
          if (qty <= 0) continue;
          rows.push([o.date_created.replace('T', ' '), String(o.number), o.status === 'pending' ? 'pending payment' : o.status, i.sku ?? '', i.name, String(qty), ((Number(i.total) / i.quantity) * qty).toFixed(2)]);
        }
      }
      onProgress(refs.length);
    },
  );

  type Product = { id: number; name: string; type: string; sku: string; price: string; manage_stock: boolean | 'parent'; stock_quantity: number | null; categories?: { name: string }[]; attributes?: { option?: string }[] };
  const stock: string[][] = [['SKU', 'Product', 'Stock', 'Price', 'Category']], parents: Product[] = [];
  const add = (p: Product, name: string, category: string) =>
    stock.push([p.sku ?? '', name, p.manage_stock === true && p.stock_quantity !== null ? String(Math.max(0, p.stock_quantity)) : '', p.price ?? '', category]);
  await every<Product>('products', { status: 'publish', _fields: 'id,name,type,sku,price,manage_stock,stock_quantity,categories' }, (page) => {
    for (const p of page) {
      if (p.type === 'variable') parents.push(p);
      else if (p.type === 'simple' || p.type === 'subscription') add(p, p.name, p.categories?.[0]?.name ?? '');
    }
  });
  for (const p of parents.slice(0, 1000)) {
    await every<Product>(`products/${p.id}/variations`, { _fields: 'id,sku,price,manage_stock,stock_quantity,attributes' }, (page) => {
      for (const v of page) {
        const options = (v.attributes ?? []).map((a) => a.option).filter(Boolean).join(', ');
        add({ ...v, sku: v.sku === p.sku ? '' : v.sku }, options ? `${p.name} - ${options}` : p.name, p.categories?.[0]?.name ?? '');
      }
    });
  }
  return { tables: [{ sheet: 'Orders', rows }, { sheet: 'Products', rows: stock }], refs, shop: { name: '', currency } };
}
