import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Badge, Button, Card, Chips, ErrorBox, Input, ListCard, ListRow, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, SERVER_ENABLED } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/dialog';
import { datedName, shareFile } from '@/lib/export';
import { count, CURRENCIES, num } from '@/lib/format';

export default function AccountScreen() {
  const { user, setUser, signOut, refreshUser, local, wipeOnPhone } = useAuth();
  const [form, setForm] = useState({
    store_name: user?.store_name ?? '',
    niche: user?.niche ?? '',
    target_market: user?.target_market ?? '',
    currency: user?.currency ?? 'USD',
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      setUser(await api.updateMe({ ...form, currency: form.currency.trim().toUpperCase() }));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };

  /** One data job at a time; a failure is always shown. */
  const run = async (fn: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError(e as Error);
    } finally {
      setWorking(false);
    }
  };

  const loadDemo = (key?: string) =>
    confirm({
      title: 'Load demo store?',
      body: `This replaces all products and sales with a made-up store.${local ? ' To keep yours, save a backup first.' : ''}`,
      action: 'Replace my data',
      onYes: () =>
        void run(async () => {
          await api.seedDemo(key);
          await refreshUser();
          router.navigate('/');
        }),
    });

  const backUp = () => run(async () => shareFile(datedName('backup', 'json'), await api.backup(), 'application/json', 'public.json'));

  const restore = () =>
    run(async () => {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
      const f = res.canceled ? null : res.assets[0];
      if (!f) return;
      const raw = f.file ? await f.file.text() : await new File(f.uri).text();
      confirm({
        title: 'Restore this backup?',
        body: 'It replaces everything in the app now with what’s in the file.',
        action: 'Restore',
        onYes: () =>
          void run(async () => {
            const r = await api.restore(raw);
            const me = await api.me();
            setUser(me);
            setForm({ store_name: me.store_name, niche: me.niche, target_market: me.target_market, currency: me.currency });
            setNote(`Restored ${count(r.products, 'product')} and ${count(r.sales, 'sale')}.`);
          }),
      });
    });

  const b = user?.billing;
  const pro = b?.plan === 'pro';
  return (
    <Screen edges={[]} topWhen={error ?? note}>
      {error ? <ErrorBox error={error} /> : null}
      {note ? <Badge text={`✓ ${note}`} tone="good" /> : null}

      <Card style={{ gap: Spacing.md }}>
        <T kind="heading">Your store</T>
        <Input label="Store name" value={form.store_name} onChangeText={(v) => setForm({ ...form, store_name: v })} />
        <Input
          label="What do you sell? (puts your niche first in Trends)"
          value={form.niche}
          onChangeText={(v) => setForm({ ...form, niche: v })}
          placeholder="e.g. pet accessories"
        />
        {local ? null : (
          <Input label="Main market" value={form.target_market} onChangeText={(v) => setForm({ ...form, target_market: v })} placeholder="e.g. UK, US, EU" />
        )}
        <T kind="label">Currency</T>
        <Chips value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        <Button title={saved ? 'Saved ✓' : 'Save'} onPress={save} loading={saving} />
      </Card>

      {b ? (
        <Card style={{ gap: Spacing.sm }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T kind="heading">Plan</T>
            <Badge text={pro ? 'Pro' : 'Free'} tone={pro ? 'good' : 'neutral'} />
          </Row>
          <T kind="secondary">
            {local ? `Forecasts for your ${num(b.product_limit)} best sellers.` : `${b.ai_calls_used} of ${b.ai_calls_limit} AI requests used this month`}
            {b.plan_expires_at ? ` · renews or ends ${new Date(b.plan_expires_at).toLocaleDateString()}` : ''}
          </T>
          <Button title={pro ? 'Manage subscription' : 'Upgrade to Pro'} kind={pro ? 'secondary' : 'primary'} onPress={() => router.push('/paywall')} />
        </Card>
      ) : null}

      <Section title="Your data">
        <ListCard>
          <ListRow first icon="box" title="Import sales or stock" body="eBay, Amazon, Shopify, Etsy, TikTok, Excel" onPress={() => router.push('/import')} />
          <ListRow icon="bolt" title="Stock and costs" body="Type in many at once" onPress={() => router.push('/stock-counts')} />
          <ListRow icon="calc" title="Selling fees" body="What each platform takes" onPress={() => router.push('/fees')} />
          {local ? <ListRow icon="bell" title="Alerts and notifications" onPress={() => router.push('/alerts')} /> : null}
        </ListCard>
      </Section>

      {local ? (
        <Section title="Backup">
          <T kind="secondary">
            Your data lives only {Platform.OS === 'web' ? 'in this browser' : 'on this phone'}. Save a copy now and then, or to move to a new phone.
          </T>
          <Row>
            <Button title="Save a backup" onPress={backUp} style={{ flex: 1 }} disabled={working} />
            <Button title="Restore" kind="secondary" onPress={restore} style={{ flex: 1 }} disabled={working} />
          </Row>
        </Section>
      ) : null}

      <Section title="Just looking around?">
        <ListCard>
          <ListRow first icon="search" title="Load small demo store" body="7 products" onPress={() => loadDemo()} />
          {local ? <ListRow icon="search" title="Load big demo store" body="550 products, 6 months of sales" onPress={() => loadDemo('bigstore')} /> : null}
        </ListCard>
      </Section>

      {local ? (
        <View style={{ gap: Spacing.sm }}>
          <Button
            title={Platform.OS === 'web' ? 'Delete everything' : 'Delete everything on this phone'}
            kind="danger"
            disabled={working}
            onPress={() =>
              confirm({
                title: 'Delete everything?',
                body: 'This removes all products, sales and settings. Without a backup you can’t get them back.',
                action: 'Delete',
                onYes: () => void run(() => wipeOnPhone().then(() => router.navigate('/'))),
              })
            }
          />
          {SERVER_ENABLED ? <Button title="Leave on-phone mode" kind="secondary" onPress={signOut} /> : null}
        </View>
      ) : (
        <View style={{ gap: Spacing.sm }}>
          <T kind="muted">Signed in as {user?.email}</T>
          <Button title="Sign out" kind="danger" onPress={signOut} />
        </View>
      )}
    </Screen>
  );
}
