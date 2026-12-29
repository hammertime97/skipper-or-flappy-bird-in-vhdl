/**
 * Checks the on-phone brain (Ask StockPilot, profit leaks, alerts) against every sample store:
 * that common questions are understood, answers make sense, and nothing crashes.
 *   npm run test:brain
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LOCAL = fileURLToPath(new URL('../../src/local/', import.meta.url));
const { Engine: E } = await import(`${LOCAL}engine.ts`);
const { Facts } = await import(`${LOCAL}brain/facts.ts`);
const { ask } = await import(`${LOCAL}brain/ask.ts`);
const { findLeaks } = await import(`${LOCAL}brain/leaks.ts`);
const { findFindings } = await import(`${LOCAL}brain/findings.ts`);
const { findAlerts } = await import(`${LOCAL}brain/alerts.ts`);
const { closeOrder, moneyReport, placeOrder, receiveByHand, setMonthCosts } = await import(`${LOCAL}ledger.ts`);
const { goalProgress } = await import(`${LOCAL}ledger.ts`);
const { alertKind, saveSettings, settingsOf } = await import(`${LOCAL}settings.ts`);
const { beforeImport, rememberImport, undoImport } = await import(`${LOCAL}undo.ts`);
const { maskMoney, setMaskCurrency } = await import(fileURLToPath(new URL('../../src/lib/mask.ts', import.meta.url)));
const { planNotifications } = await import(fileURLToPath(new URL('../../src/lib/notify-plan.ts', import.meta.url)));
const { parseNum } = await import(fileURLToPath(new URL('../../src/lib/format.ts', import.meta.url)));

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-11T15:00:00Z');
const TOOLS = { freeLimit: 200, proLimit: 600 };
let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log('FAIL', msg);
};

function loadStore(key: string) {
  const samples = JSON.parse(readFileSync(`${LOCAL}generated/samples.json`, 'utf8'));
  const s = samples.find((x: { key: string }) => x.key === key);
  const tables: { a: any; x: any }[] = [];
  for (const f of s.files) {
    const buf = Buffer.from(f.b64, 'base64');
    for (const t of E.readTables(f.name, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))) {
      const a = E.analyse(t.rows);
      tables.push({ a, x: a.missing.length ? null : E.extract(t.rows, a) });
    }
  }
  let newest = 0;
  for (const t of tables) if (t.x) for (const o of t.x.orders) newest = Math.max(newest, o.when);
  const shift = Math.round((Math.floor(NOW / DAY) * DAY - DAY - Math.floor(newest / DAY) * DAY) / DAY) * DAY;
  for (const t of tables) if (t.x) for (const o of t.x.orders) o.when += shift;
  const store = E.newStore();
  E.applyImport(store, tables.filter((t) => t.x));
  return store;
}

function facts(store: any, pro: boolean) {
  const limit = pro ? 600 : 200, end = Math.floor(NOW / DAY) * DAY + DAY;
  return new Facts(store, NOW, E.forecasts(store, NOW, limit, 4, new Map(), end), pro, 'USD', limit);
}

// ------------------------------------------------------------------ 1. understanding (the 554-product store)
const big = facts(loadStore('bigstore'), true);
const named = big.products.find((p: { name: string }) => p.name.includes('Yoga Mat – 10mm, Teal'))!.name;
const has = (re: RegExp) => (a: any) => (re.test(a.text) ? null : `should say ${re}`);
const UNDERSTANDS: [string, string, ((a: any) => string | null)?][] = [
  ['hi', 'greet'],
  ['What can you do?', 'help'],
  ['How much profit did I make last month?', 'metric', (a) => (a.ctx.metric === 'profit' && a.ctx.period?.label === 'October' ? null : 'profit for October')],
  ['and in September?', 'metric', (a) => (a.ctx.period?.label === 'September' && a.ctx.metric === 'profit' ? null : 'follow-up keeps profit, moves to September')],
  ['how many water bottles did I sell in October', 'metric', (a) => (a.ctx.target?.ids.length >= 10 && a.ctx.metric === 'units' ? null : 'water bottles family, units')],
  ['Why did sales drop this week?', 'why'],
  ['What should I reorder?', 'reorder'],
  [`When will ${named} run out?`, 'runout', (a) => (a.ctx.target?.ids.length === 1 ? null : 'one product')],
  ['when will the lavender water bottle run out', 'runout', (a) => (a.ctx.target?.ids.length === 3 ? null : '3 lavender bottles')],
  ['Where am I losing money?', 'leaks'],
  ['What needs my attention?', 'attention'],
  ['Top 5 products by profit this month', 'rank', (a) => ((a.text.match(/^\d\. /gm) ?? []).length === 5 ? null : 'five rows')],
  ['top categories by revenue', 'rank', (a) => (/categories/.test(a.text) ? null : 'grouped by category')],
  ['compare this month vs last month', 'compare'],
  ['compare the black and white earbuds', 'compare', (a) => (/Black/.test(a.text) && /White/.test(a.text) && !/products:/.test(a.text) ? null : 'two single earbuds')],
  [`What if I raise the price of ${named} by 10%?`, 'whatif', (a) => (/instead of/.test(a.text) ? null : 'new vs old price')],
  ['what if I raise prices by 10%', 'whatif', (a) => (/every price/.test(a.text) ? null : 'store-wide')],
  ['What will I sell next month?', 'forecast', (a) => (/next 4 weeks/.test(a.text) ? null : '4 weeks')],
  ["What's not selling?", 'dead'],
  ['Which products sell together?', 'bundle'],
  ['best day of the week', 'weekday'],
  ['who are my customers', 'unsupported'],
  ['tell me about the teal 10mm yoga mat', 'product', (a) => (a.ctx.target?.ids.length === 1 ? null : 'one product')],
  ['how many yoga mtas did i sell', 'metric', (a) => (a.ctx.target ? null : 'typo still finds yoga mats')],
  ['revenue from the kitchen category last 3 months', 'metric', (a) => (a.ctx.target?.kind === 'category' ? null : 'kitchen category')],
  ['how much did I sell on ebay last week', 'metric', (a) => (a.ctx.channel === 'ebay' ? null : 'eBay channel')],
  ['what is on the way', 'incoming', has(/1 order on the way[^]*Yongkang HomeWare/)],
  ['how much did I spend on ads last month', 'net', has(/\$900 on ads in October/)],
  ['net profit last month', 'net', has(/In October[^]*Ads -\$900/)],
  ['am i making money', 'metric', (a) => (a.ctx.target ? '“making” is not “baking”' : has(/profit after fees/)(a))],
  ['how do i make more money', 'improve', has(/^1\. [^]*\n2\. /m)],
  ['should I run ads', 'ads_max', has(/break even at a ROAS/)],
  ['how much can I spend on ads for the teal yoga mat', 'ads_max', (a) => (a.ctx.target?.ids.length === 2 ? null : 'both teal mats')],
  ['is my business growing', 'growth', has(/30 days before/)],
  ['did I sell more than last year', 'growth', has(/can’t compare with last year yet/)],
  ['which products are growing', 'growing', has(/clearly growing/)],
  ['which products are dying', 'fading', has(/clearly falling/)],
  ['am I ready for christmas', 'event', has(/Christmas is in 44 days/)],
  ['black friday', 'event', has(/16 days/)],
  ['which supplier is the slowest', 'supplier_speed', has(/slowest first/)],
  ['most expensive product', 'priciest', has(/Backpack[^\n]*\$47\.99/)],
  ['how many products do i have', 'count', has(/554 products/)],
  ['how many yoga mats do i have left', 'have', has(/left across the 10 Yoga Mat/)],
  ['products with less than 5 in stock', 'have', has(/fewer than 5 left/)],
  ['products under 10% margin', 'margin_list', has(/less than 10%/)],
  ['best month', 'months', has(/Best month: /)],
  ['price of teal yoga mat', 'fact', has(/sells for \$28\.99/)],
  ['how accurate are your forecasts', 'accuracy', has(/%/)],
  ['what does overstock mean', 'define', has(/12 weeks/)],
  ['what sold yesterday', 'metric', has(/Sold most/)],
  ['sales on 5 november', 'metric', has(/on Nov 5/)],
  ['sales on monday', 'metric', has(/on Nov 9/)],
  ['sales last weekend', 'metric', has(/last weekend/)],
  ['sales between october 1 and october 15', 'metric', has(/from Oct 1 to Oct 15/)],
  ['last 14 days', 'metric', has(/last 14 days/)],
  ['may sales', 'metric', has(/in May/)],
  ['how is ebay doing', 'metric', has(/on eBay/)],
  ['which products should I advertise', 'advertise', has(/a sale, so pay \$/)],
  ['should I sell on tiktok', 'new_channel', has(/a sale \(now \$/)],
  ['what are my biggest costs', 'costs', has(/Platform fees: \$/)],
  ['how many sales a day do I get', 'per_day', has(/On an average day/)],
  ['products without cost', 'missing'],
  ['what do I need to do this week', 'attention'],
  ['did I have a good week', 'how_doing'],
  ['low stock', 'reorder'],
  ['sales by category', 'rank', has(/categories by revenue/)],
  ['which product makes me the most money', 'rank', has(/by profit/)],
  ['how much is tied up in stock', 'stock_value', has(/at cost/)],
  ['how much do I pay ebay', 'fees', has(/on eBay/)],
  ['total revenue 2026', 'metric', has(/in 2026 so far/)],
  ['best customers', 'unsupported'],
  ['how do I import my sales', 'app', has(/orders file/)],
  ['how do I add a product', 'app', has(/\+ Add/)],
  ['how do I move to a new phone', 'app', has(/Save a backup/)],
  ['how do I cancel my subscription', 'app', has(/Google Play/)],
  ['is my data safe', 'app', has(/stay on this device/)],
  ['how do I turn on dark mode', 'app', has(/Appearance/)],
  ['dark mode', 'app', has(/Appearance/)],
  ['can I make the text bigger', 'app', has(/text size/)],
  ['how do I lock the app', 'app', has(/fingerprint/)],
  ['can I hide my profit when someone looks', 'app', has(/hide every amount/)],
  ['how do I undo an import', 'app', has(/Undo the last import/)],
  ['how do I undo a sale', 'app', has(/Undo button/)],
  ['how do I bring back a product I archived', 'app', has(/Archived products/)],
  ['how do I set a goal', 'app', has(/Goal, tax/)],
  ['how do I add my supplier\'s whatsapp number', 'app', has(/Suppliers/)],
  ['how can I order earlier', 'app', has(/spare days/)],
  ['how do I turn off notifications', 'app', has(/Settings → Notifications/)],
  ['am I on track for my goal', 'goal', has(/haven’t set a goal/)],
  ['will I hit my target', 'goal'],
  ['how much tax do I owe', 'tax', has(/can’t work out taxes/)],
  ['what is pro', 'app', has(/600/)],
  ['how much does pro cost', 'app'],
  ['how can I get more sales', 'improve'],
  ['are you chatgpt', 'app'],
  ['what should I do every day', 'attention'],
  ['which products need a price change', 'price'],
  ['how do I get more orders', 'improve'],
  ['how can I reduce costs', 'improve'],
  ['what is a good profit margin', 'define', has(/25%/)],
  ['where can I find products to sell', 'trends'],
  ['what products should I add', 'trends'],
  ['help me choose what to order', 'reorder'],
];
// An order on its way and last month's own costs, for the questions about them.
{
  const need = big.F.items.filter((i: any) => i.stock_plan?.reorder_qty > 0).slice(0, 3);
  placeOrder(big.store, 'Yongkang HomeWare', need.map((i: any) => ({ id: i.product.id, qty: i.stock_plan.reorder_qty })), NOW);
  big.store.costs = { '2026-10': { ads: 900, shipping: 200, other: 50 } };
}
let ctx = null;
for (const [q, intent, check] of UNDERSTANDS) {
  const a = ask(q, big, ctx, TOOLS);
  ctx = a.ctx;
  if (a.ctx.intent !== intent) fail(`"${q}": understood as ${a.ctx.intent}, expected ${intent}`);
  const why = check?.(a);
  if (why) fail(`"${q}": ${why}\n${a.text}`);
  // Every button under an answer has to lead somewhere.
  for (const s of a.suggestions) if (ask(s, big, a.ctx, TOOLS).ctx.intent === ('unknown' as string)) fail(`the button “${s}” under "${q}" isn't understood`);
}

// Archiving a best seller: the money it made stays in every total, and nothing advises selling it any more.
{
  const s = loadStore('ebay'), id = facts(s, true).sales.at(-1)!.pid, before = E.dashboard(s, NOW).kpis['30d'].revenue;
  s.products.find((p: any) => p.id === id)!.stage = 'archived';
  const f = facts(s, true), after = E.dashboard(s, NOW).kpis['30d'].revenue, name = f.byId.get(id)!.name;
  if (Math.abs(before - after) > 0.01) fail(`archiving changed the last 30 days from ${before} to ${after}`);
  if (Math.abs(f.agg(NOW - 30 * 86400000, NOW).revenue - before) > 0.01) fail('archiving changed what Ask StockPilot adds up');
  for (const q of ['which products should I advertise', 'what should I reorder', 'which products are growing', 'how do I make more money', 'products under 60% margin', 'should I sell on tiktok']) if (ask(q, f, null, TOOLS).text.includes(name)) fail(`"${q}" still suggests an archived product`);
}

// ------------------------------------------------------------------ 2. leaks and alerts find the demo store's planted problems
const leaks = findLeaks(big, null);
for (const kind of ['loss', 'thin_margin', 'price_slip', 'stockout', 'dead_stock']) {
  if (!leaks.items.some((l: { kind: string }) => l.kind === kind)) fail(`leak finder missed a ${kind}`);
}
if (findLeaks(facts(loadStore('bigstore'), false), 3).items.length > 3) fail('Free shows more than 3 leaks');
const alerts = findAlerts(big, leaks);
if (!alerts.counts.urgent) fail('no urgent alerts on a store with sold-out best sellers');
if (!alerts.digest.title || !alerts.reminders.length) fail('digest or order reminders missing');

// ------------------------------------------------------------------ 3. no crash or broken text, any store, any question
const QS = ['hi', 'thanks', 'what can you do', 'what needs my attention', 'how is my store doing', 'where am I losing money', 'what should I reorder',
  'how much cash do I need to restock', "what's out of stock", "what's not selling", 'which products sell together', 'what will I sell next week',
  'what will I sell next month', 'why did sales drop this week', 'why did sales go up this month', 'compare this month vs last month',
  'compare october and september', 'top 5 products by profit', 'worst sellers', 'lowest margin products', 'top categories', 'best day of the week',
  'which channel is best', 'how much are my fees', 'what is my stock worth', 'how much did I make last month', 'and in september?', 'revenue yesterday',
  'sales today', 'profit this year', 'orders last week', 'average order value this month', 'what price should I charge', 'what if I raise prices by 10%',
  'who are my customers', 'what about returns', 'asdfgh', 'trending', 'what should I sell next', 'how many did I sell all time', 'revenue last 90 days',
  'sales in may', 'sales in december 2025', 'last quarter', 'this quarter', 'compare last week and the week before'];
const BROKEN = /undefined|NaN|Infinity|\[object|null\b/;
for (const key of ['ebay', 'amazon', 'shopify', 'etsy', 'tiktok', 'spreadsheet', 'bigstore', 'empty']) {
  for (const pro of [false, true]) {
    const f = facts(key === 'empty' ? E.newStore() : loadStore(key), pro);
    try {
      const L = findLeaks(f, pro ? null : 3), A = findAlerts(f, L);
      const words = [L.headline, ...L.items.flatMap((l: any) => [l.title, l.detail, l.fix]), ...A.items.flatMap((a: any) => [a.title, a.body]), A.digest.title, A.digest.body, ...A.reminders.map((r: any) => r.body)].join('\n');
      if (BROKEN.test(words)) fail(`${key}: broken text in leaks or alerts: ${words.match(new RegExp(`.*(${BROKEN.source}).*`))?.[0]}`);
    } catch (e) {
      fail(`${key}: leaks/alerts crashed: ${e}`);
    }
    const p = f.products[Math.floor(f.products.length / 2)];
    const qs = p ? [...QS, `tell me about ${p.name}`, `when will ${p.name} run out`, `what price should I charge for ${p.name}`, `what if I lower the price of ${p.name} by 20%`, `what if I sell ${p.name} for $5`, `how many ${p.name} did I sell last month`, `compare ${f.products[0].name} and ${f.products[1].name}`, p.sku] : QS;
    let c = null;
    for (const q of qs) {
      try {
        const a = ask(q, f, c, TOOLS);
        c = a.ctx;
        if (!a.text || BROKEN.test(a.text + (a.how ?? '') + a.suggestions.join('|'))) fail(`${key}/${pro ? 'pro' : 'free'} "${q}": ${a.text}`);
      } catch (e) {
        fail(`${key}/${pro ? 'pro' : 'free'} "${q}" crashed: ${e}`);
      }
    }
  }
}

// ------------------------------------------------------------------ 4. orders, stock that updates itself, money report, typed numbers
const same = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
};
{
  const s = E.newStore();
  const mug = E.addProduct(s, { sku: 'MUG', name: 'Mug', sell_price: 20, cost_price: 5, stock_qty: 10, stock_known: true, lead_time_days: 14, counted_at: NOW - 5 * DAY });
  const cap = E.addProduct(s, { sku: 'CAP', name: 'Cap', sell_price: 15, cost_price: 4, stock_qty: 0, stock_known: false });
  same('an order with nothing in it', placeOrder(s, 'Acme', [{ id: mug.id, qty: 0 }], NOW), null);
  const o = placeOrder(s, 'Acme', [{ id: mug.id, qty: 30 }, { id: cap.id, qty: 5 }], NOW)!;
  same('order placed', [mug.stock_qty, mug.incoming_qty, cap.incoming_qty, o.due_at], [10, 30, 5, NOW + 14 * DAY]);
  receiveByHand(s, cap.id, 5, NOW);
  same('received by hand leaves the order', o.items.length, 1);
  cap.incoming_qty = 0;
  same('arrived', [closeOrder(s, o.id, 'arrived', NOW), mug.stock_qty, mug.incoming_qty], [true, 40, 0]);
  same('cannot arrive twice', [closeOrder(s, o.id, 'arrived', NOW), mug.stock_qty], [false, 40]);
  const o2 = placeOrder(s, 'Acme', [{ id: mug.id, qty: 7 }], NOW)!;
  closeOrder(s, o2.id, 'cancelled', NOW);
  same('cancelled', [mug.stock_qty, mug.incoming_qty], [40, 0]);

  // Sales after the count come off the stock; older ones are already in it; importing twice changes nothing.
  const day = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
  const rows = [['Order ID', 'Date', 'Product', 'SKU', 'Quantity', 'Price'], ['1', day(1), 'Mug', 'MUG', '3', '20'], ['2', day(20), 'Mug', 'MUG', '4', '20']];
  const imp = () => { const a = E.analyse(rows as any); return E.applyImport(s, [{ a, x: E.extract(rows as any, a) }], NOW); };
  imp();
  same('stock after an import', mug.stock_qty, 37);
  same('importing the same file twice', [imp().sales_added, mug.stock_qty], [0, 37]);

  // Cost, category and supplier in a sales sheet fill what's empty, and never overwrite what was typed.
  const rich = [['Date', 'Product', 'Qty', 'Price', 'Cost', 'Category', 'Supplier'], [day(2), 'Lamp', '1', '30', '9', 'Home', 'Lux'], [day(1), 'Lamp', '1', '30', '9.5', '', ''], [day(1), 'Cap', '1', '15', '99', '', '']];
  const ra = E.analyse(rich as any);
  E.applyImport(s, [{ a: ra, x: E.extract(rich as any, ra) }], NOW);
  const lamp = E.findProduct(s, 'LAMP', 'Lamp')!;
  same('details from a sales sheet', [lamp.cost_price, lamp.category, lamp.supplier, cap.cost_price], [9.5, 'Home', 'Lux', 4]);
  s.sales = s.sales.filter((x: any) => x.pid === mug.id);

  setMonthCosts(s, '2026-11', { ads: 10, shipping: -4, other: 0 });
  const r = moneyReport(s, NOW).find((x: any) => x.month === '2026-11')!;
  same('month: sales, products, own costs', [r.revenue, r.product_cost, r.ads, r.shipping], [60, 15, 10, 0]);
  same('month: what is left', Math.round((r.revenue - r.fees - 15 - 10 - r.net) * 100), 0);
  setMonthCosts(s, '2026-11', { ads: 0, shipping: 0, other: 0 });
  same('costs cleared', s.costs, {});
}
for (const [typed, want] of [['12.99', 12.99], ['12,99', 12.99], ['1,234.50', 1234.5], ['1.234,50', 1234.5], ['1,234', 1234], ['$ 5', 5], ['0,5', 0.5], ['', null], ['abc', null]] as [string, number | null][]) same(`typing "${typed}"`, parseNum(typed), want);

// ------------------------------------------------------------------ the first-import reveal
{
  const SHOW = process.env.SHOW_FINDINGS === '1';
  const reveal = (name: string, store: any, pro = false) => {
    const f = facts(store, pro), r = findFindings(f, findLeaks(f, null));
    if (SHOW) console.log(`\n${name}`, r.items.map((x: any) => `\n  [${x.id}/${x.tone}] ${x.label}: ${Math.round(x.value * 100) / 100} ${x.unit} ${x.title}\n     ${x.body}`).join(''));
    if (r.items.length > 5) fail(`${name}: ${r.items.length} findings are too many`);
    if (new Set(r.items.map((x: any) => x.id)).size !== r.items.length) fail(`${name}: a finding shows twice`);
    for (const x of r.items) {
      if (!Number.isFinite(x.value) || /undefined|NaN|null|Infinity/.test(x.title + x.body)) fail(`${name}/${x.id}: broken text or number: ${x.value} ${x.title} ${x.body}`);
      if (/\$0(\.00)? /.test(x.body)) fail(`${name}/${x.id}: talks about nothing: ${x.body}`);
      if (x.body.length > 200) fail(`${name}/${x.id}: ${x.body.length} characters is a lot to read`);
    }
    return r.items.map((x: any) => x.id) as string[];
  };
  const keys = JSON.parse(readFileSync(`${LOCAL}generated/samples.json`, 'utf8')).map((x: { key: string }) => x.key);
  for (const key of keys) {
    const got = reveal(key, loadStore(key), key === 'bigstore');
    if (got.length < 3) fail(`${key}: only ${got.length} findings (${got})`);
  }
  // Without costs, profit is never claimed; without stock counts, neither is running out.
  const bare = loadStore('bigstore');
  for (const p of bare.products) Object.assign(p, { cost_price: 0, stock_known: false, stock_qty: 0 });
  const b = reveal('no costs, no stock', bare);
  if (b.some((id) => ['kept', 'ads', 'runout', 'soldout'].includes(id)) || !b.includes('sales') || b.length < 3) fail(`no costs, no stock: ${b}`);
  // A file from two months ago: its own last 30 days, and nothing about today.
  const old = loadStore('ebay');
  for (const x of old.sales) x.when -= 60 * DAY;
  const o = reveal('old file', old);
  if (o.some((id) => ['runout', 'soldout', 'ads', 'rising', 'next', 'leaks'].includes(id)) || !o.length) fail(`old file: ${o}`);
  const loss = loadStore('ebay');
  for (const p of loss.products) p.cost_price = p.sell_price;
  const l = findFindings(facts(loss, false), findLeaks(facts(loss, false), null)).items[0];
  if (l.id !== 'kept' || l.tone !== 'down' || l.value <= 0 || !/^lost/.test(l.title)) fail(`losing store: ${l.label} ${l.value} ${l.title}`);
  const tiny = loadStore('ebay');
  tiny.sales = tiny.sales.filter((x: any) => x.when > NOW - 4 * DAY);
  reveal('four days of sales', tiny);
  const none = loadStore('ebay');
  none.sales = [];
  if (reveal('no sales', none).length) fail('no sales: nothing to reveal');
}

// ------------------------------------------------------------------ 6. Settings: every choice does what it says
{
  const eq = (what: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };
  const near = (what: string, got: number, want: number) => {
    if (Math.abs(got - want) > 0.01) fail(`${what}: got ${got}, want ${want}`);
  };
  const qty = (s: any) => facts(s, true).F.items.reduce((n: number, it: any) => n + (it.stock_plan?.reorder_qty ?? 0), 0);
  const s = loadStore('ebay'), base = qty(s), plans = (x: any) => JSON.stringify(facts(x, true).F.items.map((it: any) => it.stock_plan));
  // The defaults must not change anything.
  const before = plans(s);
  saveSettings(s, {}, NOW);
  if (plans(s) !== before) fail('default settings changed the reorder advice');
  saveSettings(s, { coverWeeks: 6 }, NOW);
  if (qty(s) <= base) fail('longer cover should order more');
  saveSettings(s, { coverWeeks: 2, bufferDays: 14 }, NOW);
  const late = facts(s, true).F.items;
  for (const it of JSON.parse(before).length ? late : []) {
    const was = JSON.parse(before)[late.indexOf(it)];
    if (was?.order_by && it.stock_plan?.order_by && it.stock_plan.order_by > was.order_by) fail(`${it.product.name}: spare days should order earlier`);
  }
  if (!late.some((it: any) => / and you keep 14 spare/.test(it.stock_plan?.reason ?? ''))) fail('spare days missing from the reason');
  const why = ask('what should I reorder', facts(s, true), null, TOOLS);
  if (!/2 weeks/.test(why.how ?? '')) fail(`reorder how: ${why.how}`);
  saveSettings(s, { coverWeeks: 999, bufferDays: -5, taxPct: NaN, leadDays: 12.4 }, NOW);
  eq('numbers kept in range', [settingsOf(s).coverWeeks, settingsOf(s).bufferDays, settingsOf(s).taxPct, settingsOf(s).leadDays], [26, 0, 0, 12]);

  // Goal and tax.
  const g = loadStore('ebay'), nov = () => moneyReport(g, NOW).find((r: any) => r.month === '2026-11')!;
  eq('no goal', goalProgress(g, NOW), null);
  const net0 = nov().net;
  saveSettings(g, { goal: net0 * 2, taxPct: 20 }, NOW);
  let p = goalProgress(g, NOW)!;
  near('goal net', p.net, net0);
  eq('days left', p.days_left, 20);
  near('a day', p.per_day, net0 / 20);
  if (!/on track/.test(ask('am I on track', facts(g, true), null, TOOLS).text)) fail(`goal answer: ${ask('am I on track', facts(g, true), null, TOOLS).text}`);
  if (!/At your 20%/.test(ask('how much tax should I put aside', facts(g, true), null, TOOLS).text)) fail('tax answer');
  // Regular costs count from this month on, also in the pace, and give way to a month's own.
  const oct0 = moneyReport(g, NOW).find((r: any) => r.month === '2026-10')!.net;
  saveSettings(g, { monthly: { ads: 100, shipping: 0, other: 10 } }, NOW);
  near('regular costs', nov().net, net0 - 110);
  eq('marked regular', nov().regular, true);
  near('past months untouched', moneyReport(g, NOW).find((r: any) => r.month === '2026-10')!.net, oct0);
  setMonthCosts(g, '2026-11', { ads: 0, shipping: 0, other: 0 });
  near('a month set to nothing', nov().net, net0);
  delete g.costs['2026-11'];
  // Changed two months later: the months in between keep the old amount.
  saveSettings(g, { monthly: { ads: 500, shipping: 0, other: 0 } }, Date.parse('2027-01-15T00:00:00Z'));
  eq('old amount kept', [g.costs['2026-11'], g.costs['2026-12'], g.costs['2027-01']], [{ ads: 100, shipping: 0, other: 10 }, { ads: 100, shipping: 0, other: 10 }, undefined]);
  const early = goalProgress(g, Date.parse('2026-11-02T10:00:00Z'))!;
  eq('no pace in the first days', early.pace, null);

  // Undo an import: everything back as it was, also after a sale and a delivery in between.
  const u = loadStore('ebay');
  Object.assign(u.products[0], { stock_known: true, stock_qty: 50, counted_at: NOW - 5 * DAY });
  const pid = u.products[0].id, sku = u.products[0].sku, sales = u.sales.length, count = u.products.length, was = beforeImport(u);
  const keys = [...u.keys].sort().join();
  const csv = `Date,SKU,Product,Qty,Price\n2026-11-10,${sku},${u.products[0].name},4,20\n2026-11-10,NEW-1,Brand new thing,2,9\n`;
  const rows = E.readTables('x.csv', new TextEncoder().encode(csv).buffer)[0].rows, a = E.analyse(rows);
  E.applyImport(u, [{ a, x: E.extract(rows, a) }], NOW);
  rememberImport(u, was, 'x.csv', NOW);
  eq('import took stock', [u.products[0].stock_qty, u.sales.length, u.products.length], [46, sales + 2, count + 1]);
  u.sales.push({ pid, qty: 1, price: 20, when: NOW, channel: '', order: 'manual-1', took: 1 });
  u.products[0].stock_qty += 9; // a delivery of 10, one sold by hand
  eq('undone', undoImport(u), { sales: 2, products: 1 });
  eq('after undo', [u.products.find((x: any) => x.id === pid).stock_qty, u.sales.length, u.sales[u.sales.length - 1].order, u.products.length, [...u.keys].sort().join() === keys], [59, sales + 1, 'manual-1', count, true]);
  eq('only once', undoImport(u), null);
  // A stock file: fields go back, except the ones changed since.
  const f = loadStore('ebay'), q = f.products[1], w2 = beforeImport(f), cost0 = q.cost_price, price0 = q.sell_price;
  const st = E.readTables('s.csv', new TextEncoder().encode(`SKU,Product,Stock,Cost,Price\n${q.sku},${q.name},77,1.11,99\n`).buffer)[0].rows, sa = E.analyse(st);
  E.applyImport(f, [{ a: sa, x: E.extract(st, sa) }], NOW);
  rememberImport(f, w2, 's.csv', NOW);
  q.cost_price = 2.22;
  undoImport(f);
  eq('stock file undone', [q.cost_price, q.sell_price, q.stock_qty === 77], [2.22, price0, false]);
  if (cost0 === 2.22) fail('test data');

  // Every alert belongs to a kind that can be switched off.
  for (const key of ['ebay', 'bigstore']) {
    const x = facts(loadStore(key), true);
    for (const al of findAlerts(x, findLeaks(x, null)).items) if (!alertKind(al.id)) fail(`alert without a kind: ${al.id}`);
  }

  // Hidden amounts: money goes, everything else stays.
  const masks: [string, string, string][] = [
    ['USD', 'Sales $2,801.50 (12 items), was -$40', 'Sales $••• (12 items), was -$•••'],
    ['USD', '45 products · 24% · R12 bulb, 3 days left', '45 products · 24% · R12 bulb, 3 days left'],
    ['EUR', '€1,234 and 12 orders', '€••• and 12 orders'],
    ['ZAR', 'R12 bulb: ZAR 120 profit', 'R••• bulb: ZAR ••• profit'],
    ['GBP', 'About £3.4K a month', 'About £••• a month'],
  ];
  for (const [cur, text, want] of masks) {
    setMaskCurrency(cur);
    eq(`mask ${cur}`, maskMoney(text), want);
  }
  setMaskCurrency('USD');

  // Notifications: the chosen day and hour, only what's switched on, and nudges that hold still.
  const rep = { digest: { title: 'D', body: 'd' }, reminders: [{ date: '2026-11-13', title: 'Order', body: '' }], products: 5, last_sale: '2026-11-10T10:00:00.000Z' };
  const prefs = { digest: true, digestDay: 5, orderReminders: true, salesReminder: true, backupReminder: true, hour: 17, lastBackup: null };
  const at = new Date(2026, 10, 11, 15), jobs = planNotifications(rep, prefs, at), when = (j: any) => `${j.date.getMonth() + 1}/${j.date.getDate()} ${j.date.getHours()}`;
  eq('plan', jobs.map(when), ['11/13 17', '11/20 17', '11/27 17', '12/4 17', '11/13 17', '11/18 17', '11/14 17']);
  eq('fresh digest', jobs[0].title, 'D');
  eq('later digest', jobs[1].title, 'Your Friday plan is ready');
  eq('all off', planNotifications(rep, { ...prefs, digest: false, orderReminders: false, salesReminder: false, backupReminder: false }, at), []);
  eq('empty store', planNotifications({ ...rep, products: 0 }, prefs, at), []);
  const old = { ...rep, last_sale: '2026-09-01T00:00:00.000Z' }, nudge = (d: Date) => when(planNotifications(old, prefs, d).find((j) => j.url === '/import'));
  eq('nudge holds still', [nudge(at), nudge(new Date(2026, 10, 12, 10))], ['11/12 17', '11/12 17']);
  if (planNotifications(rep, prefs, at).some((j) => j.date <= at)) fail('a notification in the past');
}

console.log(failures ? `\n${failures} problem(s)` : 'brain check: all good');
process.exit(failures ? 1 : 0);
