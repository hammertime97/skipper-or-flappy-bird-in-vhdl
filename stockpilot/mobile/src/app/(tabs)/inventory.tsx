import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { ExportButton } from '@/components/export-button';
import { Button, Chips, Empty, ErrorBox, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { num, price } from '@/lib/format';
import type { Product } from '@/lib/types';

type Filter = 'all' | 'low' | 'out' | 'dead' | 'dropship';

function matches(p: Product, f: Filter, buffer: number) {
  switch (f) {
    case 'low':
      return p.days_of_stock != null && p.days_of_stock <= Math.max(14, p.lead_time_days + 7 + buffer) && p.stock_qty > 0;
    case 'out':
      return p.stock_known && p.stock_qty <= 0;
    case 'dead':
      return p.stock_qty > 0 && (p.units_30d ?? 0) === 0;
    case 'dropship':
      return p.fulfilment === 'dropship';
    default:
      return true;
  }
}

export default function InventoryScreen() {
  const c = useTheme();
  const { user } = useAuth();
  const buffer = user?.settings?.bufferDays ?? 0;
  const cur = user?.currency ?? 'USD';
  const { data, error, loading, refreshing, refresh } = useApi(() => api.products());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (data ?? []).filter(
      (p) => matches(p, filter, buffer) && (!ql || p.name.toLowerCase().includes(ql) || p.sku.toLowerCase().includes(ql) || p.category.toLowerCase().includes(ql)),
    ).sort((a, b) => (b.revenue_30d ?? 0) - (a.revenue_30d ?? 0) || a.name.localeCompare(b.name)); // best sellers first
  }, [data, q, filter, buffer]);

  const tally = (f: Filter) => num((data ?? []).filter((p) => matches(p, f, buffer)).length);
  const exportStock = (
    <ExportButton
            what="stock"
            title="Export stock list to spreadsheet"
            rows={() => [
              ['SKU', 'Product', 'Category', 'Supplier', 'In stock', 'Unit cost', 'Price', 'Margin %', 'Sold (7 days)', 'Sold (30 days)', 'Revenue (30 days)', 'Profit after fees (30 days)', 'Days of stock left'],
              ...rows.map((p) => [
                p.sku, p.name, p.category, p.supplier, p.stock_known ? p.stock_qty : '', p.cost_price || '', p.sell_price,
                p.margin_pct == null ? '' : Math.round(p.margin_pct * 100), p.units_7d ?? 0, p.units_30d ?? 0, p.revenue_30d ?? 0,
                p.profit_30d ?? 0, p.days_of_stock ?? '',
              ]),
            ]}
          />
  );

  return (
    <Screen scroll={false}>
      <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T kind="title">Stock</T>
          <Button title="+ Add" onPress={() => router.push('/product/edit')} style={{ minHeight: 38 }} />
        </Row>
        <Input value={q} onChangeText={setQ} placeholder="Search name, SKU or category" autoCorrect={false} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${tally('all')}` },
            { value: 'low', label: `Running low ${tally('low')}` },
            { value: 'out', label: `Sold out ${tally('out')}` },
            { value: 'dead', label: `Not selling ${tally('dead')}` },
            ...((data ?? []).some((p) => p.fulfilment === 'dropship') ? [{ value: 'dropship' as Filter, label: `Dropship ${tally('dropship')}` }] : []),
          ]}
        />
      </View>
      {loading ? <Loading /> : null}
      {error ? (
        <View style={{ paddingHorizontal: Spacing.lg }}>
          <ErrorBox error={error} onRetry={refresh} />
        </View>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl * 2, gap: Spacing.sm }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListEmptyComponent={
          !loading && !error ? (
            <Empty
              title={data?.length ? 'Nothing matches' : 'No products yet'}
              body={data?.length ? 'Try another search or filter.' : 'Import your sales, or add a product by hand.'}
              action={data?.length ? undefined : <Button title="Import my sales" kind="secondary" onPress={() => router.push('/import')} />}
            />
          ) : undefined
        }
        ListFooterComponent={rows.length ? <View>{exportStock}</View> : undefined}
        renderItem={({ item: p }) => {
          const out = p.stock_known && p.stock_qty <= 0;
          const low = matches(p, 'low', buffer);
          const sold = p.units_30d ?? 0;
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/product/${p.id}`)}
              style={({ pressed }) => [
                { backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md },
                pressed && { opacity: 0.7 },
              ]}>
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <T numberOfLines={2} style={{ fontWeight: '700' }}>
                    {p.name}
                  </T>
                  <T kind="muted">
                    {price(p.sell_price, cur)} · {sold ? `${num(sold)} sold in 30 days` : 'no sales in 30 days'}
                    {p.fulfilment === 'dropship' ? ' · dropship' : ''}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T style={{ fontWeight: '800', color: out ? c.critical : c.text }}>{!p.stock_known ? 'Add stock' : out ? 'Sold out' : num(p.stock_qty)}</T>
                  {p.stock_known && !out ? (
                    <T kind="muted" style={low ? { color: c.critical, fontWeight: '700' } : undefined}>
                      {low ? `${Math.max(1, Math.round(p.days_of_stock!))} days left` : p.fulfilment === 'dropship' ? 'at supplier' : 'in stock'}
                    </T>
                  ) : null}
                </View>
              </Row>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}
