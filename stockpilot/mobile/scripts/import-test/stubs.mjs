/** Lets the app's own data code run in Node: the few phone modules it touches are replaced with small stand-ins. */
import { registerHooks } from 'node:module';
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) };
globalThis.__DEV__ = false;
const STUBS = {
  'react-native': 'export const Platform = { OS: "web", select: (o) => o.web ?? o.default }; export const AppState = {};',
  'expo-file-system': 'export class File {} export const Paths = { document: "" };',
  'expo-secure-store': 'export {};',
  'expo/fetch': 'export const fetch = (...a) => globalThis.shopFetch(...a);',
};
registerHooks({
  resolve: (spec, ctx, next) => (STUBS[spec] ? { url: `stub:${spec}`, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:') ? { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true } : next(url, ctx)),
});
// Waiting for a busy shop takes no time here; time limits (over 30 seconds) stay as they are.
const later = globalThis.setTimeout;
globalThis.setTimeout = (f, ms = 0, ...a) => later(f, ms > 30_000 ? ms : Math.min(ms, 2), ...a);
