import type {
  BillingStatus,
  FeeRate,
  ImportGuide,
  ImportPreview,
  ImportResult,
  Insights,
  SmartPlan,
  SyncResult,
  TrendLibrary,
  SampleFile,
  ChatTurn,
  Dashboard,
  ForecastResponse,
  ListingPlatform,
  ListingReport,
  OpenOrder,
  SaleRow,
  Supplier,
  Product,
  ProductCheckReport,
  ProductDetail,
  TrendReport,
  User,
  WeeklyBriefReport,
} from './types';

import type { AlertReport } from '@/local/brain/alerts';
import type { Answer, AskContext } from '@/local/brain/ask';
import type { FindingReport } from '@/local/brain/findings';
import type { LeakReport } from '@/local/brain/leaks';
import type { GoalProgress, MonthCosts, MonthReport } from '@/local/ledger';
import type { SyncInput } from '@/local/api';
import type { StoreSettings } from '@/local/settings';

import { ApiError } from './api-error';

export { ApiError };

/**
 * The StockPilot server, if this build has one. Without it the app runs entirely on the phone
 * (on-phone mode): everything works except accounts and the AI features.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/$/, '');
export const SERVER_ENABLED = API_URL.length > 0;

/**
 * The public web demo (EXPO_PUBLIC_DEMO=1): opens straight into the big sample store with Pro on,
 * and shows where to get the app (EXPO_PUBLIC_GET_APP_URL).
 */
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
export const GET_APP_URL = (process.env.EXPO_PUBLIC_GET_APP_URL ?? '').trim();

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0);
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    const detail = data?.detail;
    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      throw new ApiError(detail.message ?? 'Something went wrong', res.status, detail.code);
    }
    if (Array.isArray(detail)) {
      // FastAPI validation errors
      throw new ApiError(detail.map((d: { msg: string }) => d.msg).join('\n'), res.status, 'validation');
    }
    throw new ApiError(typeof detail === 'string' ? detail : 'Something went wrong', res.status);
  }
  return data as T;
}

const onPhoneOnly = () => new ApiError('This works in on-phone mode (Settings → Use on this phone).', 501, 'on_phone_only');

export type ProductInput = Omit<Product, 'id' | 'archived' | 'created_at' | 'stock_known' | 'stage' | 'source'> & { stock_known?: boolean };

