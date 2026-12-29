import { router } from 'expo-router';
import { useState } from 'react';

import { useSaved, useStoreSettings } from '@/components/setting-rows';
import { Button, Card, Empty, ErrorBox, Input, ListCard, ListRow, Loading, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { count } from '@/lib/format';

export default function Suppliers() {
  const { s, save, error: saveError } = useStoreSettings();
  const { data, error, loading, refresh } = useApi(() => api.suppliers());
  const [note, setNote] = useState(s.orderNote);
  const [saved, showSaved] = useSaved();
  return (
    <Screen edges={[]}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {saveError ? <ErrorBox error={saveError} /> : null}
      {data?.length ? (
        <ListCard>
          {data.map((x, i) => (
            <ListRow
              key={x.name}
              first={i === 0}
              icon="truck"
              title={x.name}
              body={`${count(x.products, 'product')} · ${x.mixed ? 'different delivery times' : `${count(x.lead_days, 'day')} delivery`}`}
              onPress={() => router.push({ pathname: '/settings/supplier', params: { name: x.name } })}
            />
          ))}
        </ListCard>
      ) : null}
      {data && !data.length ? <Empty title="No suppliers yet" body="Type a supplier’s name on a product (Edit product), and it shows up here with its contact and delivery time." action={<Button title="Open Stock" onPress={() => router.navigate('/inventory')} />} /> : null}
      <Card style={{ gap: Spacing.sm }}>
        <T kind="heading">On every order</T>
        <T kind="secondary">Added to each message you send to a supplier, such as your delivery address.</T>
        <Input value={note} onChangeText={setNote} multiline placeholder="Deliver to: …" accessibilityLabel="Note on every order" style={{ minHeight: 84, textAlignVertical: 'top' }} />
        <Button title={saved ? 'Saved ✓' : 'Save'} disabled={note === s.orderNote && !saved} onPress={() => void save({ orderNote: note.trim() }).then((ok) => ok && showSaved())} />
      </Card>
    </Screen>
  );
}
