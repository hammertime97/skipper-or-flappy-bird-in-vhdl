/**
 * How the app looks and behaves on this device (theme, text size, lock, notifications…). Read before the
 * first screen is drawn, so the app never flashes in the wrong theme. The store's own settings (fees, goal,
 * delivery times) live with the store's data instead, so they move with a backup.
 */
import { File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

export interface Prefs {
  theme: 'system' | 'light' | 'dark';
  /** Multiplies every text size, on top of the phone's own setting. */
  text: number;
  motion: boolean;
  /** Money shows as "$•••" everywhere. */
  hide: boolean;
  lock: boolean;
  /** Minutes away from the app before it locks. */
  lockAfter: number;
  homePeriod: '7d' | '30d';
  homeChart: boolean;
  homeSellers: boolean;
  /** Which notifications to send, once they're turned on. */
  digest: boolean;
  /** 0 = Sunday. */
  digestDay: number;
  orderReminders: boolean;
  salesReminder: boolean;
  backupReminder: boolean;
  hour: number;
  lastBackup: number | null;
}

export const DEFAULTS: Prefs = {
  theme: 'system', text: 1, motion: true, hide: false, lock: false, lockAfter: 1, homePeriod: '7d', homeChart: true, homeSellers: true,
  digest: true, digestDay: 1, orderReminders: true, salesReminder: true, backupReminder: true, hour: 9, lastBackup: null,
};

const FILE_NAME = 'stockpilot-prefs.json';
const WEB_KEY = 'stockpilot.prefs';

function read(): Prefs {
  try {
    let raw: string | null = null;
    if (Platform.OS === 'web') raw = globalThis.localStorage?.getItem(WEB_KEY) ?? null;
    else {
      const f = new File(Paths.document, FILE_NAME);
      if (f.exists) raw = f.textSync();
    }
    const saved = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    // Only known settings of the right kind: a damaged file can't break the app.
    const ok = Object.entries(saved).filter(([k, v]) => k in DEFAULTS && (k === 'lastBackup' ? v === null || typeof v === 'number' : typeof v === typeof DEFAULTS[k as keyof Prefs]));
    return { ...DEFAULTS, ...Object.fromEntries(ok) };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

function applyTheme() {
  // Also tells the phone, so its own dialogs, keyboard and pickers match.
  if (Platform.OS === 'web') {
    if (globalThis.document) document.documentElement.style.colorScheme = current.theme === 'system' ? 'light dark' : current.theme;
  } else Appearance.setColorScheme(current.theme === 'system' ? 'auto' : current.theme);
}
if (current.theme !== 'system') applyTheme();

export const getPrefs = () => current;

export function setPrefs(patch: Partial<Prefs>) {
  const theme = current.theme;
  current = { ...current, ...patch };
  if (current.theme !== theme) applyTheme();
  try {
    const raw = JSON.stringify(current);
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(WEB_KEY, raw);
    else {
      const f = new File(Paths.document, FILE_NAME);
      if (!f.exists) f.create();
      f.writeSync(raw);
    }
  } catch (e) {
    console.warn('Could not save the settings', e);
  }
  listeners.forEach((l) => l());
}

export const resetPrefs = () => setPrefs(DEFAULTS);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const usePrefs = (): Prefs => useSyncExternalStore(subscribe, getPrefs, getPrefs);
