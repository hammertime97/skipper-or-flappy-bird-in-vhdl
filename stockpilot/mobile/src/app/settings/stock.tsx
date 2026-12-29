import { router } from 'expo-router';
import { useState } from 'react';

import { Choice, Setting, Stepper, useStoreSettings } from '@/components/setting-rows';
import { Badge, Button, ErrorBox, ListCard, ListRow, Screen } from '@/components/ui';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { confirm } from '@/lib/dialog';
import { count, money } from '@/lib/format';

export default function StockSettings() {
  const { s, cur, save, error } = useStoreSettings();
  const [note, setNote] = useState<string | null>(null);
  // What the choices mean for this store, right now.
  const { data, refresh } = useApi(async () => {
    const F = await api.forecasts();
    const need = F.items.filter((it) => !it.locked && it.product.fulfilment !== 'dropship' && (it.stock_plan?.reorder_qty ?? 0) > 0);
    return { tracked: F.items.length, products: need.length, cost: need.reduce((n, it) => n + it.stock_plan!.reorder_qty * it.product.cost_price, 0) };
  });
  const change = async (patch: Parameters<typeof save>[0]) => {
    if (await save(patch)) await refresh();
  };
  const days = (v: number) => count(v, 'day');

  return (
    <Screen edges={[]} topWhen={note}>
      {error ? <ErrorBox error={error} /> : null}
      {note ? <Badge text={`✓ ${note}`} tone="good" /> : null}
      {data?.tracked ? (
        <ListCard>
          <ListRow
            first
            icon="truck"
            title={data.products ? `${count(data.products, 'product')} to order` : 'Nothing to order'}
            body="With the choices below"
            right={data.cost > 0 ? money(data.cost, cur) : undefined}
            onPress={() => router.push('/orders')}
          />
        </ListCard>
      ) : null}
      <Setting title="How long should an order last?" body="Longer means fewer orders, but more cash in stock.">
        <Choice label="An order lasts" value={s.coverWeeks} onChange={(v) => void change({ coverWeeks: v })} options={[1, 2, 3, 4, 6, 8].map((v) => ({ value: v, label: count(v, 'week') }))} />
      </Setting>
      <Setting title="Order early, in case a delivery is late" body="We warn you this many days sooner, and orders are a little bigger.">
        <Choice label="Order early by" value={s.bufferDays} onChange={(v) => void change({ bufferDays: v })} options={[0, 3, 5, 7, 14].map((v) => ({ value: v, label: v ? days(v) : 'No extra days' }))} />
      </Setting>
      <Setting title="Usual delivery time" body="Given to new products, from your order to your door. You can set it per supplier too.">
        <Stepper label="Usual delivery time" value={s.leadDays} min={0} max={120} unit={days} onChange={(v) => void save({ leadDays: v })} />
        <Button
          title={`Use ${days(s.leadDays)} for all my products`}
          kind="secondary"
          onPress={() =>
            confirm({
              title: 'Change every product?',
              body: `All your products get a delivery time of ${days(s.leadDays)}, whatever they have now.`,
              action: 'Change them all',
              onYes: () =>
                void api.setLeadForAll(s.leadDays).then(async (r) => {
                  setNote(`${count(r.updated, 'product')} changed.`);
                  await refresh();
                }),
            })
          }
        />
      </Setting>
      <ListCard>
        <ListRow first icon="people" title="Set it per supplier" onPress={() => router.push('/settings/suppliers')} />
      </ListCard>
    </Screen>
  );
}
