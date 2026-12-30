/**
 * On-phone mode: answers every API call with the shared engine, using data stored on the
 * phone. No account, no server, works offline. AI features need the server and say so.
 */
import { ApiError } from '@/lib/api-error';
import { CURRENCIES } from '@/lib/format';
import type { RemoteApi } from '@/lib/api';
import type {
  BillingStatus,
  BriefAction,
  Dashboard,
  ForecastResponse,
  ImportPreview,
  ImportResult,
  ImportSheet,
  Insights,
  Plan,
  Product,
  ProductDetail,
  SampleFile,
  SmartPlan,
  SyncResult,
  TrendLibrary,
  User,
} from '@/lib/types';

import { findAlerts } from './brain/alerts';
import { ask as brainAsk } from './brain/ask';
import { Facts, type FcData } from './brain/facts';
import { findFindings } from './brain/findings';
import { findLeaks, type LeakReport } from './brain/leaks';
import { Engine as E, ENGINE_CONFIG as CFG, type Analysis, type Extracted, type LocalProduct, type LocalStore, type Row } from './engine';
import { closeOrder, goalProgress, moneyReport, orders, placeOrder, receiveByHand, setMonthCosts } from './ledger';
import { alertKind, saveSettings, settingsOf } from './settings';
import * as storage from './store';
import { onlyChanges, orderMark, removeOrders, removeSales, skipLookedAfter } from './sync';
import { beforeImport, rememberImport, undoImport } from './undo';

// How many products get forecasts, reorder dates and supplier orders (best sellers first). Pro: three times Free.
export const FREE_PRODUCTS = 200;
export const PRO_PRODUCTS = 600;
/** Profit leaks shown in full on the Free plan (Pro shows them all). */
export const FREE_LEAKS = 3;
const TRENDS_URL = (process.env.EXPO_PUBLIC_TRENDS_URL ?? '').trim();
const TRENDS_MAX_AGE = 24 * 3600 * 1000; // look for a newer list at most once a day
const PREVIEW_ROWS = 4;
const DAY = E.DAY;

/**
 * "Now" as the seller's own clock reads it. Sales files carry the platform's clock times without a time zone,
 * so days ("today", "last week", the daily chart) are the seller's days, not London's.
 */
const wallNow = () => Date.now() - new Date().getTimezoneOffset() * 60_000;

interface SampleBundle {
  key: string;
  platform: string;
  title: string;
  store_name: string;
  niche: string;
  files: { name: string; b64: string }[];
}

let samplesCache: SampleBundle[] | null = null;
function samples(): SampleBundle[] {
  // Loaded on first use: it's the biggest file in the app.
  samplesCache ??= require('./generated/samples.json') as SampleBundle[];
  return samplesCache;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64ToBuffer(b64: string): ArrayBuffer {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    out[o++] = (n >> 16) & 255;
    if (clean[i + 2] !== undefined) out[o++] = (n >> 8) & 255;
    if (clean[i + 3] !== undefined) out[o++] = n & 255;
  }
  return out.buffer.slice(0, o);
}

const needsServer = () =>
  new ApiError(
    "AI features run on StockPilot's server, which isn't connected in on-phone mode. Everything else works on your phone.",
    503,
    'needs_server',
  );
const notFound = () => new ApiError('This isn’t in your store any more.', 404);
const iso = (t: number | null | undefined) => (t == null ? null : new Date(t).toISOString());
const r2 = (v: number) => Math.round(v * 100) / 100;

const PLANS: BillingStatus['plans'] = {
  free: {
    name: 'Free',
    features: [
      `Forecasts, reorder dates, weekly plan and supplier orders for up to ${FREE_PRODUCTS} products`,
      'Imports from eBay, Amazon, Shopify, Etsy, TikTok Shop and Excel',
      'Ask StockPilot, smart alerts, Monday digest and the top profit leaks',
      'Dashboard, trends, profit calculator, product check and listing drafts',
    ],
  },
  pro: {
    name: 'Pro',
    features: [
      `Forecasts, reorder dates, weekly plan and supplier orders for up to ${PRO_PRODUCTS} products (3× Free)`,
      'Every profit leak, with the fix (Free shows the top 3)',
      'Your money makers: which products earn your profit, and which lose money',
      'Bought together: bundle ideas from your own orders',
      'Export orders, forecasts and stock to a spreadsheet',
      'Everything in Free',
    ],
  },
};

/** Let the screen draw between slices of heavy work. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Names of the sample stores, to recognise a demo opened by an older version. */
const DEMO_STORES = ['RetroLoot (sample)', 'Kitchen Nook (sample)', 'Iron & Oak Fitness (sample)', 'Little Gem Studio (sample)', 'GlowLab (sample)', 'Bloom & Bark (sample)', 'Urban Nest Home & Tech (sample)'];

/** What a connection hands over: a linked sheet's file, or a shop's orders and products as tables. */
export interface SyncInput {
  id: string;
  name: string;
  file?: { name: string; data: ArrayBuffer };
  sheets?: Overrides;
  platform?: 'shopify' | 'woocommerce';
  tables?: { sheet: string; rows: Row[] }[];
  /** Every order number read, also cancelled ones. */
  refs?: string[];
  shop?: { name: string; currency: string };
}

interface Job {
  filename: string;
  tables: { sheet: string; rows: Row[]; a: Analysis; x: Extracted | null }[];
  shift: number; // samples: move dates so the newest sale is yesterday
}
type Overrides = { index: number; kind?: string; mapping?: Record<string, string | null> }[];

