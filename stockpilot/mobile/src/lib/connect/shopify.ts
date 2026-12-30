/**
 * Reads orders, products and stock from the seller's own Shopify store (Admin API, GraphQL).
 * The seller makes an app in their Shopify Dev Dashboard and pastes its Client ID and secret; a store with an
 * older custom app can paste its "shpat_" access token instead.
 */
import { call, clock, firstDay, json, problem, type Fetch, type Pulled } from './web';

const VERSION = '2026-07';
export const SCOPES = 'read_orders,read_all_orders,read_products,read_inventory';

export interface ShopifyLogin {
  shop: string;
  clientId?: string;
  secret: string;
}

/** "my-shop", "my-shop.myshopify.com" or the admin's address all mean the same store. */
export function shopHost(raw: string): string {
  const v = raw.trim().toLowerCase().replace(/^https?:\/\//, '');
  const admin = v.match(/^admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/);
  const name = admin?.[1] ?? v.match(/^([a-z0-9][a-z0-9-]*)\.myshopify\.com/)?.[1] ?? v.match(/^([a-z0-9][a-z0-9-]*)$/)?.[1];
  if (!name) throw problem('Use the address that ends in .myshopify.com. In Shopify it’s under Settings → Domains.');
  return `${name}.myshopify.com`;
}

type Errors = { message: string; extensions?: { code?: string } }[];
interface Reply<T> {
  data?: T | null;
  errors?: Errors | string;
  extensions?: { cost?: { requestedQueryCost?: number; throttleStatus?: { currentlyAvailable: number; restoreRate: number } } };
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function token(host: string, login: ShopifyLogin, fetch: Fetch): Promise<string> {
  const secret = login.secret.trim();
  if (/^shp(at|ca|pa)_/.test(secret)) return secret;
  if (!login.clientId?.trim()) throw problem('Paste the Client ID too. It’s right above the secret.');
  const res = await call(fetch, `https://${host}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: `grant_type=client_credentials&client_id=${encodeURIComponent(login.clientId.trim())}&client_secret=${encodeURIComponent(secret)}`,
  });
  const text = await res.text(), got = json<{ access_token?: string; error?: string; error_description?: string }>(text);
  if (got?.access_token) return got.access_token;
  if (res.status === 404) throw problem(`Shopify has no store called ${host}. Check the address.`);
  if (/shop_not_permitted|not_permitted|app_not_installed/.test(text)) throw problem('The app isn’t installed on this store yet. In the Dev Dashboard, open the app and tap Install. App and store must be in the same Shopify account.');
  throw problem('Shopify didn’t accept the Client ID and secret. Copy both again, without spaces.');
}

export async function pullShopify(login: ShopifyLogin, since: number | null, fetch: Fetch, onProgress: (orders: number) => void = () => {}): Promise<Pulled> {
  const host = shopHost(login.shop), key = await token(host, login, fetch);

  /** One question to Shopify, waiting whenever it says we're going too fast. */
  async function ask<T>(query: string, variables: Record<string, unknown> = {}): Promise<{ data: T; cost: number }> {
    for (let n = 1; ; n++) {
      const res = await call(fetch, `https://${host}/admin/api/${VERSION}/graphql.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Shopify-Access-Token': key },
        body: JSON.stringify({ query, variables }),
      });
      if (res.status === 401) throw problem('Shopify didn’t accept the key. Make a new one and connect again.', 'sign-in');
      if (res.status === 402 || res.status === 423) throw problem('Shopify has paused this store, so its orders can’t be read right now.');
      if (res.status === 404) throw problem(`Shopify has no store called ${host}. Check the address.`);
      const got = json<Reply<T>>(await res.text());
      if (!got) throw problem('Shopify gave an answer we couldn’t read. Try again in a few minutes.');
      const errors = Array.isArray(got.errors) ? got.errors : got.errors ? [{ message: got.errors }] : [];
      const cost = got.extensions?.cost, status = cost?.throttleStatus;
      if (errors.some((e) => e.extensions?.code === 'THROTTLED') && n < 12) {
        await wait(status ? Math.min(15_000, Math.max(1000, (((cost?.requestedQueryCost ?? 500) - status.currentlyAvailable) / (status.restoreRate || 50)) * 1000)) : 2000);
        continue;
      }
      if (errors.some((e) => e.extensions?.code === 'MAX_COST_EXCEEDED')) throw Object.assign(problem('Shopify sent too much at once.'), { tooBig: true });
      const denied = errors.find((e) => e.extensions?.code === 'ACCESS_DENIED' || /access denied/i.test(e.message));
      if (denied && !(got.data && Object.values(got.data).every((v) => v !== null))) {
        throw problem(`The app isn’t allowed to read your ${/order/i.test(denied.message) ? 'orders' : 'products'}. In the Dev Dashboard, add the scopes ${SCOPES}, release the new version and accept it in your store.`, 'scopes');
      }
      if (!got.data) throw Object.assign(problem(`Shopify said: ${errors[0]?.message ?? 'something went wrong'}`), { unknownField: errors.some((e) => /doesn't exist on type/i.test(e.message)) });
      return { data: got.data, cost: cost?.requestedQueryCost ?? 0 };
    }
  }

  const about = (await ask<{ shop: { name: string; currencyCode: string; timezoneOffsetMinutes: number } }>('{ shop { name currencyCode timezoneOffsetMinutes } }')).data.shop;
  // Shopify stores times in UTC; its admin and its files show the shop's own clock.
  const local = (t: string) => clock(Date.parse(t) + about.timezoneOffsetMinutes * 60_000);

  type Page<N> = { nodes: N[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
  type Money = { shopMoney: { amount: string } } | null;
  type Line = { name: string; sku: string | null; currentQuantity: number; price: Money };
  type Order = { id: string; name: string; createdAt: string; cancelledAt: string | null; test: boolean; displayFinancialStatus: string | null; lineItems: Page<Line> };

  let priceField = 'discountedUnitPriceAfterAllDiscountsSet'; // what the buyer really paid for one
  const lines = () => `nodes { name sku currentQuantity price: ${priceField} { shopMoney { amount } } } pageInfo { hasNextPage endCursor }`;
  const rows: string[][] = [['Name', 'Created at', 'Cancelled at', 'Financial Status', 'Lineitem name', 'Lineitem sku', 'Lineitem quantity', 'Lineitem price']];
  const refs: string[] = [];
  const filter = since === null ? `created_at:>='${firstDay()}'` : `updated_at:>='${new Date(since).toISOString()}'`;
  let after: string | null = null, size = 20;
  for (;;) {
    let got: { data: { orders: Page<Order> }; cost: number };
    try {
      got = await ask<{ orders: Page<Order> }>(
        `query Orders($after: String, $q: String) { orders(first: ${size}, after: $after, query: $q, sortKey: UPDATED_AT) { nodes { id name createdAt cancelledAt test displayFinancialStatus lineItems(first: 8) { ${lines()} } } pageInfo { hasNextPage endCursor } } }`,
        { after, q: filter },
      );
    } catch (e) {
      if ((e as { tooBig?: boolean }).tooBig && size > 1) {
        size = Math.max(1, Math.floor(size / 2));
        continue;
      }
      if ((e as { unknownField?: boolean }).unknownField && priceField !== 'originalUnitPriceSet') {
        priceField = 'originalUnitPriceSet';
        continue;
      }
      throw e;
    }
    const page = got.data.orders;
    for (const o of page.nodes) {
      refs.push(o.name);
      if (o.test) continue;
      const items = [...o.lineItems.nodes];
      let more = o.lineItems.pageInfo;
      while (more.hasNextPage) {
        const rest: { order: { lineItems: Page<Line> } | null } = (await ask<{ order: { lineItems: Page<Line> } | null }>(`query Lines($id: ID!, $after: String) { order(id: $id) { lineItems(first: 50, after: $after) { ${lines()} } } }`, { id: o.id, after: more.endCursor })).data;
        if (!rest.order) break;
        items.push(...rest.order.lineItems.nodes);
        more = rest.order.lineItems.pageInfo;
      }
      for (const it of items) {
        if (it.currentQuantity <= 0) continue; // taken off the order or refunded
        rows.push([o.name, local(o.createdAt), o.cancelledAt ? local(o.cancelledAt) : '', (o.displayFinancialStatus ?? '').toLowerCase(), it.name, it.sku ?? '', String(it.currentQuantity), it.price?.shopMoney.amount ?? '']);
      }
    }
    onProgress(refs.length);
    if (!page.pageInfo.hasNextPage || !page.nodes.length) break;
    after = page.pageInfo.endCursor;
    if (got.cost && got.cost < 400 && size < 100) size = Math.min(100, size * 2);
  }

  type Variant = {
    sku: string | null; title: string; price: string; inventoryQuantity: number | null;
    inventoryItem: { tracked: boolean; unitCost: { amount: string } | null } | null; product: { title: string; productType: string; vendor: string; handle: string };
  };
  const stock: string[][] = [['Handle', 'Title', 'Vendor', 'Type', 'Variant SKU', 'Variant Inventory Qty', 'Variant Price', 'Cost per item']];
  after = null;
  let variants = 50;
  for (;;) {
    let page: Page<Variant>;
    try {
      page = (await ask<{ productVariants: Page<Variant> }>(
        `query Products($after: String) { productVariants(first: ${variants}, after: $after, query: "product_status:active") { nodes { sku title price inventoryQuantity inventoryItem { tracked unitCost { amount } } product { title productType vendor handle } } pageInfo { hasNextPage endCursor } } }`,
        { after },
      )).data.productVariants;
    } catch (e) {
      if (!(e as { tooBig?: boolean }).tooBig || variants === 1) throw e;
      variants = Math.max(1, Math.floor(variants / 2));
      continue;
    }
    for (const v of page.nodes) {
      const name = v.title && v.title !== 'Default Title' ? `${v.product.title} - ${v.title}` : v.product.title;
      const known = v.inventoryItem?.tracked && v.inventoryQuantity !== null;
      stock.push([v.product.handle, name, v.product.vendor, v.product.productType, v.sku ?? '', known ? String(Math.max(0, v.inventoryQuantity!)) : '', v.price, v.inventoryItem?.unitCost?.amount ?? '']);
    }
    if (!page.pageInfo.hasNextPage || stock.length > 5000) break;
    after = page.pageInfo.endCursor;
  }
  return { tables: [{ sheet: 'Orders', rows }, { sheet: 'Products', rows: stock }], refs, shop: { name: about.name, currency: about.currencyCode } };
}
