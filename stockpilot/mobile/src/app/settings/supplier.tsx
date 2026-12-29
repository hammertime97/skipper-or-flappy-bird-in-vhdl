import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Setting, Stepper } from '@/components/setting-rows';
import { Button, Card, Empty, ErrorBox, Input, Loading, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { count } from '@/lib/format';
import type { Supplier } from '@/lib/types';

export default function EditSupplier() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { data, error } = useApi(async () => ({ s: (await api.suppliers()).find((x) => x.name === name) ?? null }));
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: name || 'Supplier' }} />
      {error ? <ErrorBox error={error} /> : null}
      {!data && !error ? <Loading /> : null}
      {data?.s ? <Form key={data.s.name} s={data.s} /> : null}
      {data && !data.s ? <Empty title="This supplier has no products any more" /> : null}
    </Screen>
  );
}

function Form({ s }: { s: Supplier }) {
  const [form, setForm] = useState({ name: s.name, contact: s.contact, note: s.note });
  const [days, setDays] = useState(s.lead_days);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      // Products with different delivery times keep them, unless a new one was picked here.
      await api.saveSupplier(s.name, { ...form, lead_days: s.mixed && days === s.lead_days ? null : days });
      router.back();
    } catch (e) {
      setError(e as Error);
      setSaving(false);
    }
  };
  return (
    <>
      {error ? <ErrorBox error={error} /> : null}
      <Card style={{ gap: Spacing.md }}>
        <Input label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} />
        <Input label="WhatsApp number or email" value={form.contact} onChangeText={(v) => setForm({ ...form, contact: v })} placeholder="+44 7700 900123" autoCapitalize="none" autoCorrect={false} />
        <T kind="muted">“Send order” then opens a message to them. Start a phone number with its country code.</T>
        <Input label="Note for yourself" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="e.g. minimum order 50 pieces" />
      </Card>
      <Setting title="Delivery takes" body={s.mixed ? `Its ${count(s.products, 'product')} have different times. Change this to give them all the same.` : `From your order to your door, for all ${count(s.products, 'product')}.`}>
        <Stepper label="Delivery takes" value={days} min={0} max={120} unit={(v) => count(v, 'day')} onChange={setDays} />
      </Setting>
      <Button title="Save" onPress={save} loading={saving} disabled={!form.name.trim()} />
    </>
  );
}
