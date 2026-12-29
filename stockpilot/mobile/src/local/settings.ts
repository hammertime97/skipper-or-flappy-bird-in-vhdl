/** The seller's own rules for their store. Saved with the store's data, so a backup carries them to a new phone. */
import type { LocalStore } from './engine';
import type { MonthCosts } from './ledger';

export type AlertKind = 'stock' | 'sales' | 'money' | 'events' | 'setup';

export interface SupplierInfo {
  /** WhatsApp number or email, used by "Send order". */
  contact: string;
  note: string;
}

export interface StoreSettings {
  /** What they want to have left each month. 0 = no goal. */
  goal: number;
  /** Share of the profit to put aside for tax, in percent. */
  taxPct: number;
  /** Costs that come back every month, used for months without costs of their own. */
  monthly: MonthCosts;
  /** The month ("2026-11") the regular costs start counting from. */
  monthlyFrom: string;
  /** Delivery time given to new products. */
  leadDays: number;
  /** Weeks of sales one supplier order should last after it arrives. */
  coverWeeks: number;
  /** Order this many days earlier than needed, in case a delivery is late. */
  bufferDays: number;
  /** Added to every supplier message: delivery address, account number… */
  orderNote: string;
  suppliers: Record<string, SupplierInfo>;
  /** Kinds of alerts the seller doesn't want. */
  muted: AlertKind[];
}

export const SETTINGS: StoreSettings = {
  goal: 0, taxPct: 0, monthly: { ads: 0, shipping: 0, other: 0 }, monthlyFrom: '', leadDays: 7, coverWeeks: 2, bufferDays: 0,
  orderNote: '', suppliers: {}, muted: [],
};

export const settingsOf = (s: LocalStore): StoreSettings => ({ ...SETTINGS, ...(s.user.settings ?? {}) });

const within = (v: unknown, min: number, max: number, was: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : was);

/** Saves a change, keeping every number in a range the forecasts can work with. `now` decides which month regular costs change from. */
export function saveSettings(s: LocalStore, patch: Partial<StoreSettings>, now: number) {
  const old = settingsOf(s), n = { ...old, ...patch };
  if (patch.monthly) {
    // Months already over keep the costs they had.
    const d = new Date(now), month = d.toISOString().slice(0, 7);
    if (old.monthly.ads + old.monthly.shipping + old.monthly.other > 0 && old.monthlyFrom) {
      for (let y = +old.monthlyFrom.slice(0, 4), m = +old.monthlyFrom.slice(5, 7); ; m === 12 ? (y++, (m = 1)) : m++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        if (key >= month) break;
        (s.costs ??= {})[key] ??= { ...old.monthly };
      }
    }
    n.monthlyFrom = month;
  }
  s.user.settings = {
    ...n,
    goal: within(n.goal, 0, 1e12, old.goal), taxPct: within(n.taxPct, 0, 100, old.taxPct),
    leadDays: Math.round(within(n.leadDays, 0, 180, old.leadDays)), coverWeeks: within(n.coverWeeks, 1, 26, old.coverWeeks),
    bufferDays: Math.round(within(n.bufferDays, 0, 60, old.bufferDays)),
    monthly: { ads: within(n.monthly.ads, 0, 1e12, 0), shipping: within(n.monthly.shipping, 0, 1e12, 0), other: within(n.monthly.other, 0, 1e12, 0) },
  };
}

const KIND: [RegExp, AlertKind][] = [
  [/^(order-|late:|dropship:)/, 'stock'], [/^(drop:|spike:|store-)/, 'sales'], [/^(loss:|slip:|cash:)/, 'money'], [/^event:/, 'events'], [/^setup-/, 'setup'],
];
export const alertKind = (id: string): AlertKind | null => KIND.find(([re]) => re.test(id))?.[1] ?? null;
