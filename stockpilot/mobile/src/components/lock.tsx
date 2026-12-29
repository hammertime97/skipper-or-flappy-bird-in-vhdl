/** The app lock: asks for the phone's own fingerprint, face or PIN. StockPilot never sees or stores any of them. */
import * as LocalAuthentication from 'expo-local-authentication';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Modal, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons';
import { Sky, SkyButton, SkyText } from '@/components/sky';
import { Text } from '@/components/text';
import { DISPLAY, SkyColors, Spacing } from '@/constants/theme';
import { getPrefs, setPrefs, usePrefs } from '@/lib/prefs';

export const lockSupported = Platform.OS !== 'web';

/** Does this phone have a fingerprint, face or PIN to lock with? */
export async function phoneHasLock(): Promise<boolean> {
  return lockSupported && (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
}

let asking = false;
export async function askToUnlock(): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try {
    return (await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock StockPilot', cancelLabel: 'Cancel' })).success;
  } catch {
    return false;
  } finally {
    // The phone's own prompt sends the app to the background for a moment: that isn't leaving it.
    setTimeout(() => {
      asking = false;
    }, 500);
  }
}

export function LockGate({ children }: { children: ReactNode }) {
  const { lock } = usePrefs();
  const [locked, setLocked] = useState(() => lockSupported && getPrefs().lock);
  // Until the first unlock nothing of the store is drawn; after that the app stays where it was, under the lock.
  const [opened, setOpened] = useState(() => !(lockSupported && getPrefs().lock));
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    if (!(await phoneHasLock())) setPrefs({ lock: false }); // the phone's own lock is gone, so nobody could get in any more
    else if (!(await askToUnlock())) return;
    setLocked(false);
    setOpened(true);
  }, []);

  useEffect(() => {
    if (!lock || !lockSupported) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !asking) leftAt.current = Date.now();
      if (state === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current >= getPrefs().lockAfter * 60_000) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, [lock]);
  useEffect(() => {
    if (!locked) return;
    const t = setTimeout(() => void unlock(), 250);
    return () => clearTimeout(t);
  }, [locked, unlock]);

  const screen = (
    <Sky square mood="flat" style={{ flex: 1 }} skyStyle={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1, padding: Spacing.xl, justifyContent: 'space-between' }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md }}>
          <Icon name="lock" color="#ffffff" size={40} />
          <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 24, lineHeight: 32 }}>StockPilot is locked</Text>
          <SkyText style={{ fontWeight: '400', textAlign: 'center' }}>Use your fingerprint, face or phone PIN.</SkyText>
        </View>
        <SkyButton title="Unlock" onPress={() => void unlock()} />
      </SafeAreaView>
    </Sky>
  );
  return (
    <View style={{ flex: 1, backgroundColor: SkyColors.ink }}>
      {opened ? children : null}
      {locked && opened ? (
        <Modal visible animationType="none" onRequestClose={() => BackHandler.exitApp()}>
          {screen}
        </Modal>
      ) : locked ? (
        screen
      ) : null}
    </View>
  );
}
