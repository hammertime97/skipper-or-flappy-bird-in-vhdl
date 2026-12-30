/**
 * The import, forecasting and insight engine shared with the web preview (preview/engine.js),
 * so the app can run entirely on the phone with no server.
 */
import './engine-setup';
import './generated/engine.js';

import type { MonthCosts, PurchaseOrder } from './ledger';
import type { StoreSettings } from './settings';
import type { LastImport } from './undo';

export type Row = string[];
export interface Analysis {
  platform: string;
  kind: 'orders' | 'stock';
  header_row: number;
  columns: string[];
  mapping: Record<string, number>;
  missing: string[];
  confident: boolean;
  guessed?: boolean;
}
export interface Extracted {
  orders: { key: string; sku: string; name: string; quantity: number; unit_price: number | null; when: number; order_ref: string; channel: string; import_key: string }[];
  stock: { key: string; sku: string; name: string; stock: number | null; cost: number | null; price: number | null; lead_time_days?: number | null }[];
  skipped_cancelled: number;
  skipped_invalid: number;
  /** Order numbers that were cancelled or refunded. */
  cancelled: string[];
}
export interface LocalProduct {
  id: number;
  sku: string;
  name: string;
  category: string;
  cost_price: number;
  sell_price: number;
  stock_qty: number;
  incoming_qty: number;
  lead_time_days: number;
  supplier: string;
  fulfilment: 'own_stock' | 'dropship';
  stock_known: boolean;
  stage: 'active' | 'idea' | 'archived';
  source: string;
  created_at: number;
  /** When the stock count was last known to be right; later sales come off it on import. */
  counted_at?: number;
}
export interface LocalSale {
  pid: number;
  qty: number;
  price: number;
  when: number;
  channel: string;
  order: string;
  /** How many came off the stock count, so taking the sale back returns exactly that. */
  took?: number;
  /** From a linked sheet: which one, and the sale's import key, so a newer version of the sheet replaces it. */
  src?: string;
  key?: string;
}
export interface LocalStore {
  products: LocalProduct[];
  sales: LocalSale[];
  keys: Set<string>;
  nextId: number;
  /** Supplier orders the seller marked as placed. */
  orders?: PurchaseOrder[];
  /** The seller's own monthly costs, by month ("2026-11"). */
  costs?: Record<string, MonthCosts>;
  user: { niche: string; market: string; currency: string; store_name: string; fees: Record<string, { pct: number; fixed: number }>; settings?: StoreSettings };
  lastImport?: LastImport | null;
  /** Made-up numbers from a sample: cleared when the seller brings their own. */
  demo?: boolean;
  /** Linked sheets: the stock and prices they had last time, so only what changed there changes here. */
  sheets?: Record<string, Record<string, string>>;
}

export const Engine = (globalThis as any).Engine as {
  ImportProblem: new (message: string) => Error;
  readTables: (name: string, buf: ArrayBuffer) => { sheet: string; rows: Row[] }[];
  analyse: (rows: Row[]) => Analysis;
  extract: (rows: Row[], a: Analysis) => Extracted;
  summary: (a: Analysis, x: Extracted, now: number) => { headline: string; notes: string[] };
  describe: (a: Analysis) => { role: string; label: string; column: string }[];
  missingFor: (kind: string, mapping: Record<string, number>) => string[];
  newStore: () => LocalStore;
  addProduct: (store: LocalStore, fields: Partial<LocalProduct>) => LocalProduct;
  applyImport: (store: LocalStore, sheets: { a: Analysis; x: Extracted }[], now?: number) => any;
  feeTable: (fees: LocalStore['user']['fees']) => Record<string, { label: string; pct: number; fixed: number }>;
  channelKey: (channel: string) => string;
  productStats: (store: LocalStore, products: LocalProduct[], now: number) => Record<number, any>;
  activeProducts: (store: LocalStore) => LocalProduct[];
  dashboard: (store: LocalStore, now: number) => any;
  forecasts: (store: LocalStore, now: number, maxProducts: number | null, horizon?: number, cache?: Map<string, unknown> | null, histEnd?: number) => any;
  productForecast: (
    store: LocalStore, p: LocalProduct, now: number, horizon?: number, cache?: Map<string, unknown> | null, pts?: [number, number][] | null, histEnd?: number,
  ) => { history: number[]; fc: any; plan: any };
  salesByProduct: (store: LocalStore) => Map<number, [number, number][]>;
  rank: (store: LocalStore, products: LocalProduct[], now: number) => LocalProduct[];
  justAdded: (p: LocalProduct, sold: boolean, now: number) => boolean;
  upcomingEvents: (now: number, weeks?: number) => any[];
  focusList: (store: LocalStore, products: LocalProduct[], now: number) => any;
  bundles: (store: LocalStore, products: LocalProduct[], now: number) => any;
  smartPlan: (forecast: any, dash: any, focus: any, bundles: any, currency: string, today: string, maxActions?: number) => any;
  DAY: number;
};
export const ENGINE_CONFIG = (globalThis as any).ENGINE_CONFIG as {
  role_labels: Record<string, string>;
  platform_names: Record<string, string>;
  guides: any[];
  trend_library: { researched_on: string; niches: { key: string; keywords: string[] }[]; holiday: unknown };
};
