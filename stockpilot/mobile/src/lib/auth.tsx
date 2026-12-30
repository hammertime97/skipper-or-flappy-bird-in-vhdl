import { AppState } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { startLocal, wipeLocal, type LocalHandle } from '@/local/api';

import { disconnectAll, updateAll } from './connect';
import { api, DEMO, SERVER_ENABLED, setAuthToken, setLocalApi, setUnauthorizedHandler } from './api';
import { turnOffNotifications } from './notify';
import { setMaskCurrency } from './mask';
import { resetPrefs } from './prefs';
import { hasProOnThisDevice, identifyPurchaser, resetPurchaser } from './purchases';
import { tokenStore } from './token-store';
import type { User } from './types';

const TOKEN_KEY = 'stockpilot.token';
const MODE_KEY = 'stockpilot.mode'; // "local": on-phone mode, no account

let localHandle: LocalHandle | null = null;

interface AuthState {
  ready: boolean;
  user: User | null;
  signIn: (email: string, password: string, mode: 'login' | 'register') => Promise<void>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (u: User) => void;
  /** On-phone mode: everything runs on the device, no account or server needed. */
  local: boolean;
  startOnPhone: () => Promise<void>;
  /** On-phone mode only: try the app as a Free or Pro user. */
  setLocalPlan: (plan: 'free' | 'pro') => Promise<void>;
  /** On-phone mode only: delete everything stored on this phone. */
  wipeOnPhone: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUserState] = useState<User | null>(null);
  const setUser = useCallback((u: User | null) => {
    setMaskCurrency(u?.currency ?? 'USD'); // before anything is drawn, so no amount slips through
    setUserState(u);
  }, []);
  const [local, setLocal] = useState(false);

  const enterLocal = useCallback(async () => {
    localHandle = await startLocal();
    setLocalApi(localHandle.api);
    setLocal(true);
    // The web demo opens with the big sample store and everything unlocked.
    if (DEMO && (await localHandle.api.dashboard()).inventory.skus === 0) {
      await localHandle.api.seedDemo('bigstore');
      localHandle.setPlan('pro');
    }
    setUser(await api.me());
    // No server: Google Play or the App Store (through RevenueCat) says whether this phone has Pro.
    const pro = await hasProOnThisDevice();
    if (pro !== null && localHandle) {
      localHandle.setPlan(pro ? 'pro' : 'free');
      setUser(await api.me());
    }
    void updateAll();
  }, [setUser]);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setLocalApi(null);
    localHandle = null;
    setLocal(false);
    await tokenStore.remove(TOKEN_KEY);
    await tokenStore.remove(MODE_KEY); // on-phone data stays; "Try without an account" opens it again
    await resetPurchaser();
  }, [setUser]);

  const startOnPhone = useCallback(async () => {
    await tokenStore.set(MODE_KEY, 'local');
    await enterLocal();
  }, [enterLocal]);

  // Leaving the app right after a change must not lose it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void localHandle?.flush();
      else if (localHandle) void updateAll();
    });
    return () => sub.remove();
  }, []);

  const setLocalPlan = useCallback(async (plan: 'free' | 'pro') => {
    localHandle?.setPlan(plan);
    setUser(await api.me());
  }, [setUser]);

  const wipeOnPhone = useCallback(async () => {
    await turnOffNotifications();
    await disconnectAll();
    await wipeLocal();
    resetPrefs();
    await enterLocal();
  }, [enterLocal]);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        // A build without a server always runs on the phone; otherwise the seller chose it.
        if (!SERVER_ENABLED || (await tokenStore.get(MODE_KEY)) === 'local') {
          await enterLocal();
          return;
        }
        const token = await tokenStore.get(TOKEN_KEY);
        if (token) {
          setAuthToken(token);
          const me = await api.me();
          setUser(me);
          await identifyPurchaser(me.id);
        }
      } catch {
        // Expired token or server unreachable: show sign-in.
        setAuthToken(null);
      } finally {
        setReady(true);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut, enterLocal, setUser]);

  const signIn = useCallback(async (email: string, password: string, mode: 'login' | 'register') => {
    const res = mode === 'login' ? await api.login(email, password) : await api.register(email, password);
    setAuthToken(res.token);
    await tokenStore.set(TOKEN_KEY, res.token);
    setUser(res.user);
    await identifyPurchaser(res.user.id);
  }, [setUser]);

  const refreshUser = useCallback(async () => {
    setUser(await api.me());
  }, [setUser]);

  const value = useMemo(
    () => ({ ready, user, signIn, signOut, refreshUser, setUser, local, startOnPhone, setLocalPlan, wipeOnPhone }),
    [ready, user, signIn, signOut, refreshUser, setUser, local, startOnPhone, setLocalPlan, wipeOnPhone],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
