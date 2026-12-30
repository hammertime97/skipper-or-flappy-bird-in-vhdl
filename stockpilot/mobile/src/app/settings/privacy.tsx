import { useState } from 'react';
import { Linking, Platform } from 'react-native';

import { askToUnlock, lockSupported, phoneHasLock } from '@/components/lock';
import { Choice, Setting, SwitchRow } from '@/components/setting-rows';
import { Bullets, Card, ListCard, ListRow, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { PRIVACY_URL } from '@/lib/links';
import { setPrefs, usePrefs } from '@/lib/prefs';

export default function PrivacySettings() {
  const p = usePrefs(), c = useTheme();
  const { local } = useAuth();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const place = Platform.OS === 'web' ? 'in this browser' : 'on this phone';

  const lock = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      if (on && !(await phoneHasLock())) setNote('Set up a fingerprint, face or PIN in your phone’s settings first. StockPilot uses the same one.');
      // Both ways need it: otherwise anyone holding the open phone could switch it off.
      else if (await askToUnlock()) setPrefs({ lock: on });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen edges={[]}>
      {lockSupported ? (
        <>
          <ListCard>
            <SwitchRow first title="App lock" body="Opens with your fingerprint, face or phone PIN" value={p.lock} disabled={busy} onChange={(v) => void lock(v)} />
          </ListCard>
          {note ? <T style={{ color: c.critical }}>{note}</T> : null}
          {p.lock ? (
            <Setting title="Lock again after">
              <Choice label="Lock again after" value={p.lockAfter} onChange={(lockAfter) => setPrefs({ lockAfter })} options={[{ value: 0, label: 'Right away' }, { value: 1, label: '1 minute' }, { value: 5, label: '5 minutes' }, { value: 30, label: '30 minutes' }]} />
            </Setting>
          ) : null}
        </>
      ) : null}
      <ListCard>
        <SwitchRow first title="Hide amounts" body="Money shows as ••• until you tap the eye on Home. Good for screenshots and busy places." value={p.hide} onChange={(hide) => setPrefs({ hide })} />
      </ListCard>
      {local ? (
        <Card style={{ gap: Spacing.sm }}>
          <T kind="heading">Your data stays with you</T>
          <Bullets
            items={[
              `Your products, sales and costs are stored only ${place}. We can’t see them.`,
              'No account, no ads and no tracking.',
              'Buyers’ names and addresses in your files are never saved.',
              'The app goes online only for the trends list, a Pro subscription, and the shops and sheets you connect yourself.',
              'Shop keys are kept in your phone’s secure storage.',
            ]}
          />
        </Card>
      ) : null}
      {PRIVACY_URL ? (
        <ListCard>
          <ListRow first icon="lock" title="Privacy policy" onPress={() => void Linking.openURL(PRIVACY_URL)} />
        </ListCard>
      ) : null}
    </Screen>
  );
}