const remoteApi = {
  register: (email: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/auth/register', { email, password }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('POST', '/auth/login', { email, password }),
  me: () => request<User>('GET', '/me'),
  updateMe: (patch: Partial<Pick<User, 'store_name' | 'niche' | 'target_market' | 'currency'>> & { settings?: Partial<StoreSettings> }) =>
    request<User>('PATCH', '/me', patch),
  billing: () => request<BillingStatus>('GET', '/billing/status'),

  dashboard: () => request<Dashboard>('GET', '/dashboard'),
  products: (q = '') => request<Product[]>('GET', `/products${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  product: (id: number) => request<ProductDetail>('GET', `/products/${id}`),
  createProduct: (p: ProductInput) => request<Product>('POST', '/products', p),
  updateProduct: (id: number, patch: Partial<ProductInput>) => request<Product>('PATCH', `/products/${id}`, patch),
  archiveProduct: (id: number) => request<void>('DELETE', `/products/${id}`),
  adjustStock: (id: number, delta: number, receiveIncoming = false) =>
    request<Product>('POST', `/products/${id}/stock`, { delta, receive_incoming: receiveIncoming }),
  recordSale: (productId: number, quantity: number, unitPrice?: number, channel = '') =>
    request('POST', '/sales', { product_id: productId, quantity, unit_price: unitPrice, channel }),
  forecasts: (horizon = 4) => request<ForecastResponse>('GET', `/forecasts?horizon=${horizon}`),
  importGuides: () => request<{ guides: ImportGuide[]; roles: Record<string, string> }>('GET', '/import/guides'),
  importSamples: () => request<SampleFile[]>('GET', '/import/samples'),
  uploadFile: (file: { uri: string; name: string; mimeType?: string; file?: Blob }) => {
    const form = new FormData();
    // React Native's FormData accepts { uri, name, type } file parts.
    form.append('file', { uri: file.uri, name: file.name, type: file.mimeType ?? 'text/csv' } as unknown as Blob);
    return request<ImportPreview>('POST', '/import/upload', undefined, form);
  },
  trySample: (key: string) => request<ImportPreview>('POST', `/import/samples/${key}/try`),
  confirmImport: (
    jobId: number,
    sheets: { index: number; skip?: boolean; kind?: string; mapping?: Record<string, string | null> }[] = [],
    /** On-phone mode: the linked sheet this file came from. */
    _src?: string,
  ) => request<ImportResult>('POST', `/import/${jobId}/confirm`, { sheets }),
  /** The same file read with other columns. */
  previewImport: (_jobId: number, _sheets: { index: number; kind?: string; mapping?: Record<string, string | null> }[]): Promise<ImportPreview> => Promise.reject(onPhoneOnly()),
  /** The newest numbers from a connected shop or linked sheet. */
  syncTables: (_input: SyncInput): Promise<SyncResult> => Promise.reject(onPhoneOnly()),
  setStockCounts: (items: { id: number; stock_qty: number }[]) =>
    request<{ updated: number }>('POST', '/products/stock-counts', { items }),
  setCosts: (items: { id: number; cost_price: number }[]) => request<{ updated: number }>('POST', '/products/costs', { items }),
  fees: () => request<{ fees: Record<string, FeeRate>; note: string }>('GET', '/me/fees'),
  saveFees: (fees: Record<string, { pct: number; fixed: number }>) =>
    request<{ fees: Record<string, FeeRate> }>('PUT', '/me/fees', fees),
  ideas: () => request<Product[]>('GET', '/ai/ideas'),
  addIdea: (idea: { name: string; est_price?: number; est_cost?: number; note?: string; report_id?: number }) =>
    request<Product>('POST', '/ai/ideas', idea),
  startSelling: (id: number, body: { sku?: string; sell_price?: number; cost_price?: number; stock_qty?: number; fulfilment?: string }) =>
    request<Product>('POST', `/ai/ideas/${id}/start-selling`, body),
  removeIdea: (id: number) => request<void>('DELETE', `/ai/ideas/${id}`),
  insights: () => request<Insights>('GET', '/insights'),
  plan: () => request<SmartPlan>('GET', '/plan'),
  trendLibrary: () => request<TrendLibrary>('GET', '/trends/library'),
  /** Replace the data with a demo store; on the phone, `key` picks which sample store (e.g. "bigstore"). */
  seedDemo: (key?: string) => request<{ products: number; sales: number }>('POST', `/demo/seed${key ? `?store=${encodeURIComponent(key)}` : ''}`),

  // The on-phone brain. A server build answers these on the phone too (see setLocalApi); here they say so.
  leaks: (): Promise<LeakReport> => Promise.reject(onPhoneOnly()),
  /** The few facts worth showing right after a first import. */
  findings: (): Promise<FindingReport> => Promise.reject(onPhoneOnly()),
  alerts: (): Promise<AlertReport> => Promise.reject(onPhoneOnly()),
  /** Supplier orders the seller placed: they count as on the way until they arrive. */
  purchaseOrders: (): Promise<OpenOrder[]> => Promise.reject(onPhoneOnly()),
  placeOrder: (_supplier: string, _items: { id: number; qty: number }[]): Promise<void> => Promise.reject(onPhoneOnly()),
  closeOrder: (_id: number, _how: 'arrived' | 'cancelled'): Promise<void> => Promise.reject(onPhoneOnly()),
  /** Take back a sale recorded by hand (id from recent_sales). */
  undoSale: (_id: number): Promise<void> => Promise.reject(onPhoneOnly()),
  /** Month by month, what's left after fees, products, ads and other costs. */
  moneyReport: (): Promise<MonthReport[]> => Promise.reject(onPhoneOnly()),
  setMonthCosts: (_month: string, _costs: MonthCosts): Promise<void> => Promise.reject(onPhoneOnly()),
  /** This month against the goal in Settings (null without one). */
  goal: (): Promise<GoalProgress | null> => Promise.reject(onPhoneOnly()),
  suppliers: (): Promise<Supplier[]> => Promise.reject(onPhoneOnly()),
  /** Renames a supplier, sets its contact, and gives all its products one delivery time (null leaves those alone). */
  saveSupplier: (_name: string, _v: { name: string; lead_days: number | null; contact: string; note: string }): Promise<void> => Promise.reject(onPhoneOnly()),
  /** Gives every product the same delivery time. */
  setLeadForAll: (_days: number): Promise<{ updated: number }> => Promise.reject(onPhoneOnly()),
  archivedProducts: (): Promise<Product[]> => Promise.reject(onPhoneOnly()),
  unarchiveProduct: (_id: number): Promise<void> => Promise.reject(onPhoneOnly()),
  lastImport: (): Promise<{ file: string; at: string; sales: number; products: number } | null> => Promise.reject(onPhoneOnly()),
  undoImport: (): Promise<{ sales: number; products: number; src?: string }> => Promise.reject(onPhoneOnly()),
  /** Every sale, newest first, for exporting. */
  allSales: (): Promise<SaleRow[]> => Promise.reject(onPhoneOnly()),
  /** Everything on this phone as one file, and back again. */
  backup: (): Promise<string> => Promise.reject(onPhoneOnly()),
  restore: (_raw: string): Promise<{ products: number; sales: number }> => Promise.reject(onPhoneOnly()),
  askBrain: (_question: string, _ctx: AskContext | null): Promise<Answer> => Promise.reject(onPhoneOnly()),

  weeklyBrief: () => request<WeeklyBriefReport>('POST', '/ai/weekly-brief'),
  trendScout: (niche?: string, market?: string) =>
    request<TrendReport>('POST', '/ai/trend-scout', { niche: niche || null, market: market || null }),
  productCheck: (idea: string, unitCost?: number, sellPrice?: number) =>
    request<ProductCheckReport>('POST', '/ai/product-check', { idea, unit_cost: unitCost, sell_price: sellPrice }),
  ask: (question: string, history: ChatTurn[]) =>
    request<{ id: number; answer: string }>('POST', '/ai/assistant', { question, history }),
  listing: (input: { product_id?: number; name?: string; details?: string; platform: ListingPlatform; tone?: string }) =>
    request<ListingReport>('POST', '/ai/listing', input),
  reports: <T>(kind: string, limit = 10) => request<T[]>('GET', `/ai/reports?kind=${kind}&limit=${limit}`),
};

export type RemoteApi = typeof remoteApi;

// On-phone mode: the same calls answered by the shared engine on the device, with no server.
let local: RemoteApi | null = null;

export function setLocalApi(impl: RemoteApi | null) {
  local = impl;
}

export function isLocalMode(): boolean {
  return local !== null;
}

/** Every screen calls this; it goes to the server, or to the on-phone engine in on-phone mode. */
export const api = Object.fromEntries(
  (Object.keys(remoteApi) as (keyof RemoteApi)[]).map((k) => [
    k,
    (...args: unknown[]) => ((local ?? remoteApi)[k] as (...a: unknown[]) => unknown)(...args),
  ]),
) as RemoteApi;
