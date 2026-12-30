/** Keeps the on-phone store in a JSON file in the app's private documents folder (localStorage on web). */
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { Engine, type LocalStore } from './engine';

const FILE_NAME = 'stockpilot-local.json';
// The save before the latest one: if the phone dies halfway through a save, the app opens this instead of starting empty.
const PREVIOUS = 'stockpilot-local.previous.json';
const WEB_KEY = 'stockpilot.local';

export interface Saved {
  store: LocalStore;
  plan: 'free' | 'pro';
  email: string;
}

export function serialise(s: Saved): string {
  const st = s.store;
  return JSON.stringify({
    plan: s.plan,
    email: s.email,
    products: st.products,
    sales: st.sales.map((x) => {
      const row: unknown[] = [x.pid, x.qty, x.price, x.when, x.channel, x.order];
      if (x.src) row.push(x.took ?? null, x.src, x.key);
      else if (x.took !== undefined) row.push(x.took);
      return row;
    }),
    keys: [...st.keys],
    nextId: st.nextId,
    user: st.user,
    orders: st.orders ?? [],
    costs: st.costs ?? {},
    lastImport: st.lastImport ?? null,
    demo: st.demo,
    sheets: st.sheets,
  });
}

export function parse(raw: string): Saved {
  const d = JSON.parse(raw);
  if (!d || !Array.isArray(d.products) || !Array.isArray(d.sales)) throw new Error('Not a StockPilot data file');
  const st = Engine.newStore();
  st.products = d.products ?? [];
  st.sales = (d.sales ?? []).map(([pid, qty, price, when, channel, order, took, src, key]: [number, number, number, number, string, string, (number | null)?, string?, string?]) => ({
    pid, qty, price, when, channel, order, ...(took == null ? {} : { took }), ...(src ? { src, key } : {}),
  }));
  st.keys = new Set(d.keys ?? []);
  st.nextId = d.nextId ?? 1;
  st.user = { ...st.user, ...(d.user ?? {}) };
  st.orders = d.orders ?? [];
  st.costs = d.costs ?? {};
  st.lastImport = d.lastImport ?? null;
  st.demo = d.demo;
  st.sheets = d.sheets;
  return { store: st, plan: d.plan === 'pro' ? 'pro' : 'free', email: d.email ?? '' };
}

export async function load(): Promise<Saved | null> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(WEB_KEY);
      return raw ? parse(raw) : null;
    }
    for (const name of [FILE_NAME, PREVIOUS]) {
      try {
        const f = new File(Paths.document, name);
        if (f.exists) return parse(await f.text());
      } catch (e) {
        console.warn(`Could not read ${name}`, e);
        // Set the broken file aside, so the next save doesn't copy it over the good one.
        try {
          await new File(Paths.document, name).move(new File(Paths.document, `${name}.broken`), { overwrite: true });
        } catch {
          // It stays where it is.
        }
      }
    }
    return null;
  } catch (e) {
    console.warn('Could not read the on-phone store', e);
    return null;
  }
}

let pending: ReturnType<typeof setTimeout> | null = null;
let unsaved: Saved | null = null;
let writing: Promise<void> = Promise.resolve();

/** Save soon (several changes in a row are written once). */
export function save(s: Saved) {
  unsaved = s;
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => void flush(), 300);
}

/** Write any change that hasn't been saved yet, now (the app is going to the background). */
export function flush(): Promise<void> {
  if (pending) clearTimeout(pending);
  pending = null;
  const s = unsaved;
  unsaved = null;
  // One save at a time, in order.
  if (s) writing = writing.then(() => write(s));
  return writing;
}

async function write(s: Saved) {
  try {
    const raw = serialise(s);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(WEB_KEY, raw);
      return;
    }
    const f = new File(Paths.document, FILE_NAME);
    if (f.exists) await f.copy(new File(Paths.document, PREVIOUS), { overwrite: true });
    else f.create();
    await f.write(raw);
  } catch (e) {
    console.warn('Could not save the on-phone store', e);
  }
}

// The latest trends list downloaded from EXPO_PUBLIC_TRENDS_URL, kept for offline use.
const TRENDS_FILE = 'stockpilot-trends.json';
const TRENDS_KEY = 'stockpilot.trends';

export async function loadTrends(): Promise<{ fetchedAt: number; lib: unknown } | null> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(TRENDS_KEY);
      return raw ? JSON.parse(raw) : null;
    }
    const f = new File(Paths.document, TRENDS_FILE);
    return f.exists ? JSON.parse(await f.text()) : null;
  } catch {
    return null;
  }
}

export async function saveTrends(value: { fetchedAt: number; lib: unknown }) {
  try {
    const raw = JSON.stringify(value);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(TRENDS_KEY, raw);
      return;
    }
    const f = new File(Paths.document, TRENDS_FILE);
    if (!f.exists) f.create();
    await f.write(raw);
  } catch {
    // Not critical: the bundled list still works.
  }
}

// Forecasts worked out today, so screens open instantly next time (see forecastsRaw in api.ts).
const MEMO_FILE = 'stockpilot-forecasts.json';
const MEMO_KEY = 'stockpilot.forecasts';
type Memo = { day: number; entries: [string, unknown][] };

export async function loadForecastMemo(): Promise<Memo | null> {
  try {
    if (Platform.OS === 'web') {
      const raw = globalThis.localStorage?.getItem(MEMO_KEY);
      return raw ? JSON.parse(raw) : null;
    }
    const f = new File(Paths.document, MEMO_FILE);
    return f.exists ? JSON.parse(await f.text()) : null;
  } catch {
    return null;
  }
}

let memoPending: ReturnType<typeof setTimeout> | null = null;
export function saveForecastMemo(memo: Memo) {
  if (memoPending) clearTimeout(memoPending);
  memoPending = setTimeout(async () => {
    memoPending = null;
    try {
      const raw = JSON.stringify(memo);
      if (Platform.OS === 'web') {
        globalThis.localStorage?.setItem(MEMO_KEY, raw);
        return;
      }
      const f = new File(Paths.document, MEMO_FILE);
      if (!f.exists) f.create();
      await f.write(raw);
    } catch {
      // Only a speed-up: forecasts are worked out again next time.
    }
  }, 1000);
}

export async function wipe() {
  if (pending) clearTimeout(pending);
  pending = null;
  unsaved = null;
  await writing;
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(WEB_KEY);
    globalThis.localStorage?.removeItem(MEMO_KEY);
    return;
  }
  for (const name of [FILE_NAME, PREVIOUS, MEMO_FILE]) {
    const f = new File(Paths.document, name);
    if (f.exists) f.delete();
  }
}

/** Bytes of a file the seller picked: a File object on web, a file:// or content:// URI on the phone. */
export async function readPicked(asset: { uri: string; file?: Blob }): Promise<ArrayBuffer> {
  if (asset.file) return asset.file.arrayBuffer();
  if (Platform.OS === 'web') return (await fetch(asset.uri)).arrayBuffer();
  return new File(asset.uri).arrayBuffer();
}
