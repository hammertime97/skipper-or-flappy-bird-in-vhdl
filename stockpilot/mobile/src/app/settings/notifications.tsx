import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';

import { Choice, Hint, Setting, SwitchRow, useStoreSettings } from '@/components/setting-rows';
import { Button, Card, ErrorBox, ListCard, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hourLabel } from '@/lib/format';
import { notificationsOn, notificationsSupported, scheduleNotifications, sendTestNotification, turnOffNotifications, turnOnNotifications } from '@/lib/notify';
import { DAYS } from '@/lib/notify-plan';
import { setPrefs, usePrefs, type Prefs } from '@/lib/prefs';
import type { AlertKind } from '@/local/settings';

const KINDS: [AlertKind, string, string][] = [
  ['stock', 'Stock and orders', 'Running low, order today, late deliveries'],
  ['sales', 'Sales changes', 'A product that drops or takes off'],
  ['money', 'Profit problems', 'Selling at a loss, prices that slipped'],
  ['events', 'Shopping days', 'Black Friday, Christmas and others'],
  ['setup', 'Missing details', 'Products without a stock count'],
];

export default function NotificationSettings() {
  const p = usePrefs();
  const { local } = useAuth();
  const { s, save, error } = useStoreSettings();
  const [on, setOn] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState(false);
  useFocusEffect(useCallback(() => void notificationsOn().then(setOn), []));

  const reschedule = async () => {
    if (local) await scheduleNotifications(await api.alerts());
  };
  const set = (patch: Partial<Prefs>) => {
    setPrefs(patch);
    void reschedule();
  };
  const toggle = async (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (!yes) {
        await turnOffNotifications();
        setOn(false);
      } else {
        const ok = await turnOnNotifications();
        setOn(ok);
        setBlocked(!ok);
        if (ok) await reschedule();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      {error ? <ErrorBox error={error} /> : null}
      {notificationsSupported ? (
        <ListCard>
          <SwitchRow first title="Phone notifications" body="They come from this phone, so they work offline" value={!!on} disabled={on === null || busy} onChange={(v) => void toggle(v)} />
        </ListCard>
      ) : (
        <Hint icon="bell">In the phone app, StockPilot sends you a short weekly digest and a reminder on the day an order is due.</Hint>
      )}
      {blocked ? (
        <Card style={{ gap: Spacing.sm }}>
          <T>Your phone is blocking them. Allow notifications for StockPilot, then come back here.</T>
          <Button title="Open phone settings" onPress={() => void Linking.openSettings()} />
        </Card>
      ) : null}
      {on ? (
        <>
          <ListCard>
            <SwitchRow first title="Weekly digest" body="Last week’s sales, and what to reorder" value={p.digest} onChange={(digest) => set({ digest })} />
            <SwitchRow title="Order and delivery reminders" body="On the day to order, and the day it should arrive" value={p.orderReminders} onChange={(orderReminders) => set({ orderReminders })} />
            <SwitchRow title="Add your new sales" body="When your newest sale is over a week old" value={p.salesReminder} onChange={(salesReminder) => set({ salesReminder })} />
            <SwitchRow title="Save a backup" body="Once a month" value={p.backupReminder} onChange={(backupReminder) => set({ backupReminder })} />
          </ListCard>
          {p.digest ? (
            <Setting title="Day of the digest">
              <Choice label="Digest day" value={p.digestDay} onChange={(digestDay) => set({ digestDay })} options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: DAYS[d].slice(0, 3) }))} />
            </Setting>
          ) : null}
          <Setting title="Time of day">
            <Choice label="Time" value={p.hour} onChange={(hour) => set({ hour })} options={[7, 8, 9, 12, 17, 20].map((h) => ({ value: h, label: hourLabel(h) }))} />
          </Setting>
          <Button
            title={tested ? 'Sent ✓ Check the top of your screen' : 'Send me a test'}
            kind="secondary"
            onPress={() => {
              setTested(true);
              void sendTestNotification();
              setTimeout(() => setTested(false), 6000);
            }}
          />
        </>
      ) : null}
      {local ? (
        <Section title="Alerts inside the app">
          <ListCard>
            {KINDS.map(([k, title, body], i) => (
              <SwitchRow key={k} first={i === 0} title={title} body={body} value={!s.muted.includes(k)} onChange={(v) => void save({ muted: v ? s.muted.filter((x) => x !== k) : [...s.muted, k] })} />
            ))}
          </ListCard>
        </Section>
      ) : null}
    </Screen>
  );
}