export interface LocalHandle {
  api: RemoteApi;
  setPlan: (plan: Plan) => void;
  /** Save anything not saved yet, now. */
  flush: () => Promise<void>;
}

export async function startLocal(email = ''): Promise<LocalHandle> {
  const saved = (await storage.load()) ?? { store: E.newStore(), plan: 'free' as Plan, email };
  let store: LocalStore = saved.store;
  let plan: Plan = saved.plan;
  let version = 0;
  const jobs = new Map<number, Job>();
  let nextJob = 1;

  const persist = () => storage.save({ store, plan, email: saved.email });
  const changed = () => {
    version++;
    persist();
  };

  // ---------------------------------------------------------------- reads
  const limit = () => (plan === 'pro' ? PRO_PRODUCTS : FREE_PRODUCTS);
  // Weekly sales end at the end of today, so a day's forecasts can be remembered (memo) and saved:
  // after the first time, screens open instantly even with hundreds of products.
  const histEnd = () => Math.floor(wallNow() / DAY) * DAY + DAY;
  const memo = new Map<string, unknown>();
  let memoDay = 0;
  const savedMemo = await storage.loadForecastMemo();
  if (savedMemo && savedMemo.day === histEnd()) {
    for (const [k, v] of savedMemo.entries) memo.set(k, v);
    memoDay = savedMemo.day;
  }
  let fcState: { key: string; data: ReturnType<typeof E.forecasts> } | null = null;
  let fcPending: { key: string; promise: Promise<ReturnType<typeof E.forecasts>> } | null = null;

  const forecastsRaw = async (): Promise<ReturnType<typeof E.forecasts>> => {
    const end = histEnd(), key = `${version}:${plan}:${end}`;
    if (fcState?.key === key) return fcState.data;
    if (fcPending?.key === key) return fcPending.promise;
    const promise = (async () => {
      if (memoDay !== end) {
        memo.clear();
        memoDay = end;
      }
      // Work out the forecasts that aren't remembered yet, a slice at a time, so the app never freezes.
      const now = wallNow(), bySale = E.salesByProduct(store);
      let started = Date.now(), computed = 0;
      for (const p of E.rank(store, E.activeProducts(store), now).slice(0, limit())) {
        const before = memo.size;
        E.productForecast(store, p, now, 4, memo, bySale.get(p.id) ?? [], end);
        computed += memo.size - before;
        if (Date.now() - started > 25) {
          await pause();
          started = Date.now();
        }
      }
      const data = E.forecasts(store, now, limit(), 4, memo, end);
      fcState = { key, data };
      if (computed) storage.saveForecastMemo({ day: end, entries: [...memo] });
      return data;
    })();
    fcPending = { key, promise };
    try {
      return await promise;
    } finally {
      if (fcPending?.key === key) fcPending = null;
    }
  };
  const byId = (id: number) => store.products.find((p) => p.id === Number(id) && p.stage !== 'archived');

  // The on-phone "brain" (Ask StockPilot, profit leaks, alerts) works from one snapshot per data change.
  let brain: { key: string; facts: Facts; leaks: LeakReport | null } | null = null;
  const brainState = async () => {
    const F = await forecastsRaw();
    const key = `${version}:${plan}:${histEnd()}`;
    if (brain?.key !== key) {
      brain = { key, facts: new Facts(store, wallNow(), F as unknown as FcData, plan === 'pro', store.user.currency || 'USD', limit()), leaks: null };
    }
    brain.leaks ??= findLeaks(brain.facts, null);
    return brain as { key: string; facts: Facts; leaks: LeakReport };
  };

  /** Average share of the price that platforms took over the last 90 days (null without sales). */
  const storeFeeRate = (now: number): number | null => {
    const t = E.feeTable(store.user.fees);
    let revenue = 0, fees = 0;
    for (const s of store.sales) {
      if (s.when < now - 90 * DAY || s.when >= now) continue;
      const f = t[E.channelKey(s.channel)], rev = s.qty * s.price;
      revenue += rev;
      if (f) fees += (rev * f.pct) / 100 + f.fixed;
    }
    return revenue ? fees / revenue : null;
  };

  function productOut(p: LocalProduct, stats?: Record<string, unknown>): Product {
    const out: Product = {
      id: p.id, sku: p.sku, name: p.name, category: p.category ?? '', cost_price: p.cost_price, sell_price: p.sell_price,
      stock_qty: p.stock_qty, incoming_qty: p.incoming_qty ?? 0, lead_time_days: p.lead_time_days ?? 7, supplier: p.supplier ?? '',
      fulfilment: p.fulfilment ?? 'own_stock', image_url: '', stock_known: p.stock_known, stage: p.stage === 'idea' ? 'idea' : 'active',
      source: p.source ?? '', archived: p.stage === 'archived', created_at: iso(p.created_at) ?? new Date().toISOString(),
    };
    if (stats) {
      const st = stats as Record<string, number | null>;
      Object.assign(out, {
        units_7d: st.units_7d, units_30d: st.units_30d, revenue_30d: r2(st.revenue_30d ?? 0), fees_30d: r2(st.fees_30d ?? 0),
        profit_30d: r2(st.profit_30d ?? 0), days_of_stock: st.days_of_stock, margin_pct: st.margin_pct, last_sold_at: iso(st.last_sold_at),
      });
    }
    return out;
  }

  const billing = (): BillingStatus => ({ plan, plan_expires_at: null, ai_calls_used: 0, ai_calls_limit: 0, product_limit: limit(), plans: PLANS });
  const me = (): User => ({
    id: 0, email: saved.email || 'On this phone', store_name: store.user.store_name, niche: store.user.niche,
    target_market: store.user.market, currency: store.user.currency || 'USD', billing: billing(), settings: settingsOf(store), demo: isDemo(),
  });

  function dashboard(): Dashboard {
    const d = E.dashboard(store, wallNow());
    const out = (ps: LocalProduct[]) => ps.map((p) => productOut(p, d.stats[p.id]));
    return {
      store_name: store.user.store_name, currency: store.user.currency || 'USD', demo: isDemo(), kpis: d.kpis, daily: d.daily, channels: d.channels,
      inventory: d.inventory, todo: d.todo, top_sellers: out(d.top_sellers), low_stock: out(d.low_stock), dead_stock: out(d.dead_stock),
    };
  }

  async function forecasts(): Promise<ForecastResponse> {
    const F = await forecastsRaw();
    return {
      generated_at: new Date().toISOString(), horizon_weeks: 4, currency: store.user.currency || 'USD', store: F.store, events: F.events,
      locked_count: F.locked_count,
      items: F.items.map((it: { product: LocalProduct; stats?: Record<string, unknown>; locked: boolean }) => ({ ...it, product: productOut(it.product, it.stats), stats: undefined })),
    };
  }

  function insightsData(): Insights {
    const now = wallNow(), ps = E.activeProducts(store);
    return { focus: E.focusList(store, ps, now), bundles: E.bundles(store, ps, now) };
  }

  // ---------------------------------------------------------------- import
  /** The store holds a sample's made-up numbers, not the seller's own. */
  function isDemo(): boolean {
    if (store.demo !== undefined) return store.demo;
    // Demo stores from before this was kept: opened from "Just look around", with nothing uploaded since.
    return !!store.products.length && !store.lastImport && DEMO_STORES.includes(store.user.store_name);
  }

  /** The seller's own numbers never mix with made-up ones: the demo store makes way, their settings stay. */
  function leaveDemo(): boolean {
    if (!isDemo()) return false;
    const { settings, ...user } = store.user;
    store = E.newStore();
    store.user = { ...store.user, currency: user.currency, market: user.market, fees: user.fees, ...(settings ? { settings: { ...settings, suppliers: {} } } : {}) };
    return true;
  }

  function shifted(x: Extracted & { first?: number | null; last?: number | null }, shift: number): Extracted {
    if (!shift) return x;
    for (const o of x.orders) o.when += shift;
    if (x.first != null) x.first += shift;
    if (x.last != null) x.last += shift;
    return x;
  }

  function sheetPreview(t: Job['tables'][number]): ImportSheet {
    const a = t.a, x = t.x;
    const examples = !x
      ? []
      : a.kind === 'orders'
        ? x.orders.slice(0, PREVIEW_ROWS).map((o) => ({ date: new Date(o.when).toISOString().slice(0, 10), product: o.name, quantity: o.quantity, price: o.unit_price }))
        : x.stock.slice(0, PREVIEW_ROWS).map((s) => ({ product: s.name, sku: s.sku, stock: s.stock, cost: s.cost, price: s.price }));
    const summary = x ? E.summary(a, x, wallNow()) : { headline: 'We need your help with a few columns.', notes: [] };
    return {
      sheet: t.sheet, platform: a.platform, platform_name: CFG.platform_names[a.platform] ?? a.platform, kind: a.kind, columns: a.columns,
      reads: E.describe(a), missing: a.missing.map((m) => CFG.role_labels[m]), ready: !!x && (x.orders.length > 0 || x.stock.length > 0),
      ai_mapped: false, examples, headline: summary.headline, notes: summary.notes,
    };
  }

  function readFile(name: string, buf: ArrayBuffer): Job['tables'] {
    try {
      const tables = E.readTables(name, buf).map(({ sheet, rows }) => ({ sheet, rows, a: E.analyse(rows), x: null as Extracted | null }));
      if (tables.every((t) => t.rows.length <= t.a.header_row + 1)) {
        throw new E.ImportProblem('We found the column headings but no rows under them. Check the date range when you download the file.');
      }
      return tables;
    } catch (e) {
      if (e instanceof E.ImportProblem) throw new ApiError(e.message, 400, 'import_error');
      throw new ApiError("We couldn't read this file. Try exporting it again as CSV.", 400, 'import_error');
    }
  }

  /** Reads each sheet's rows once (big files take a moment on a phone), letting the screen draw in between. */
  async function extractAll(tables: Job['tables'], shift: number) {
    for (const t of tables) {
      t.x = t.a.missing.length ? null : shifted(E.extract(t.rows, t.a), shift);
      await pause();
    }
  }

  function newJob(filename: string, tables: Job['tables'], shift = 0): ImportPreview {
    const id = nextJob++;
    jobs.set(id, { filename, tables, shift });
    const sheets = tables.map(sheetPreview);
    return { job_id: id, filename, sheets, ready: sheets.some((s) => s.ready), replaces_demo: isDemo() };
  }

  async function sampleTables(key: string) {
    const s = samples().find((x) => x.key === key);
    if (!s) throw notFound();
    const tables: Job['tables'] = [];
    for (const [i, f] of s.files.entries()) {
      tables.push(...readFile(f.name, b64ToBuffer(f.b64)).map((t) => ({ ...t, sheet: i === 0 ? t.sheet : t.sheet || f.name })));
      await pause();
    }
    await extractAll(tables, 0);
    // Move the sample's dates so its newest sale is yesterday, whenever it's opened.
    let newest = 0;
    for (const t of tables) if (t.x) for (const o of t.x.orders) newest = Math.max(newest, o.when);
    const yesterday = Math.floor(wallNow() / DAY) * DAY - DAY;
    const shift = newest ? Math.round((yesterday - Math.floor(newest / DAY) * DAY) / DAY) * DAY : 0;
    for (const t of tables) if (t.x) shifted(t.x, shift);
    return { s, tables, shift };
  }

  function withOverrides(job: Job, overrides: Overrides) {
    for (const o of overrides) {
      const t = job.tables[o.index];
      if (!t) continue;
      const mapping = { ...t.a.mapping };
      for (const [role, col] of Object.entries(o.mapping ?? {})) {
        if (!col) delete mapping[role];
        else if (t.a.columns.includes(col)) mapping[role] = t.a.columns.indexOf(col);
      }
      const kind = (o.kind === 'stock' || o.kind === 'orders' ? o.kind : t.a.kind) as Analysis['kind'];
      t.a = { ...t.a, kind, mapping, missing: E.missingFor(kind, mapping), guessed: false };
      t.x = t.a.missing.length ? null : shifted(E.extract(t.rows, t.a), job.shift);
    }
  }

  /** `src`: the linked sheet this comes from. What it sent before makes way for what it says now. */
  function applyJob(job: Job, overrides: Overrides = [], src?: string): ImportResult {
    withOverrides(job, overrides);
    const ok = job.tables.filter((t) => !t.a.missing.length && t.x).map((t) => ({ a: t.a, x: t.x as Extracted }));
    if (!ok.length) throw new ApiError('Pick the missing columns first.', 400, 'import_error');
    // A sale stamped a few hours ahead (another time zone) happened by now.
    const now = wallNow();
    for (const { x } of ok) for (const o of x.orders) if (o.when >= now) o.when = now - 1000;
    let again = 0, gone = 0;
    for (const { a, x } of ok) {
      if (a.kind !== 'orders') continue;
      again += skipLookedAfter(store, a.platform, x);
      // Imported before, cancelled or refunded since.
      gone += removeOrders(store, a.platform, new Set(x.cancelled));
    }
    if (src) onlyChanges(store, src, ok.map((t) => t.x));
    const was = beforeImport(store);
    const res = E.applyImport(store, ok, now);
    res.duplicates_skipped += again;
    if (again) res.summary.push(`Skipped ${again.toLocaleString('en-US')} ${again === 1 ? 'sale' : 'sales'} your connected shop already sent.`);
    if (gone) res.summary.push(`Took out ${gone.toLocaleString('en-US')} ${gone === 1 ? 'sale' : 'sales'} that got cancelled or refunded.`);
    if (src) {
      const keys = [...store.keys].slice(was.keys.size);
      store.sales.slice(was.sales).forEach((s, i) => Object.assign(s, { src, key: keys[i] }));
    }
    const { leadDays } = settingsOf(store);
    if (leadDays !== 7) {
      const fromFile = new Set(ok.flatMap(({ x }) => x.stock.filter((r) => r.lead_time_days != null).map((r) => r.key.toUpperCase())));
      for (const p of store.products) if (!was.products.has(p.id) && !fromFile.has(p.sku.toUpperCase())) p.lead_time_days = leadDays;
    }
    rememberImport(store, was, job.filename, now);
    changed();
    return {
      sales_added: res.sales_added, duplicates_skipped: res.duplicates_skipped, products_created: res.products_created,
      products_updated: res.products_updated, summary: res.summary,
      needs_stock: res.needs_stock.map((p: LocalProduct) => ({ id: p.id, sku: p.sku, name: p.name })),
      needs_cost: res.needs_cost.map((p: LocalProduct) => ({ id: p.id, sku: p.sku, name: p.name, sell_price: p.sell_price })),
    };
  }

  /** A short unique SKU from the product's name, for sellers who don't use SKUs. */
  function newSku(name: string): string {
    const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20).replace(/-+$/, '') || 'ITEM';
    const used = new Set(store.products.map((p) => p.sku.toUpperCase()));
    let sku = base;
    for (let n = 2; used.has(sku); n++) sku = `${base}-${n}`;
    return sku;
  }

  function nameStoreAfter(s: SampleBundle) {
    if (!store.user.store_name) store.user.store_name = s.store_name;
    if (!store.user.niche) store.user.niche = s.niche;
  }

  // ---------------------------------------------------------------- the API
  const api: RemoteApi = {
    register: async () => { throw needsServer(); },
    login: async () => { throw needsServer(); },
    me: async () => me(),
    updateMe: async (patch) => {
      if (patch.store_name !== undefined) store.user.store_name = patch.store_name;
      if (patch.niche !== undefined) store.user.niche = patch.niche;
      if (patch.target_market !== undefined) store.user.market = patch.target_market;
      if (patch.currency !== undefined) {
        const c = patch.currency.trim().toUpperCase();
        if (!(CURRENCIES as readonly string[]).includes(c)) throw new ApiError(`${c} isn't a currency we support. Pick one from the list.`, 400);
        store.user.currency = c;
      }
      if (patch.settings) saveSettings(store, patch.settings, wallNow());
      changed();
      return me();
    },
    billing: async () => billing(),

    dashboard: async () => dashboard(),
    products: async (q = '') => {
      const ql = q.toLowerCase(), ps = E.activeProducts(store).filter((p) => !ql || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(ql));
      const st = E.productStats(store, ps, wallNow());
      // The forecast's days left where there is one, so Stock says the same as every other screen.
      const days = new Map((await forecastsRaw()).items.map((it: { product: LocalProduct; stock_plan?: { stockout_in_days: number | null } }) => [it.product.id, it.stock_plan?.stockout_in_days]));
      return ps.map((p) => productOut(p, { ...st[p.id], days_of_stock: days.get(p.id) ?? st[p.id].days_of_stock }));
    },
    product: async (id) => {
      const p = byId(id);
      if (!p) throw notFound();
      const now = wallNow(), st = E.productStats(store, [p], now)[p.id];
      const { history, fc, plan: sp } = E.productForecast(store, p, now, 4, memo, null, histEnd());
      const locked = p.stage === 'active' && (await forecastsRaw()).items.some((it: { product: LocalProduct; locked: boolean }) => it.locked && it.product.id === p.id);
      const recent = store.sales.map((s, i) => ({ s, i })).filter(({ s }) => s.pid === p.id && s.when < now).sort((a, b) => b.s.when - a.s.when).slice(0, 20);
      const out: ProductDetail = {
        ...productOut(p, st), weekly_units: history, locked, store_fee_rate: storeFeeRate(now),
        recent_sales: recent.map(({ s, i }) => ({ id: i, manual: (s.order ?? '').startsWith('manual-'), quantity: s.qty, unit_price: s.price, channel: s.channel, sold_at: new Date(s.when).toISOString() })),
      };
      if (!locked) Object.assign(out, { forecast: fc, stock_plan: sp });
      return out;
    },
    createProduct: async (body) => {
      if (body.sku && store.products.some((p) => p.stage !== 'archived' && p.sku.toUpperCase() === body.sku.toUpperCase())) {
        throw new ApiError(`SKU ${body.sku} already exists`, 409);
      }
      const fields = { ...body, sku: body.sku || newSku(body.name), stock_known: body.stock_known !== false, stage: 'active' as const, counted_at: wallNow() };
      // Adding back something that was archived brings back its sales history too.
      const old = store.products.find((p) => p.stage === 'archived' && p.sku.toUpperCase() === fields.sku.toUpperCase());
      const p = old ? Object.assign(old, fields) : E.addProduct(store, { ...fields, created_at: wallNow() } as Partial<LocalProduct>);
      changed();
      return productOut(p);
    },
    updateProduct: async (id, patch) => {
      const p = byId(id);
      if (!p) throw notFound();
      if (patch.stock_qty !== undefined && (patch.stock_qty !== p.stock_qty || !p.stock_known)) {
        p.stock_known = true;
        p.counted_at = wallNow();
      }
      Object.assign(p, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null)));
      changed();
      return productOut(p);
    },
    archivedProducts: async () => store.products.filter((p) => p.stage === 'archived').sort((a, b) => a.name.localeCompare(b.name)).map((p) => productOut(p)),
    unarchiveProduct: async (id) => {
      const p = store.products.find((x) => x.id === id && x.stage === 'archived');
      if (!p) throw notFound();
      if (store.products.some((x) => x !== p && x.stage !== 'archived' && x.sku.toUpperCase() === p.sku.toUpperCase())) throw new ApiError(`Another product uses the SKU ${p.sku} now.`, 409);
      p.stage = 'active';
      changed();
    },
    suppliers: async () => {
      const info = settingsOf(store).suppliers, by = new Map<string, LocalProduct[]>();
      for (const p of E.activeProducts(store)) if (p.supplier?.trim()) by.set(p.supplier.trim(), [...(by.get(p.supplier.trim()) ?? []), p]);
      return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([name, ps]) => {
        const days = ps.map((p) => p.lead_time_days ?? 7).sort((a, b) => a - b);
        return { name, products: ps.length, lead_days: days[Math.floor(days.length / 2)], mixed: days[0] !== days[days.length - 1], contact: info[name]?.contact ?? '', note: info[name]?.note ?? '' };
      });
    },
    saveSupplier: async (name, v) => {
      const to = v.name.trim();
      if (!to) throw new ApiError('Give the supplier a name.', 400);
      for (const p of store.products) {
        if (p.supplier?.trim() !== name) continue;
        p.supplier = to;
        if (v.lead_days !== null) p.lead_time_days = Math.min(180, Math.max(0, Math.round(v.lead_days)));
      }
      for (const o of orders(store)) if (o.status === 'open' && o.supplier === name) o.supplier = to;
      const { [name]: _old, ...rest } = settingsOf(store).suppliers;
      const contact = v.contact.trim(), note = v.note.trim();
      saveSettings(store, { suppliers: contact || note ? { ...rest, [to]: { contact, note } } : rest }, wallNow());
      changed();
    },
    setLeadForAll: async (days) => {
      const ps = E.activeProducts(store);
      for (const p of ps) p.lead_time_days = Math.min(180, Math.max(0, Math.round(days)));
      changed();
      return { updated: ps.length };
    },
    syncTables: (input) => sync(input),
    lastImport: async () => {
      const u = store.lastImport;
      return u ? { file: u.file, at: new Date(u.at).toISOString(), sales: u.count, products: u.created.length } : null;
    },
    undoImport: async () => {
      const r = undoImport(store);
      if (!r) throw new ApiError('There’s no import to undo.', 400);
      changed();
      return r;
    },
    allSales: async () => {
      const names = new Map(store.products.map((p) => [p.id, p]));
      return [...store.sales].sort((a, b) => b.when - a.when).map((s) => ({
        date: new Date(s.when).toISOString().slice(0, 10), order: (s.order ?? '').startsWith('manual-') ? '' : (s.order ?? ''), channel: s.channel,
        sku: names.get(s.pid)?.sku ?? '', name: names.get(s.pid)?.name ?? '', quantity: s.qty, unit_price: s.price,
      }));
    },
    archiveProduct: async (id) => {
      const p = byId(id);
      if (p) p.stage = 'archived';
      changed();
    },
    adjustStock: async (id, delta, receiveIncoming = false) => {
      const p = byId(id);
      if (!p) throw notFound();
      p.stock_qty = Math.max(0, (p.stock_known ? p.stock_qty : 0) + delta);
      p.stock_known = true;
      p.counted_at ??= wallNow();
      if (receiveIncoming && delta > 0) {
        p.incoming_qty = Math.max(0, (p.incoming_qty ?? 0) - delta);
        receiveByHand(store, p.id, delta, wallNow());
      }
      changed();
      return productOut(p);
    },
    recordSale: async (productId, quantity, unitPrice, channel = '') => {
      const p = byId(productId);
      if (!p) throw notFound();
      const now = wallNow();
      const took = p.stock_known ? Math.min(quantity, Math.max(0, p.stock_qty)) : 0;
      p.stock_qty -= took;
      store.sales.push({ pid: p.id, qty: quantity, price: unitPrice ?? p.sell_price, when: now - 1000, channel, order: `manual-${now}`, took });
      changed();
      return { product_id: p.id, quantity };
    },
    undoSale: async (id) => {
      const s = store.sales[id];
      if (!s || !(s.order ?? '').startsWith('manual-')) throw notFound();
      store.sales.splice(id, 1);
      if (store.lastImport && id < store.lastImport.from) store.lastImport.from--;
      const p = store.products.find((x) => x.id === s.pid);
      if (p?.stock_known) p.stock_qty += s.took ?? s.qty;
      changed();
    },

    purchaseOrders: async () =>
      orders(store).filter((o) => o.status === 'open').sort((a, b) => a.due_at - b.due_at).map((o) => ({
        id: o.id, supplier: o.supplier, placed_at: iso(o.placed_at)!, due_at: iso(o.due_at)!, days_left: Math.ceil((o.due_at - wallNow()) / DAY),
        cost: o.items.reduce((x, it) => x + it.qty * it.cost, 0),
        items: o.items.map((it) => ({ id: it.pid, qty: it.qty, name: store.products.find((p) => p.id === it.pid)?.name ?? 'Removed product' })),
      })),
    placeOrder: async (supplier, items) => {
      if (!placeOrder(store, supplier, items, wallNow())) throw new ApiError('Pick at least one product and a quantity.', 400);
      changed();
    },
    closeOrder: async (id, how) => {
      if (!closeOrder(store, id, how, wallNow())) throw notFound();
      changed();
    },

    moneyReport: async () => moneyReport(store, wallNow()),
    goal: async () => goalProgress(store, wallNow()),
    setMonthCosts: async (month, costs) => {
      setMonthCosts(store, month, costs);
      changed();
    },

    backup: async () => storage.serialise({ store, plan, email: saved.email }),
    restore: async (raw) => {
      let next: LocalStore;
      try {
        next = storage.parse(raw).store;
      } catch {
        throw new ApiError("This isn't a StockPilot backup file. Pick the file called stockpilot-backup-….json.", 400);
      }
      store = next;
      changed();
      return { products: E.activeProducts(store).length, sales: store.sales.length };
    },

    forecasts: async () => forecasts(),
    importGuides: async () => ({ guides: CFG.guides, roles: CFG.role_labels }),
    importSamples: async () =>
      samples().map((s): SampleFile => ({ key: s.key, platform: s.platform, title: s.title, store_name: s.store_name, filename: s.files[0].name })),
    uploadFile: async (file) => {
      const buf = await storage.readPicked(file);
      if (buf.byteLength > 25 * 1024 * 1024) throw new ApiError('Files must be under 25 MB. Export a shorter date range.', 413);
      await pause();
      const tables = readFile(file.name, buf);
      await pause();
      await extractAll(tables, 0);
      return newJob(file.name, tables);
    },
    trySample: async (key) => {
      const { s, tables, shift } = await sampleTables(key);
      const preview = newJob(s.files.map((f) => f.name).join(' + '), tables, shift);
      sampleFor.set(preview.job_id, s);
      return preview;
    },
    previewImport: async (jobId, sheets) => {
      const job = jobs.get(jobId);
      if (!job) throw new ApiError('This upload has expired. Please choose the file again.', 400, 'import_error');
      withOverrides(job, sheets);
      const out = job.tables.map(sheetPreview);
      return { job_id: jobId, filename: job.filename, sheets: out, ready: out.some((s) => s.ready), replaces_demo: isDemo() };
    },
    confirmImport: async (jobId, sheets = [], src) => {
      const job = jobs.get(jobId);
      if (!job) throw new ApiError('This upload has expired. Please choose the file again.', 400, 'import_error');
      withOverrides(job, sheets);
      if (!job.tables.some((t) => t.x)) throw new ApiError('Pick the missing columns first.', 400, 'import_error');
      const s = sampleFor.get(jobId), empty = !store.products.length, cleared = leaveDemo();
      const res = applyJob(job, [], src);
      if (cleared && !s) res.summary.push('Cleared the demo store: from here it’s your own numbers.');
      if (s) nameStoreAfter(s);
      if (!s) store.demo = false;
      else if (empty || cleared) store.demo = true;
      jobs.delete(jobId);
      changed();
      return res;
    },
    setStockCounts: async (items) => {
      let updated = 0;
      for (const it of items) {
        const p = byId(it.id);
        if (!p) continue;
        p.stock_qty = Math.round(it.stock_qty);
        p.stock_known = true;
        p.counted_at = wallNow();
        updated++;
      }
      changed();
      return { updated };
    },
    setCosts: async (items) => {
      let updated = 0;
      for (const it of items) {
        const p = byId(it.id);
        if (!p) continue;
        p.cost_price = Math.max(0, it.cost_price);
        updated++;
      }
      changed();
      return { updated };
    },
    fees: async () => ({ fees: E.feeTable(store.user.fees), note: 'Typical rates for most categories. Change them to match your account.' }),
    saveFees: async (fees) => {
      store.user.fees = fees;
      changed();
      return { fees: E.feeTable(store.user.fees) };
    },
    ideas: async () =>
      store.products.filter((p) => p.stage === 'idea').sort((a, b) => b.created_at - a.created_at).map((p) => productOut(p)),
    addIdea: async (idea) => {
      if (store.products.some((p) => p.stage === 'idea' && p.name.toLowerCase() === idea.name.toLowerCase())) {
        throw new ApiError('This idea is already on your list.', 409, 'exists');
      }
      const p = E.addProduct(store, {
        sku: `IDEA-${String(store.nextId).padStart(4, '0')}`, name: idea.name, stage: 'idea', stock_known: false,
        sell_price: idea.est_price ?? 0, cost_price: idea.est_cost ?? 0, category: (idea.note ?? '').slice(0, 120), source: 'trends', created_at: wallNow(),
      });
      changed();
      return productOut(p);
    },
    startSelling: async (id, body) => {
      const p = store.products.find((x) => x.id === id && x.stage === 'idea');
      if (!p) throw notFound();
      if (body.sku) {
        if (store.products.some((x) => x.id !== p.id && x.stage !== 'archived' && x.sku === body.sku)) throw new ApiError(`SKU ${body.sku} is already used.`, 409, 'sku_taken');
        p.sku = body.sku;
      } else if (p.sku.startsWith('IDEA-')) p.sku = `NEW-${p.sku.slice(5)}`;
      if (body.sell_price !== undefined) p.sell_price = body.sell_price;
      if (body.cost_price !== undefined) p.cost_price = body.cost_price;
      if (body.stock_qty !== undefined) {
        p.stock_qty = body.stock_qty;
        p.stock_known = true;
        p.counted_at = wallNow();
      }
      if (body.fulfilment === 'own_stock' || body.fulfilment === 'dropship') p.fulfilment = body.fulfilment;
      p.stage = 'active';
      changed();
      return productOut(p);
    },
    removeIdea: async (id) => {
      store.products = store.products.filter((p) => !(p.id === id && p.stage === 'idea'));
      changed();
    },
    insights: async () => insightsData(),
    plan: async (): Promise<SmartPlan> => {
      const F = await forecastsRaw(), ins = insightsData();
      const plan = E.smartPlan(F, E.dashboard(store, wallNow()), ins.focus, ins.bundles, store.user.currency || 'USD', new Date(wallNow()).toISOString().slice(0, 10), 1000);
      const ids = new Map(E.activeProducts(store).map((p) => [p.sku, p.id]));
      return { ...plan, actions: plan.actions.map((a: BriefAction) => ({ ...a, product_id: a.sku ? ids.get(a.sku) : undefined })), products: F.items.length, store_forecast: F.store, events: F.events, locked_count: F.locked_count };
    },
    trendLibrary: async (): Promise<TrendLibrary> => {
      const lib = await latestTrends(), t = (store.user.niche || '').toLowerCase();
      let match: string | null = null, best = 0;
      for (const n of lib.niches) {
        const score = n.keywords.filter((k) => t.includes(k)).length;
        if (score > best) [match, best] = [n.key, score];
      }
      const full = lib as unknown as Omit<TrendLibrary, 'match'>, day = new Date(wallNow()).toISOString().slice(0, 10);
      // Seasonal picks disappear once their season is over.
      const niches = full.niches.map((n) => ({ ...n, items: n.items.filter((it) => !it.until || it.until >= day) })).filter((n) => n.items.length);
      return { ...full, niches, match, events: E.upcomingEvents(wallNow(), 26).slice(0, 3) };
    },
    seedDemo: async (key = 'ebay') => {
      const { s, tables, shift } = await sampleTables(key);
      store = E.newStore();
      applyJob({ filename: 'demo', tables, shift });
      nameStoreAfter(s);
      store.lastImport = null; // a demo store is replaced, not undone
      store.demo = true;
      changed();
      return { products: E.activeProducts(store).length, sales: store.sales.length };
    },

    leaks: async (): Promise<LeakReport> => {
      const b = await brainState(), all = b.leaks;
      if (plan === 'pro') return all;
      return { ...all, items: all.items.slice(0, FREE_LEAKS), locked_count: Math.max(0, all.items.length - FREE_LEAKS) };
    },
    findings: async () => {
      const b = await brainState();
      return findFindings(b.facts, b.leaks);
    },
    alerts: async () => {
      const b = await brainState();
      const r = findAlerts(b.facts, b.leaks), { muted } = settingsOf(store);
      if (!muted.length) return r;
      const items = r.items.filter((a) => !muted.includes(alertKind(a.id) as never));
      const counts = { urgent: 0, warning: 0, good: 0, info: 0 };
      for (const a of items) counts[a.severity]++;
      return { ...r, items, counts };
    },
    askBrain: async (question, ctx) => {
      const b = await brainState();
      return brainAsk(question, b.facts, ctx, { freeLimit: FREE_PRODUCTS, proLimit: PRO_PRODUCTS });
    },

    weeklyBrief: async () => { throw needsServer(); },
    trendScout: async () => { throw needsServer(); },
    productCheck: async () => { throw needsServer(); },
    ask: async () => { throw needsServer(); },
    listing: async () => { throw needsServer(); },
    reports: async () => [],
  };
  const sampleFor = new Map<number, SampleBundle>();

  /** The newest version of a linked sheet, or what changed in a connected shop. */
  async function sync(input: SyncInput): Promise<SyncResult> {
    const tables = input.file
      ? readFile(input.file.name, input.file.data)
      : input.tables!.filter((t) => t.rows.length > 1).map((t) => ({ ...t, a: E.analyse(t.rows), x: null as Extracted | null }));
    await extractAll(tables, 0);
    const job: Job = { filename: input.name, tables, shift: 0 };
    const cleared = leaveDemo(), last = store.lastImport ?? null, first = !store.products.length, sales = store.sales.length;
    if (input.shop) {
      if (!store.user.store_name) store.user.store_name = input.shop.name.slice(0, 60);
      if (first && (CURRENCIES as readonly string[]).includes(input.shop.currency)) store.user.currency = input.shop.currency;
    }
    let removed = 0;
    if (input.file) {
      withOverrides(job, input.sheets ?? []);
      const had = store.sales.some((s) => s.src === input.id);
      if (had && !job.tables.some((t) => t.x?.orders.length)) throw new ApiError('The sheet has no sales in it any more, so we kept the numbers you had.', 400, 'import_error');
      removed = removeSales(store, (s) => s.src === input.id);
      applyJob(job, [], input.id);
    } else {
      // An order that changed (part refunded, cancelled) comes in again as it is now.
      removed = removeOrders(store, input.platform!, new Set(input.refs));
      for (const ref of input.refs ?? []) store.keys.delete(orderMark(input.platform!, ref));
      // Sales first: the shop's own stock count already has them off.
      for (const kind of ['orders', 'stock']) {
        const part = tables.filter((t) => t.a.kind === kind && t.x);
        if (part.length) applyJob({ ...job, tables: part });
      }
      for (const ref of input.refs ?? []) store.keys.add(orderMark(input.platform!, ref));
    }
    // "Undo last import" stays with the file the seller picked themselves.
    store.lastImport = last;
    store.demo = false;
    changed();
    const cur = store.user.currency || 'USD';
    return {
      sales: Math.max(0, store.sales.length - sales), removed, products: E.activeProducts(store).length, cleared,
      currency: input.shop && input.shop.currency && input.shop.currency !== cur ? input.shop.currency : null,
    };
  }

  /** The newest trends list we have: downloaded (when online), else the last download, else the one in the app. */
  async function latestTrends(): Promise<typeof CFG.trend_library> {
    const bundled = CFG.trend_library;
    const cached = await storage.loadTrends();
    let best = cached && isLibrary(cached.lib) && cached.lib.researched_on >= bundled.researched_on ? cached.lib : bundled;
    if (TRENDS_URL && (!cached || Date.now() - cached.fetchedAt > TRENDS_MAX_AGE)) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch(TRENDS_URL, { signal: ctrl.signal });
        clearTimeout(timer);
        const remote: unknown = res.ok ? await res.json() : null;
        if (isLibrary(remote)) {
          await storage.saveTrends({ fetchedAt: Date.now(), lib: remote });
          if (remote.researched_on >= best.researched_on) best = remote;
        }
      } catch {
        // Offline or slow: use what we have.
      }
    }
    return best;
  }

  return {
    api,
    flush: storage.flush,
    setPlan: (p) => {
      plan = p;
      changed();
    },
  };
}

export const wipeLocal = storage.wipe;

/** A downloaded trends list must have the shape the app expects before we show it. */
function isLibrary(v: unknown): v is typeof CFG.trend_library {
  const lib = v as { researched_on?: unknown; niches?: unknown; holiday?: unknown } | null;
  return (
    !!lib &&
    typeof lib.researched_on === 'string' &&
    !!lib.holiday &&
    Array.isArray(lib.niches) &&
    lib.niches.length > 0 &&
    lib.niches.every(
      (n: { key?: unknown; name?: unknown; keywords?: unknown; summary?: unknown; items?: unknown }) =>
        typeof n.key === 'string' && typeof n.name === 'string' && Array.isArray(n.keywords) && Array.isArray(n.items) &&
        (n.items as { name?: unknown; source?: unknown }[]).every((it) => typeof it.name === 'string' && typeof it.source === 'string'),
    )
  );
}
