import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { AlertCard } from '@/components/alert-card';
import { EmptyStore } from '@/components/empty-store';
import { Button, Card, Empty, ErrorBox, Loading, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { notificationsOn, notificationsSupported, scheduleNotifications, turnOffNotifications, turnOnNotifications } from '@/lib/notify';

/** Everything StockPilot noticed, most urgent first, plus the phone-notification switch. */
export default function Alerts() {
  const c = useTheme();
  const { data, error, loading, refreshing, refresh } = useApi(() => api.alerts());
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    void notificationsOn().then(setOn);
  }, []);

  const toggle = async () => {
    setBusy(true);
    setNote('');
    try {
      if (on) {
        await turnOffNotifications();
        setOn(false);
      } else {
        const ok = await turnOnNotifications();
        setOn(ok);
        if (ok && data) await scheduleNotifications(data);
        if (!ok) setNote('Notifications are blocked for StockPilot. Turn them on in your phone’s Settings, under StockPilot → Notifications.');
      }
    } finally {
      setBusy(false);
    }
  };

  const sections = [
    { title: 'Do these first', items: data?.items.filter((a) => a.severity === 'urgent') ?? [] },
    { title: 'Worth a look', items: data?.items.filter((a) => a.severity === 'warning') ?? [] },
    { title: 'Good news', items: data?.items.filter((a) => a.severity === 'good') ?? [] },
    { title: 'When you have time', items: data?.items.filter((a) => a.severity === 'info') ?? [] },
  ].filter((x) => x.items.length);

  return (
    <Screen edges={[]} refreshing={refreshing} onRefresh={refresh}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {data && !data.products ? <EmptyStore body="Import your sales, and what needs you shows up here." /> : null}
      {data && data.products > 0 && !data.items.length ? <Empty title="All clear ✓" body="Nothing needs you right now." /> : null}
      {sections.map((x) => (
        <Section key={x.title} title={x.title}>
          {x.items.map((a) => (
            <AlertCard key={a.id} a={a} />
          ))}
        </Section>
      ))}
      <Card style={{ gap: Spacing.sm }}>
        <T kind="heading">Phone notifications</T>
        <T kind="secondary">
          {notificationsSupported ? 'A short weekly digest, and a reminder on the day an order is due.' : 'The phone app sends a short weekly digest, and a reminder on the day an order is due.'}
        </T>
        {notificationsSupported && on !== null ? (
          <Button title={on ? 'Turn off notifications' : 'Turn on notifications'} kind={on ? 'secondary' : 'primary'} onPress={toggle} loading={busy} />
        ) : null}
        {note ? <T style={{ color: c.critical }}>{note}</T> : null}
        <T style={{ color: c.tint, fontWeight: '700', paddingVertical: Spacing.xs }} onPress={() => router.push('/settings/notifications')}>
          Choose what, and when
        </T>
      </Card>
    </Screen>
  );
}
