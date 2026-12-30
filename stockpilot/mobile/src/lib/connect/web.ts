/** Talking to the seller's own shop or sheet, straight from the phone. */
import { ApiError } from '../api-error';

export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  status: number;
  ok: boolean;
  url?: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

export const problem = (message: string, code = 'connection') => new ApiError(message, 400, code);

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One request, with a time limit, tried again when the other side is busy or the line drops. */
export async function call(fetch: Fetch, url: string, init: Parameters<Fetch>[1] = {}, pause = 1500) {
  for (let n = 1; ; n++) {
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 45_000);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      if ((res.status !== 429 && res.status < 500) || n === 4) return res;
      const after = Number(res.headers.get('retry-after'));
      await wait(Math.min(20_000, after > 0 ? after * 1000 : pause * n));
    } catch {
      if (n >= 3) throw problem('Can’t reach it right now. Check your internet connection and the address, then try again.', 'offline');
      await wait(pause * n);
    } finally {
      clearTimeout(timer);
    }
  }
}

export function json<T>(text: string): T | null {
  try {
    return JSON.parse(text.replace(/^\ufeff/, '')) as T;
  } catch {
    return null;
  }
}

/** The first time we read a shop we go two years back: enough for seasons, and quick enough on a phone. */
export const firstDay = () => new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10);

/** A clock time as the engine reads it: "2026-10-03 14:22:05". */
export const clock = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i += 3) {
    const [a, b, c] = [s.charCodeAt(i), s.charCodeAt(i + 1), s.charCodeAt(i + 2)];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b || 0) >> 4)] + (Number.isNaN(b) ? '=' : B64[((b & 15) << 2) | ((c || 0) >> 6)]) + (Number.isNaN(c) ? '=' : B64[c & 63]);
  }
  return out;
}

/** What a shop sends: its orders and products as tables the import engine already understands. */
export interface Pulled {
  tables: { sheet: string; rows: string[][] }[];
  refs: string[];
  shop: { name: string; currency: string };
}
