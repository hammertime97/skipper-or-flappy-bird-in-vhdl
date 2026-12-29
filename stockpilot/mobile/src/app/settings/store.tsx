import { router } from 'expo-router';
import { useState } from 'react';

import { useSaved } from '@/components/setting-rows';
import { Button, Card, ErrorBox, Input, ListCard, ListRow, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { currencyName } from '@/lib/format';

export default function StoreProfile() {
  const { user, setUser, local } = useAuth();
  const [form, setForm] = useState({ store_name: user?.store_name ?? '', niche: user?.niche ?? '', target_market: user?.target_market ?? '' });
  const [saving, setSaving] = useState(false);
  const [saved, showSaved] = useSaved();
  const [error, setError] = useState<Error | null>(null);
  const cur = user?.currency ?? 'USD';

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      setUser(await api.updateMe({ ...form, store_name: form.store_name.trim(), niche: form.niche.trim() }));
      showSaved();
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Screen edges={[]}>
      {error ? <ErrorBox error={error} /> : null}
      <Card style={{ gap: Spacing.md }}>
        <Input label="Store name (also signs your supplier orders)" value={form.store_name} onChangeText={(v) => setForm({ ...form, store_name: v })} placeholder="e.g. Paws & Co" />
        <Input label="What do you sell? (puts your niche first in Trends)" value={form.niche} onChangeText={(v) => setForm({ ...form, niche: v })} placeholder="e.g. pet accessories" />
        {local ? null : <Input label="Main market" value={form.target_market} onChangeText={(v) => setForm({ ...form, target_market: v })} placeholder="e.g. UK, US, EU" />}
        <Button title={saved ? 'Saved ✓' : 'Save'} onPress={save} loading={saving} />
      </Card>
      <ListCard>
        <ListRow first icon="coin" title="Currency" body={currencyName(cur)} value={cur} onPress={() => router.push('/settings/currency')} />
      </ListCard>
    </Screen>
  );
}
