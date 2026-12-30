/**
 * Connects the app's own data code to simulated Shopify and WooCommerce shops and linked sheets.
 *   npm run test:import
 */
import { createRequire } from 'node:module';

const { setLocalApi, api } = await import('../../src/lib/api.ts');
const { startLocal } = await import('../../src/local/api.ts');
const C = await import('../../src/lib/connect/index.ts');
const { fileUrl } = await import('../../src/lib/connect/link.ts');
const { shopHost } = await import('../../src/lib/connect/shopify.ts');
const { shopUrl } = await import('../../src/lib/connect/woo.ts');
const { book, bytes, csv } = createRequire(import.meta.url)('./files.cjs');

const DAY = 86_400_000;
let bad = 0, n = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    bad++;
    console.log(`✗ ${what}\n    got    ${JSON.stringify(got)}\n    wanted ${JSON.stringify(want)}`);
  }
};
const fails = async (what: string, f: () => Promise<unknown>, says: RegExp) => {
  n++;
  const e = await f().then(() => null, (x: Error) => x);
  if (!e || !says.test(e.message)) {
    bad++;
    console.log(`✗ ${what}: ${e ? e.message : 'no error'}`);
  }
};
const fresh = async () => {
  await C.disconnectAll();
  localStorage.removeItem('stockpilot.local');
  const h = await startLocal();
  setLocalApi(h.api);
  return h;
};
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { status, ok: status >= 200 && status < 300, headers: { get: (k: string) => headers[k.toLowerCase()] ?? null }, text: async () => text, arrayBuffer: async () => (body instanceof ArrayBuffer ? body : bytes(text)) };
};
const g = globalThis as unknown as { shopFetch: (url: string, init?: any) => Promise<unknown> };
const totals = async () => {
  const s = await api.allSales();
  return { lines: s.length, units: s.reduce((t, x) => t + x.quantity, 0), revenue: Math.round(s.reduce((t, x) => t + x.quantity * x.unit_price, 0) * 100) / 100 };
};

