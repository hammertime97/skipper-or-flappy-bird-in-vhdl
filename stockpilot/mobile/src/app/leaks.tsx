import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyStore } from '@/components/empty-store';
import { ExportButton } from '@/components/export-button';
import { ProTeaser } from '@/components/insights';
import { Button, Card, Empty, ErrorBox, Loading, More, Row, Screen, StatTile, T, Tiles } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import type { Leak, LeakKind } from '@/lib/types';

const KIND: Record<LeakKind, { label: string; why: string }> = {
  stockout: { label: 'Sold out', why: 'Customers still want these' },
  runs_out_early: { label: 'Will run out', why: 'Before a new delivery can arrive' },
  loss: { label: 'Selling at a loss', why: 'Each sale costs you money after fees' },
  thin_margin: { label: 'Priced too low', why: 'One return wipes out several sales' },
  price_slip: { label: 'Price slipped', why: 'Is an old discount still running?' },
  channel_gap: { label: 'Earns less on one platform', why: 'Because of fees or a lower price there' },
  dead_stock: { label: 'Cash stuck in stock', why: 'Not selling. Bundle or discount it' },
  overstock: { label: 'Too much stock', why: 'Enough for months. Pause reordering' },
  missing_cost: { label: 'Can’t check these yet', why: 'We don’t know what you pay for them' },
};
const FEW = 3;

/** Where the store quietly loses money, grouped by the kind of problem, biggest first. */
export default function ProfitLeaks() {
  const { user } = useAuth();
  const cur = user?.currency ?? 'USD';
  const pro = user?.billing.plan === 'pro';
  const { data, error, loading, refreshing, refresh } = useApi(() => api.leaks());

  const groups: { kind: LeakKind; items: Leak[]; monthly: number; cash: number }[] = [];
  for (const l of data?.items ?? []) {
    let g = groups.find((x) => x.kind === l.kind);
    if (!g) groups.push((g = { kind: l.kind, items: [], monthly: 0, cash: 0 }));
    g.items.push(l);
    g.monthly += l.monthly;
    g.cash += l.cash;
  }
  // Money lost every month first, then cash that's stuck, then what can't be checked yet.
  const rank = (g: (typeof groups)[number]) => (g.kind === 'missing_cost' ? 2 : g.cash > 0 ? 1 : 0);
  groups.sort((a, b) => rank(a) - rank(b) || b.monthly - a.monthly);

  return (
    <Screen edges={[]} refreshing={refreshing} onRefresh={refresh}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {data && data.products === 0 ? <EmptyStore body="Import your sales and see where money slips away." /> : null}
      {data && data.products > 0 && data.count === 0 ? <Empty title="No leaks found ✓" body="Your prices cover cost and fees, and stock is moving. Check again after your next import." /> : null}
      {data && data.count > 0 ? (
        <>
          <Tiles>
            <StatTile label="Slipping away a month" value={money(data.monthly_total, cur)} />
            <StatTile label="Cash stuck in stock" value={money(data.cash_total, cur)} />
          </Tiles>
          {groups.map((g) => (
            <Group key={g.kind} g={g} cur={cur} />
          ))}
          {data.locked_count > 0 ? (
            <ProTeaser
              title={`${data.locked_count} more leak${data.locked_count === 1 ? '' : 's'} found`}
              body={`You see the ${data.items.length} biggest. Pro shows every one, with the fix.`}
            />
          ) : null}
          {pro ? (
            <ExportButton
              what="profit-leaks"
              title="Export leaks to spreadsheet"
              rows={() => [
                ['Type', 'Product', 'Problem', 'Fix', 'Per month', 'Cash tied up', 'Suggested price'],
                ...data.items.map((l) => [KIND[l.kind].label, l.product_name ?? '', l.title, l.fix, Math.round(l.monthly * 100) / 100, Math.round(l.cash * 100) / 100, l.suggested_price ?? '']),
              ]}
            />
          ) : null}
          <More label="How is this worked out?">{data.how}</More>
        </>
      ) : null}
    </Screen>
  );
}

function Group({ g, cur }: { g: { kind: LeakKind; items: Leak[]; monthly: number; cash: number }; cur: string }) {
  const [all, setAll] = useState(false);
  const items = all || g.items.length <= FEW + 1 ? g.items : g.items.slice(0, FEW);
  const { label, why } = KIND[g.kind];
  return (
    <Card style={{ paddingHorizontal: 0, paddingBottom: Spacing.xs, gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: Spacing.lg }}>
        <View style={{ flex: 1 }}>
          <T kind="heading">{label}</T>
          <T kind="muted">{why}</T>
        </View>
        {g.kind === 'missing_cost' ? null : (
          <View style={{ alignItems: 'flex-end' }}>
            <T kind="heading">{money(g.cash > 0 ? g.cash : g.monthly, cur)}</T>
            <T kind="muted">{g.cash > 0 ? 'stuck' : 'a month'}</T>
          </View>
        )}
      </Row>
      <View>
        {items.map((l) => (
          <LeakRow key={l.id} l={l} cur={cur} />
        ))}
      </View>
      {items.length < g.items.length ? (
        <Button title={`Show all ${g.items.length}`} kind="secondary" onPress={() => setAll(true)} style={{ marginHorizontal: Spacing.lg, marginBottom: Spacing.sm, minHeight: 40 }} />
      ) : null}
    </Card>
  );
}

/** One leak: the product and the fix in a line. Tap to see why. */
function LeakRow({ l, cur }: { l: Leak; cur: string }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)}
      style={({ pressed }) => [
        { paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, gap: Spacing.sm },
        pressed && { backgroundColor: c.surfaceAlt },
      ]}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>{l.product_name ?? l.title}</T>
          <T kind="muted">{l.short}</T>
        </View>
        {l.kind === 'missing_cost' ? null : <T style={{ fontWeight: '700' }}>{money(l.cash > 0 ? l.cash : l.monthly, cur)}</T>}
        <T kind="muted">{open ? '▴' : '▾'}</T>
      </Row>
      {open ? (
        <>
          <T kind="secondary">{l.detail}</T>
          <T>{l.fix}</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {l.kind === 'stockout' || l.kind === 'runs_out_early' ? <Button title="Order it" onPress={() => router.push('/orders')} style={{ minHeight: 40 }} /> : null}
            {l.product_id ? <Button kind="secondary" title="Open product" onPress={() => router.push(`/product/${l.product_id}`)} style={{ minHeight: 40 }} /> : null}
            {l.kind === 'missing_cost' ? <Button title="Add costs" onPress={() => router.push({ pathname: '/stock-counts', params: { tab: 'cost' } })} style={{ minHeight: 40 }} /> : null}
          </Row>
        </>
      ) : null}
    </Pressable>
  );
}
