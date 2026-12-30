import { router } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { Badge, Button, ErrorBox, ListCard, ListRow, Screen, Section } from '@/components/ui';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { startOver, undoImport } from '@/lib/connect';
import { confirm } from '@/lib/dialog';
import { datedName, shareSpreadsheet } from '@/lib/export';
import { channelName, count, shortDate } from '@/lib/format';

export default function DataSettings() {
  const { user, refreshUser, wipeOnPhone } = useAuth();
  const pro = user?.billing.plan === 'pro';
  const { data, refresh } = useApi(async () => ({ last: await api.lastImport(), archived: (await api.archivedProducts()).length }));
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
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

  const exportProducts = () =>
    run(async () => {
      const ps = await api.products();
      await shareSpreadsheet(datedName('products'), [
        ['SKU', 'Product', 'Category', 'Supplier', 'Cost', 'Price', 'In stock', 'On the way', 'Delivery days', 'Sold in 30 days', 'Profit in 30 days', 'Days left'],
        ...ps.map((p) => [p.sku, p.name, p.category, p.supplier, p.cost_price || '', p.sell_price, p.stock_known ? p.stock_qty : '', p.incoming_qty, p.lead_time_days, p.units_30d ?? 0, p.profit_30d ?? 0, p.days_of_stock ?? '']),
      ]);
    });
  const exportSales = () =>
    run(async () => {
      const rows = await api.allSales();
      await shareSpreadsheet(datedName('sales'), [
        ['Date', 'Order', 'Platform', 'SKU', 'Product', 'Quantity', 'Price each', 'Total'],
        ...rows.map((r) => [r.date, r.order, channelName(r.channel), r.sku, r.name, r.quantity, r.unit_price, r.quantity * r.unit_price]),
      ]);
    });
  const loadDemo = (key?: string) =>
    confirm({
      title: 'Load demo store?',
      body: 'This replaces all products and sales with a made-up store. To keep yours, save a backup first.',
      action: 'Replace my data',
      onYes: () =>
        void run(async () => {
          await api.seedDemo(key);
          await startOver();
          await refreshUser();
          router.navigate('/');
        }),
    });
  const last = data?.last;
  const undo = () =>
    confirm({
      title: 'Undo this import?',
      body: `“${last!.file}”: ${count(last!.sales, 'sale')} and ${count(last!.products, 'new product')} go away, and your stock goes back. Anything you changed yourself since then stays.`,
      action: 'Undo import',
      onYes: () =>
        void run(async () => {
          const r = await undoImport();
          await refresh();
          setNote(`Took back ${count(r.sales, 'sale')} and ${count(r.products, 'product')}.`);
        }),
    });

  return (
    <Screen edges={[]} topWhen={error ?? note}>
      {error ? <ErrorBox error={error} /> : null}
      {note ? <Badge text={`✓ ${note}`} tone="good" /> : null}
      <Section title="Export to a spreadsheet">
        <ListCard>
          <ListRow first icon="box" title="Products" body="Cost, price, stock and profit" badge={pro ? undefined : 'Pro'} onPress={() => (pro ? void exportProducts() : router.push('/paywall'))} />
          <ListRow icon="coin" title="Sales" body="Every sale, newest first" badge={pro ? undefined : 'Pro'} onPress={() => (pro ? void exportSales() : router.push('/paywall'))} />
        </ListCard>
      </Section>
      <Section title="Fix a mistake">
        <ListCard>
          <ListRow first icon="undo" title="Undo the last import" body={last ? `${last.file}, ${shortDate(last.at)}` : 'No import to undo'} onPress={last ? undo : undefined} />
          <ListRow icon="archive" title="Archived products" value={data ? String(data.archived) : undefined} onPress={() => router.push('/settings/archived')} />
        </ListCard>
      </Section>
      <Section title="Try a demo store">
        <ListCard>
          <ListRow first icon="search" title="Load small demo store" body="7 products" onPress={() => loadDemo()} />
          <ListRow icon="search" title="Load big demo store" body="550 products, 6 months of sales" onPress={() => loadDemo('bigstore')} />
        </ListCard>
      </Section>
      <Section title="Start over">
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
      </Section>
    </Screen>
  );
}