// ------------------------------------------------------------------ Shopify
type L = { name: string; sku: string; q: number; left: number; price: number };
type O = { name: string; at: number; updated: number; cancelled?: number; status: string; test?: boolean; lines: L[] };
const now = Date.now();
const orders: O[] = Array.from({ length: 130 }, (_, i) => ({
  name: `#${1001 + i}`, at: now - (130 - i) * 0.9 * DAY - 3_600_000, updated: now - (130 - i) * 0.9 * DAY, status: 'PAID',
  lines: [{ name: i % 2 ? 'Mug - Blue' : 'Lamp', sku: i % 2 ? 'MUG-B' : '', q: 1 + (i % 3), left: 1 + (i % 3), price: i % 2 ? 12.5 : 40 }],
}));
orders[5].lines = Array.from({ length: 23 }, (_, i) => ({ name: `Part ${i}`, sku: `P${i}`, q: 1, left: 1, price: 1 })); // more lines than one page
orders[6].status = 'REFUNDED';
orders[7].cancelled = now - DAY;
orders[8].test = true;
let variants = [{ title: 'Mug', v: 'Blue', sku: 'MUG-B', price: '12.50', qty: 17, tracked: true, cost: '4.10' }, { title: 'Lamp', v: 'Default Title', sku: '', price: '40.00', qty: -2, tracked: true, cost: null }, { title: 'E-book', v: 'Default Title', sku: 'EB', price: '9.00', qty: 0, tracked: false, cost: null }];
let calls = 0, throttled = 0, maxCost = 900, oldField = false, denied = false;
const line = (l: L) => ({ name: l.name, sku: l.sku || null, currentQuantity: l.left, price: { shopMoney: { amount: String(l.price) } } });
const shopify = async (url: string, init: any) => {
  calls++;
  const u = new URL(url);
  if (u.host !== 'my-shop.myshopify.com') return reply(404, 'Not Found');
  if (u.pathname === '/admin/oauth/access_token') {
    const p = new URLSearchParams(init.body);
    if (p.get('client_id') === 'other') return reply(400, { error: 'shop_not_permitted' });
    return p.get('client_secret') === 'good' && p.get('grant_type') === 'client_credentials' ? reply(200, { access_token: 'shpca_x', scope: '', expires_in: 86399 }) : reply(400, { error: 'invalid_client' });
  }
  if (init.headers['X-Shopify-Access-Token'] !== 'shpca_x') return reply(401, { errors: 'Invalid API key or access token' });
  const { query, variables } = JSON.parse(init.body);
  if (calls % 9 === 0) { throttled++; return reply(200, { errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }], extensions: { cost: { requestedQueryCost: 500, throttleStatus: { currentlyAvailable: 495, restoreRate: 50 } } } }); }
  if (/shop \{/.test(query)) return reply(200, { data: { shop: { name: 'My Shop', currencyCode: 'EUR', timezoneOffsetMinutes: 120 } } });
  if (oldField && /AfterAllDiscounts/.test(query)) return reply(200, { errors: [{ message: "Field 'discountedUnitPriceAfterAllDiscountsSet' doesn't exist on type 'LineItem'" }] });
  if (denied && /orders\(/.test(query)) return reply(200, { data: { orders: null }, errors: [{ message: 'Access denied for orders field.', extensions: { code: 'ACCESS_DENIED' } }] });
  const first = Number(query.match(/first: (\d+)/)[1]), from = Number(variables.after ?? 0);
  if (/order\(id/.test(query)) {
    const o = orders.find((x) => x.name === variables.id)!;
    return reply(200, { data: { order: { lineItems: { nodes: o.lines.slice(from, from + first).map(line), pageInfo: { hasNextPage: from + first < o.lines.length, endCursor: String(from + first) } } } } });
  }
  if (/orders\(/.test(query)) {
    const cost = first * 27;
    if (cost > maxCost) return reply(200, { errors: [{ message: 'too much', extensions: { code: 'MAX_COST_EXCEEDED' } }] });
    const [, field, t] = variables.q.match(/(\w+):>='([^']+)'/);
    const all = orders.filter((o) => (field === 'updated_at' ? o.updated : o.at) >= Date.parse(t)).sort((a, b) => a.updated - b.updated), page = all.slice(from, from + first);
    return reply(200, {
      data: { orders: { nodes: page.map((o) => ({ id: o.name, name: o.name, createdAt: new Date(o.at).toISOString(), cancelledAt: o.cancelled ? new Date(o.cancelled).toISOString() : null, test: !!o.test, displayFinancialStatus: o.status, lineItems: { nodes: o.lines.slice(0, 8).map(line), pageInfo: { hasNextPage: o.lines.length > 8, endCursor: '8' } } })), pageInfo: { hasNextPage: from + first < all.length, endCursor: String(from + first) } } },
      extensions: { cost: { requestedQueryCost: cost, throttleStatus: { currentlyAvailable: 1500, restoreRate: 100 } } },
    });
  }
  return reply(200, { data: { productVariants: { nodes: variants.map((v) => ({ sku: v.sku || null, title: v.v, price: v.price, inventoryQuantity: v.qty, inventoryItem: { tracked: v.tracked, unitCost: v.cost ? { amount: v.cost } : null }, product: { title: v.title, productType: 'Home', vendor: 'Acme', handle: v.title.toLowerCase() } })), pageInfo: { hasNextPage: false, endCursor: null } } } });
};
const counts = () => {
  const live = orders.filter((o) => o.status !== 'REFUNDED' && !o.cancelled && !o.test).flatMap((o) => o.lines).filter((l) => l.left > 0);
  return { lines: live.length, units: live.reduce((t, l) => t + l.left, 0), revenue: Math.round(live.reduce((t, l) => t + l.left * l.price, 0) * 100) / 100 };
};

{
  g.shopFetch = shopify;
  await fresh();
  await api.seedDemo('ebay');
  eq('a demo store knows it is one', (await api.me()).demo, true);
  const { result } = await C.connectShop({ shopify: { shop: 'https://admin.shopify.com/store/my-shop/orders', clientId: 'id', secret: ' good ' } });
  eq('Shopify: the demo makes way', [result.cleared, (await api.me()).demo], [true, false]);
  eq('Shopify: every paid order, no refunded, cancelled or test ones', await totals(), counts());
  eq('Shopify: name and currency', [(await api.me()).store_name, (await api.me()).currency], ['My Shop', 'EUR']);
  eq('Shopify: it was slowed down and carried on', throttled > 0, true);
  const mug = (await api.products('mug'))[0];
  eq('Shopify: stock, cost, supplier', [mug.sku, mug.name, mug.stock_qty, mug.cost_price, mug.sell_price, mug.supplier, mug.stock_known], ['MUG-B', 'Mug - Blue', 17, 4.1, 12.5, 'Acme', true]);
  const products = await api.products();
  eq('Shopify: orders and products meet (no doubles)', [products.length, products.filter((p) => p.name === 'Lamp').length], [26, 1]);
  eq('Shopify: below zero shows 0, not counted is unknown', [products.find((p) => p.name === 'Lamp')!.stock_qty, products.find((p) => p.sku === 'EB')!.stock_known], [0, false]);

  // Later: a new order, one cancelled, one partly refunded, stock moved.
  const c = (await C.connections())[0];
  orders.push({ name: '#2001', at: Date.now() - 60_000, updated: Date.now(), status: 'PAID', lines: [{ name: 'Mug - Blue', sku: 'MUG-B', q: 3, left: 3, price: 12.5 }] });
  Object.assign(orders[100], { cancelled: Date.now(), updated: Date.now() });
  orders[101].lines[0].q = orders[101].lines[0].left = 3;
  orders[101].updated = Date.now();
  orders[101].lines[0].left = 1;
  orders[101].status = 'PARTIALLY_REFUNDED';
  variants[0].qty = 14;
  calls = 0;
  await C.updateNow(c);
  eq('Shopify update: new, cancelled and partly refunded orders', await totals(), counts());
  eq('Shopify update: only asks for what changed', calls < 8, true);
  eq('Shopify update: stock is the shop’s, not counted down twice', (await api.products('mug'))[0].stock_qty, 14);
  await C.updateNow((await C.connections())[0]);
  eq('Shopify update twice: nothing doubles', await totals(), counts());

  // The same orders as a file: already there.
  const file = csv(['Name', 'Created at', 'Financial Status', 'Lineitem name', 'Lineitem sku', 'Lineitem quantity', 'Lineitem price', 'Source'], orders.slice(20, 60).flatMap((o) => o.lines.map((l) => [o.name, `${new Date(o.at + 7_200_000).toISOString().slice(0, 19).replace('T', ' ')} +0200`, 'paid', l.name, l.sku, l.q, l.price, 'web'])));
  const p = await api.uploadFile({ uri: '', name: 'orders_export.csv', file: new Blob([file]) as never });
  await api.confirmImport(p.job_id);
  eq('Shopify file after connecting: nothing doubles', await totals(), counts());

  // The demo store, or an older backup, in place of the shop: the shop's whole history must come back.
  const old = await api.backup();
  await api.seedDemo();
  await C.startOver();
  await C.updateAll();
  eq('Demo loaded on purpose: opening the app leaves it alone', (await api.me()).demo, true);
  await C.updateNow((await C.connections())[0]);
  eq('Shopify after the demo store: everything is back', [await totals(), !!(await api.me()).demo], [counts(), false]);
  await api.restore(old);
  await C.startOver();
  await C.updateAll();
  eq('Shopify after restoring a backup: complete, nothing doubles', await totals(), counts());

  await fails('Shopify: wrong secret', () => C.connectShop({ shopify: { shop: 'my-shop', clientId: 'id', secret: 'bad' } }), /didn’t accept/);
  await fails('Shopify: app not installed', () => C.connectShop({ shopify: { shop: 'my-shop', clientId: 'other', secret: 'good' } }), /isn’t installed/);
  await fails('Shopify: wrong shop', () => C.connectShop({ shopify: { shop: 'nope', clientId: 'id', secret: 'good' } }), /no store called/);
  await fails('Shopify: old token refused', () => C.connectShop({ shopify: { shop: 'my-shop', secret: 'shpat_old' } }), /didn’t accept/);
  denied = true;
  await fails('Shopify: missing permission', () => C.connectShop({ shopify: { shop: 'my-shop', clientId: 'id', secret: 'good' } }), /isn’t allowed to read your orders/);
  denied = false;
  eq('Shopify: failed attempts change nothing', [await totals(), (await C.connections()).length], [counts(), 1]);
}
{
  // File first, then connect; a strict shop; an API without the newest price field.
  await fresh();
  const file = csv(['Name', 'Created at', 'Financial Status', 'Lineitem name', 'Lineitem sku', 'Lineitem quantity', 'Lineitem price', 'Source'], orders.slice(20, 60).flatMap((o) => o.lines.map((l) => [o.name, `${new Date(o.at + 7_200_000).toISOString().slice(0, 19).replace('T', ' ')} +0200`, 'paid', l.name, l.sku, l.q, l.price, 'web'])));
  const p = await api.uploadFile({ uri: '', name: 'orders_export.csv', file: new Blob([file]) as never });
  await api.confirmImport(p.job_id);
  maxCost = 100;
  oldField = true;
  await C.connectShop({ shopify: { shop: 'my-shop.myshopify.com', clientId: 'id', secret: 'good' } });
  eq('Shopify after a file: nothing doubles', await totals(), counts());
  eq('Undo takes back nothing from the shop', [(await api.undoImport()).sales, await totals()], [0, counts()]);
}

// ------------------------------------------------------------------ WooCommerce
{
  const woo = Array.from({ length: 205 }, (_, i) => ({
    id: 10 + i, number: String(500 + i), status: i % 50 === 3 ? 'cancelled' : i % 50 === 4 ? 'checkout-draft' : 'completed', at: now - (205 - i) * 0.4 * DAY, mod: now - (205 - i) * 0.4 * DAY, currency: 'GBP', refunds: [] as any[],
    items: [{ name: i % 2 ? 'Tee - Red, L' : 'Café Cup', sku: i % 2 ? 'TEE-RL' : '', quantity: 2, total: i % 2 ? '30.00' : '9.99', product_id: i % 2 ? 7 : 8, variation_id: i % 2 ? 71 : 0 }],
  }));
  let strip = false, plainOnly = false, cup = 9;
  g.shopFetch = async (url: string, init: any) => {
    const u = new URL(url);
    if (u.host !== 'shop.example.com') throw new TypeError('Network request failed');
    const plain = u.searchParams.get('rest_route'), path = (plain ?? u.pathname.replace('/wp-json', '')).replace('/wc/v3/', '');
    if (plainOnly && !plain) return reply(404, '<html>not found</html>');
    const auth = init.headers.Authorization === `Basic ${Buffer.from('ck_1:cs_1').toString('base64')}` && !strip, q = u.searchParams.get('consumer_key') === 'ck_1' && u.searchParams.get('consumer_secret') === 'cs_1';
    if (!auth && !q) return reply(401, { code: 'woocommerce_rest_cannot_view', message: 'Sorry, you cannot list resources.' });
    const page = Number(u.searchParams.get('page') ?? 1), cut = (a: any[]) => a.slice((page - 1) * 100, page * 100);
    if (path === 'orders') {
      const from = u.searchParams.get('modified_after'), start = u.searchParams.get('after');
      return reply(200, cut(woo.filter((o) => (from ? o.mod > Date.parse(`${from}Z`) : o.at > Date.parse(`${start}Z`)))).map((o) => ({ id: o.id, number: o.number, status: o.status, date_created: new Date(o.at).toISOString().slice(0, 19), currency: o.currency, line_items: o.items, refunds: o.refunds.map((_, i) => ({ id: i })) })));
    }
    const r = path.match(/^orders\/(\d+)\/refunds$/);
    if (r) return reply(200, woo.find((o) => o.id === +r[1])!.refunds);
    if (path === 'products') return reply(200, cut([{ id: 7, name: 'Tee', type: 'variable', sku: 'TEE', price: '15', manage_stock: false, stock_quantity: null, categories: [{ name: 'Shirts' }] }, { id: 8, name: 'Café Cup', type: 'simple', sku: '', price: '4.995', manage_stock: true, stock_quantity: cup, categories: [] }]));
    if (path === 'products/7/variations') return reply(200, cut([{ id: 71, sku: 'TEE-RL', price: '15', manage_stock: true, stock_quantity: 4, attributes: [{ option: 'Red' }, { option: 'L' }] }, { id: 72, sku: 'TEE', price: '15', manage_stock: 'parent', stock_quantity: null, attributes: [{ option: 'Blue' }, { option: 'S' }] }]));
    return reply(404, { code: 'rest_no_route', message: 'No route' });
  };
  const live = () => {
    let lines = 0, units = 0, revenue = 0;
    for (const o of woo) if (o.status === 'completed') for (const i of o.items) {
      const back = o.refunds.flatMap((x) => x.line_items).reduce((t: number, x: any) => t - x.quantity, 0), left = i.quantity - back;
      if (left > 0) { lines++; units += left; revenue += (Number(i.total) / i.quantity) * left; }
    }
    return { lines, units, revenue: Math.round(revenue) };
  };
  const got = async () => { const t = await totals(); return { ...t, revenue: Math.round(t.revenue) }; };
  for (const [how, set] of [['sign-in in the header', () => {}], ['header dropped by the host', () => (strip = true)], ['old-style addresses', () => (plainOnly = true)]] as const) {
    set();
    await fresh();
    await C.connectShop({ woo: { url: 'http://shop.example.com/wp-admin/', key: 'ck_1', secret: 'cs_1' } });
    eq(`WooCommerce (${how}): every order`, await got(), live());
  }
  const ps = await api.products();
  eq('WooCommerce: products', ps.map((p) => [p.name, p.stock_known ? p.stock_qty : null]).sort(), [['Café Cup', 9], ['Tee - Blue, S', null], ['Tee - Red, L', 4]]);
  eq('WooCommerce: currency', (await api.me()).currency, 'GBP');
  Object.assign(woo[200], { mod: Date.now() + 1000, refunds: [{ line_items: [{ ...woo[200].items[0], quantity: -1, total: '-4.99' }] }] });
  Object.assign(woo[201], { mod: Date.now() + 1000, status: 'refunded' });
  cup = 8;
  await C.updateNow((await C.connections())[0]);
  eq('WooCommerce update: refunds', await got(), live());
  eq('WooCommerce update: stock', (await api.products('cup'))[0].stock_qty, 8);
  await fails('WooCommerce: wrong key', () => C.connectShop({ woo: { url: 'shop.example.com', key: 'ck_2', secret: 'cs_1' } }), /didn’t accept this key/);
  await fails('WooCommerce: keys swapped', () => C.connectShop({ woo: { url: 'shop.example.com', key: 'cs_1', secret: 'ck_1' } }), /starts with ck_/);
}

// ------------------------------------------------------------------ Linked sheets
{
  await fresh();
  const d = (n: number) => new Date(now - n * DAY).toISOString().slice(0, 10);
  let sheet: ArrayBuffer | string = '';
  const make = (sales: unknown[][], stock: unknown[][]) => book([['Date', 'Product', 'Quantity', 'Price'], ...sales], 'xlsx', { extra: [['Stock', [['Product', 'Stock', 'Cost'], ...stock]]] });
  g.shopFetch = async (url: string) => {
    eq('Google Sheet address', url, 'https://docs.google.com/spreadsheets/d/abc_123/export?format=xlsx');
    return reply(200, sheet);
  };
  const url = 'Look: https://docs.google.com/spreadsheets/d/abc_123/edit?usp=sharing';
  sheet = '<!DOCTYPE html><html>Sign in</html>';
  await fails('A private sheet says how to share it', () => C.openLink(url), /Anyone with the link/);
  sheet = make([[d(9), 'Mug', 2, 10], [d(8), 'Lamp', 1, 40]], [['Mug', 20, 4], ['Lamp', 5, 18]]);
  const f = await C.openLink(url), id = C.newId();
  const p = await api.uploadFile({ uri: '', name: f.name, file: new Blob([f.data]) as never });
  await api.confirmImport(p.job_id, [], id);
  await C.rememberLink(id, url, f.name, []);
  eq('Linked sheet: in', [await totals(), (await api.products()).map((x) => [x.name, x.stock_qty, x.cost_price]).sort()], [{ lines: 2, units: 3, revenue: 60 }, [['Lamp', 5, 18], ['Mug', 20, 4]]]);
  // A typo fixed (2 → 3), a row added, one stock count changed; the other was changed in the app meanwhile.
  const lamp = (await api.products('lamp'))[0];
  await api.setStockCounts([{ id: lamp.id, stock_qty: 3 }]);
  sheet = make([[d(9), 'Mug', 3, 10], [d(8), 'Lamp', 1, 40], [d(1), 'Vase', 1, 25]], [['Mug', 15, 4], ['Lamp', 5, 18]]);
  await C.updateNow((await C.connections())[0]);
  eq('Linked sheet: a corrected row replaces the old one', await totals(), { lines: 3, units: 5, revenue: 95 });
  eq('Linked sheet: only counts that changed there change here', (await api.products()).map((x) => [x.name, x.stock_qty]).sort(), [['Lamp', 3], ['Mug', 15], ['Vase', 0]]);
  sheet = make([], [['Mug', 15, 4]]);
  await fails('Linked sheet emptied by accident', async () => C.updateNow((await C.connections())[0]), /kept the numbers/);
  eq('Linked sheet: numbers kept, and it says why', [await totals(), /kept the numbers/.test((await C.connections())[0].error ?? '')], [{ lines: 3, units: 5, revenue: 95 }, true]);
  const again = JSON.parse(await api.backup());
  await api.restore(JSON.stringify(again));
  sheet = make([[d(9), 'Mug', 3, 10]], [['Mug', 15, 4]]);
  await C.updateNow((await C.connections())[0]);
  eq('Linked sheet after a restore', [await totals(), (await C.connections())[0].error], [{ lines: 1, units: 3, revenue: 30 }, undefined]);
  await fresh();
  sheet = make([[d(9), 'Mug', 2, 10]], [['Mug', 20, 4]]);
  const f2 = await C.openLink(url), p2 = await api.uploadFile({ uri: '', name: f2.name, file: new Blob([f2.data]) as never }), id2 = C.newId();
  await api.confirmImport(p2.job_id, [], id2);
  await C.rememberLink(id2, url, f2.name, []);
  await C.undoImport();
  eq('Undoing a linked sheet lets it go, so it doesn’t come back', [(await totals()).lines, (await C.connections()).some((x) => x.id === id2)], [0, false]);
  eq('A backup holds no sign-ins', /secret|consumer|\bck_|shpat/.test(JSON.stringify(again)), false);
}

// Links and addresses people paste
eq('links', ['https://docs.google.com/spreadsheets/d/e/2PACX-1v/pubhtml', 'https://docs.google.com/spreadsheets/u/1/d/AB-c/edit#gid=0', 'https://drive.google.com/file/d/XYZ/view?usp=sharing', 'https://www.dropbox.com/scl/fi/a/s.xlsx?rlkey=k&dl=0', 'https://www.dropbox.com/s/a/s.csv?dl=0', 'http://files.example.com/s.csv', 'https://1drv.ms/x/s!Aabc'].map(fileUrl), [
  'https://docs.google.com/spreadsheets/d/e/2PACX-1v/pub?output=xlsx', 'https://docs.google.com/spreadsheets/d/AB-c/export?format=xlsx', 'https://drive.google.com/uc?export=download&id=XYZ', 'https://www.dropbox.com/scl/fi/a/s.xlsx?rlkey=k&dl=1', 'https://www.dropbox.com/s/a/s.csv?dl=1', 'https://files.example.com/s.csv', 'https://1drv.ms/x/s!Aabc?download=1',
]);
eq('Shopify addresses', ['My-Shop', 'my-shop.myshopify.com/admin', 'https://admin.shopify.com/store/my-shop'].map(shopHost), Array(3).fill('my-shop.myshopify.com'));
eq('WooCommerce addresses', ['shop.example.com/', 'http://example.co.uk/store/wp-admin/admin.php?page=wc', 'https://example.com/shop'].map(shopUrl), ['https://shop.example.com', 'https://example.co.uk/store', 'https://example.com']);

console.log(bad ? `${bad} of ${n} connection checks failed` : `connection check: all ${n} good`);
process.exit(bad ? 1 : 0);
