/**
 * Connected shops and linked sheets. The phone talks to them directly: there is no server in between,
 * and sign-ins stay in the phone's own secure storage (never in a backup file).
 */
import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';

import { api, DEMO } from '../api';
import { ApiError } from '../api-error';
import { dataChanged } from '../data-changed';
import { tokenStore } from '../token-store';
import type { ImportPreview, SyncResult } from '../types';
import { readLink } from './link';
import { pullShopify, shopHost, type ShopifyLogin } from './shopify';
import type { Fetch } from './web';
import { pullWoo, shopUrl, type WooLogin } from './woo';

export type Kind = 'link' | 'shopify' | 'woocommerce';
export type Overrides = { index: number; kind?: string; mapping?: Record<string, string | null> }[];

export interface Connection {
  id: string;
  kind: Kind;
  name: string;
  /** link: its address. */
  url?: string;
  /** link: the columns the seller picked themselves. */
  sheets?: Overrides;
  shopify?: ShopifyLogin;
  woo?: WooLogin;
  auto: boolean;
  /** Everything up to this moment has been read. */
  read: number | null;
  /** When it last worked, and what's wrong if it didn't since. */
  at: number | null;
  error?: string;
}

export const KIND_NAME: Record<Kind, string> = { link: 'Linked sheet', shopify: 'Shopify', woocommerce: 'WooCommerce' };
/** Shops only answer an app, not a web page: the web demo can't connect to them. */
export const canConnect = Platform.OS !== 'web';
const EVERY = 60 * 60 * 1000; // look for news when the app opens, at most once an hour
const IDS = 'stockpilot.connections', keyOf = (id: string) => `stockpilot.connection.${id}`;
const web = expoFetch as unknown as Fetch;

async function ids(): Promise<string[]> {
  try {
    return JSON.parse((await tokenStore.get(IDS)) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export async function connections(): Promise<Connection[]> {
  const all = await Promise.all((await ids()).map(async (id) => {
    try {
      return JSON.parse((await tokenStore.get(keyOf(id))) ?? 'null') as Connection | null;
    } catch {
      return null;
    }
  }));
  return all.filter((c): c is Connection => !!c);
}

async function save(c: Connection) {
  const all = await ids();
  await tokenStore.set(keyOf(c.id), JSON.stringify(c));
  if (!all.includes(c.id)) await tokenStore.set(IDS, JSON.stringify([...all, c.id]));
}

export async function setAuto(id: string, auto: boolean) {
  const c = (await connections()).find((x) => x.id === id);
  if (c) await save({ ...c, auto });
}

/** Forgets the sign-in. What came in stays in the store. */
export async function disconnect(id: string) {
  await tokenStore.set(IDS, JSON.stringify((await ids()).filter((x) => x !== id)));
  await tokenStore.remove(keyOf(id));
}

export async function disconnectAll() {
  for (const id of await ids()) await tokenStore.remove(keyOf(id));
  await tokenStore.remove(IDS);
}

/** The store was swapped for another one (a backup, the demo): next time, read everything again. */
export async function startOver() {
  for (const c of await connections()) await save({ ...c, read: null, at: null, error: undefined });
}

/** Undo the last import. A linked sheet it came from is let go too, or it would come straight back. */
export async function undoImport() {
  const r = await api.undoImport();
  if (r.src) await disconnect(r.src);
  return r;
}

export const newId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

/** A linked sheet, once its first import is in. */
export async function rememberLink(id: string, url: string, name: string, sheets: Overrides) {
  await save({ id, kind: 'link', name, url, sheets, auto: true, read: Date.now(), at: Date.now() });
}

/** From the link screen to the check-and-import screen. */
export interface PickedLink {
  id: string;
  url: string;
  name: string;
  preview: ImportPreview;
}
let picked: PickedLink | null = null;
export const handOver = (l: PickedLink) => void (picked = l);
export function takeOver(): PickedLink | null {
  const l = picked;
  picked = null;
  return l;
}

export const openLink = (url: string) => readLink(url, web);

/** Reads a shop and puts what's new in the store. Nothing changes unless everything was read. */
async function read(c: Connection, onProgress?: (orders: number) => void): Promise<SyncResult> {
  if (c.kind === 'link') return api.syncTables({ id: c.id, name: c.name, file: await readLink(c.url!, web), sheets: c.sheets });
  // A little overlap, so an order placed while we were reading isn't missed.
  const since = c.read === null ? null : c.read - 15 * 60_000;
  const got = c.kind === 'shopify' ? await pullShopify(c.shopify!, since, web, onProgress) : await pullWoo(c.woo!, since, web, onProgress);
  if (c.read === null && got.tables.every((t) => t.rows.length < 2)) throw new ApiError('We got in, but this shop has no orders or products yet.', 400, 'connection');
  return api.syncTables({ id: c.id, name: c.name, platform: c.kind, ...got });
}

export async function connectShop(login: { shopify: ShopifyLogin } | { woo: WooLogin }, onProgress?: (orders: number) => void): Promise<{ id: string; result: SyncResult }> {
  const kind: Kind = 'shopify' in login ? 'shopify' : 'woocommerce';
  const name = 'shopify' in login ? shopHost(login.shopify.shop) : shopUrl(login.woo.url).slice('https://'.length);
  const same = (await connections()).find((c) => c.kind === kind && c.name === name);
  const started = Date.now();
  const c: Connection = { id: same?.id ?? newId(), kind, name, ...login, auto: true, read: null, at: null };
  const result = await read(c, onProgress);
  await save({ ...c, read: started, at: Date.now() });
  dataChanged();
  return { id: c.id, result };
}

const busy = new Map<string, Promise<SyncResult>>();

export function updateNow(c: Connection, onProgress?: (orders: number) => void): Promise<SyncResult> {
  const running = busy.get(c.id);
  if (running) return running;
  const started = Date.now();
  const job = (async () => {
    try {
      const result = await read(c, onProgress);
      if ((await ids()).includes(c.id)) await save({ ...c, read: started, at: Date.now(), error: undefined });
      dataChanged();
      return result;
    } catch (e) {
      if ((await ids()).includes(c.id)) await save({ ...c, error: e instanceof ApiError ? e.message : 'Something went wrong. Try again in a few minutes.' });
      throw e;
    } finally {
      busy.delete(c.id);
    }
  })();
  busy.set(c.id, job);
  return job;
}

/** On opening the app: quietly look for new sales. Being offline is no news. */
export async function updateAll() {
  if (!canConnect || DEMO) return;
  const all = await connections();
  // Someone looking around the demo store keeps it until they choose otherwise.
  if (!all.length || (await api.me()).demo) return;
  for (const c of all) {
    if (!c.auto || (c.at && Date.now() - c.at < EVERY)) continue;
    try {
      await updateNow(c);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'offline') {
        const { error: _was, ...fine } = c;
        await save(fine);
        return;
      }
    }
  }
}
