/** Amounts of money. From 100 up, whole numbers: easier to read at a glance. For a product's price use price(). */
export function money(value: number, currency = 'USD', compact = false): string {
  const digits = compact || Math.abs(value) >= 100 || Number.isInteger(value) ? 0 : 2;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      notation: compact ? 'compact' : 'standard',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(Math.abs(value) < 0.005 ? 0 : value);
  } catch {
    return `${currency} ${value.toFixed(digits)}`;
  }
}

/** A price tag, always exact: "$149.99". */
export function price(value: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

/** Currencies sellers can pick (ISO codes). A list, not free text, so a typo can't break every price. */
export const CURRENCIES = [
  'USD', 'GBP', 'EUR', 'CAD', 'AUD', 'NZD', 'AED', 'SAR', 'INR', 'PKR', 'NGN', 'ZAR', 'KES', 'EGP', 'TRY', 'MXN', 'BRL',
  'JPY', 'CNY', 'HKD', 'SGD', 'MYR', 'IDR', 'PHP', 'THB', 'VND', 'KRW', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'ILS',
] as const;

const CURRENCY_NAMES: Record<(typeof CURRENCIES)[number], string> = {
  USD: 'US dollar', GBP: 'British pound', EUR: 'Euro', CAD: 'Canadian dollar', AUD: 'Australian dollar', NZD: 'New Zealand dollar', AED: 'UAE dirham', SAR: 'Saudi riyal',
  INR: 'Indian rupee', PKR: 'Pakistani rupee', NGN: 'Nigerian naira', ZAR: 'South African rand', KES: 'Kenyan shilling', EGP: 'Egyptian pound', TRY: 'Turkish lira',
  MXN: 'Mexican peso', BRL: 'Brazilian real', JPY: 'Japanese yen', CNY: 'Chinese yuan', HKD: 'Hong Kong dollar', SGD: 'Singapore dollar', MYR: 'Malaysian ringgit',
  IDR: 'Indonesian rupiah', PHP: 'Philippine peso', THB: 'Thai baht', VND: 'Vietnamese dong', KRW: 'South Korean won', CHF: 'Swiss franc', SEK: 'Swedish krona',
  NOK: 'Norwegian krone', DKK: 'Danish krone', PLN: 'Polish zloty', CZK: 'Czech koruna', HUF: 'Hungarian forint', ILS: 'Israeli shekel',
};
export const currencyName = (code: string) => CURRENCY_NAMES[code as keyof typeof CURRENCY_NAMES] ?? code;

/** "9:00 AM" or "09:00", the way the phone writes times. */
export const hourLabel = (hour: number) => new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function num(value: number, digits = 0): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
}

export function pct(value: number | null | undefined, signed = true): string {
  if (value === null || value === undefined) return '–';
  const s = `${Math.round(value * 100)}%`;
  return signed && value > 0 ? `+${s}` : s;
}

/** "Nov 3". Dates in the app are the seller's own days, so they're never shifted to another time zone. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** "November 2026" from "2026-11". */
export function monthName(month: string, year = true): string {
  return new Date(`${month}-15T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC', ...(year ? { year: 'numeric' } : {}) });
}

/** Today on the phone's calendar, e.g. "2026-11-03". */
export function today(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** A number typed by a person: "12.50", "12,50" and "1,200" all work. Empty or not a number: null. */
export function parseNum(v: string): number | null {
  let s = v.replace(/[^\d.,-]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (/^-?[1-9]\d{0,2}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return s && Number.isFinite(n) ? n : null;
}

/** "about 3 a week", "about 2 a month": slow sellers read better per month. */
export function pace(perWeek: number): string {
  if (perWeek >= 1.5) return `${num(perWeek)} a week`;
  const month = Math.round(perWeek * 4.3);
  return month >= 1 ? `${month} a month` : 'less than 1 a month';
}

export const count = (n: number, word: string, many = `${word}s`) => `${num(n)} ${n === 1 ? word : many}`;

export function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/** "today" when the date has passed or is today, else "by Tue 3 Nov". */
export function orderWhen(iso: string): string {
  if (iso <= today()) return 'today';
  return `by ${new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
}

const CHANNELS: Record<string, string> = { ebay: 'eBay', amazon: 'Amazon', etsy: 'Etsy', tiktok: 'TikTok Shop', shopify: 'Shopify', other: 'Other' };
export const channelName = (c: string) => CHANNELS[c.toLowerCase()] ?? (c || 'Direct');
