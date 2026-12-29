import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ForecastLineChart } from '@/components/charts';
import { Button, Card, Chips, Empty, ErrorBox, ListCard, ListRow, Loading, Row, Screen, StatTile, StatusPill, T, Tiles } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { EmptyStore } from '@/components/empty-store';
import { ExportButton } from '@/components/export-button';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { count, money, num, orderWhen, pace } from '@/lib/format';
import type { ForecastItem, StockStatus } from '@/lib/types';

type Filter = 'action' | 'all' | 'rising' | 'declining';
const PAGE = 10; // the first few, then more on request
const ACTION: StockStatus[] = ['out_of_stock', 'reorder_now', 'low'];

export default function ForecastScreen() {
  const { user } = useAuth();
  const { data, error, loading, refreshing, refresh } = useApi(() => api.forecasts(4));
  const [filter, setFilter] = useState<Filter>('action');
  const [shown, setShown] = useState(PAGE);
  const pro = user?.billing.plan === 'pro';
  const productLimit = user?.billing.product_limit ?? 0;
  const cur = data?.currency ?? 'USD';
  const event = data?.events.find((e) => e.in_days <= 28);

  const matches = (it: ForecastItem, f: Filter) => {
    if (it.locked) return f === 'all';
    if (f === 'action') return ACTION.includes(it.stock_plan!.status);
    if (f === 'rising') return moves(it, 'rising');
    if (f === 'declining') return moves(it, 'declining');
    return true;
  };
  const tally = (f: Filter) => num((data?.items ?? []).filter((it) => matches(it, f)).length);
  const items = (data?.items ?? []).filter((it) => matches(it, filter));

  const sold = !!data?.store.weekly_revenue_history.some((v) => v > 0);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View>
        <T kind="title">Next week</T>
      </View>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {data && data.items.length === 0 ? (
        <EmptyStore body="Import your sales to see what you’ll sell next week." />
      ) : null}

      {data && data.items.length > 0 && !sold ? <Empty title="No sales yet" body="Import your sales, or record them on a product. A few weeks are enough for a first forecast." action={<Button title="Import my sales" onPress={() => router.push('/import')} />} /> : null}

      {data && data.items.length > 0 && sold ? (
        <>
          <Tiles>
            <StatTile label="Expected revenue" value={money(data.store.next_weeks_revenue[0] ?? 0, cur)} />
            <StatTile label="Expected profit" value={money(data.store.next_weeks_profit[0] ?? 0, cur)} />
          </Tiles>
          {data.store.weekly_revenue_history.length > 1 ? (
            <Card style={{ gap: Spacing.sm }}>
              <T kind="heading">Revenue by week</T>
              <ForecastLineChart
                history={data.store.weekly_revenue_history.slice(-16)}
                forecast={data.store.next_weeks_revenue}
                lower={data.store.revenue_band?.lower}
                upper={data.store.revenue_band?.upper}
                readout={(i, v, isFc) => {
                  const hist = Math.min(16, data.store.weekly_revenue_history.length);
                  const label = isFc ? `Forecast, week +${i - hist + 1}` : i === hist - 1 ? 'Last 7 days' : `${hist - 1 - i} wks ago`;
                  return `${label}: ${money(v, cur)}`;
                }}
              />
            </Card>
          ) : null}

          {data.store.restock_budget.now > 0 || event ? (
            <ListCard>
              {data.store.restock_budget.now > 0 ? (
                <ListRow
                  first
                  icon="truck"
                  title={`${money(data.store.restock_budget.now, cur)} to restock now`}
                  body={data.store.restock_budget.next_two_weeks > 0 ? `Then about ${money(data.store.restock_budget.next_two_weeks, cur)} in the next two weeks` : 'At cost price'}
                  onPress={() => router.push('/orders')}
                />
              ) : null}
              {event ? (
                <ListRow
                  first={!(data.store.restock_budget.now > 0)}
                  icon="bell"
                  tone="neutral"
                  title={`${event.name} ${event.in_days === 0 ? 'is today' : event.in_days === 1 ? 'is tomorrow' : `in ${event.in_days} days`}`}
                  body="Sales can jump. Check your best sellers’ stock"
                />
              ) : null}
            </ListCard>
          ) : null}

          <Chips
            value={filter}
            onChange={(f) => { setFilter(f); setShown(PAGE); }}
            options={[
              { value: 'action', label: `Needs action ${tally('action')}` },
              { value: 'rising', label: `Rising ${tally('rising')}` },
              { value: 'declining', label: `Falling ${tally('declining')}` },
              { value: 'all', label: `All ${tally('all')}` },
            ]}
          />
          {items.length === 0 ? <Empty title="All clear" body="Nothing in this list right now." /> : null}
          {items.slice(0, shown).map((it) => (
            <ForecastRow key={it.product.id} item={it} cur={cur} />
          ))}
          {items.length > shown ? (
            <Button title="Show more" kind="secondary" onPress={() => setShown(shown + (shown > PAGE ? 50 : 20))} />
          ) : null}

          {data.locked_count > 0 ? (
            <Card style={{ gap: Spacing.sm }}>
              <T style={{ fontWeight: '700' }}>
                {count(data.locked_count, 'more product isn’t', 'more products aren’t')} tracked yet
              </T>
              <T kind="secondary">
                {pro
                  ? `Pro forecasts your ${productLimit} best sellers. The rest still show in the Stock tab.`
                  : `Free forecasts your ${productLimit} best sellers. Pro covers 3 times as many.`}
              </T>
              {pro ? null : <Button title="Unlock with Pro" onPress={() => router.push('/paywall')} />}
            </Card>
          ) : null}
          <ExportButton
            what="forecasts"
            title="Export forecasts to spreadsheet"
            rows={() => [
              ['SKU', 'Product', 'Status', 'In stock', 'Next week (units)', 'Likely low', 'Likely high', 'Week 2', 'Week 3', 'Week 4', 'Trend', 'Accuracy %', 'Suggested order', 'Order by', 'Runs out'],
              ...data.items
                .filter((it) => !it.locked && it.forecast && it.stock_plan)
                .map((it) => {
                  const f = it.forecast!, sp = it.stock_plan!;
                  return [
                    it.product.sku, it.product.name, sp.status.replace(/_/g, ' '), it.product.stock_known ? it.product.stock_qty : '',
                    f.next_week, f.lower[0], f.upper[0], f.weeks[1], f.weeks[2], f.weeks[3], f.trend,
                    f.accuracy == null ? '' : Math.round(f.accuracy * 100), sp.reorder_qty, sp.order_by ?? '', sp.stockout_date ?? '',
                  ];
                }),
            ]}
          />

        </>
      ) : null}
    </Screen>
  );
}

/** Up or down is only worth saying once a product sells every week; below that a single sale looks like +100%. */
const moves = (it: ForecastItem, trend: 'rising' | 'declining') => it.forecast!.trend === trend && Math.max(it.forecast!.next_week, it.product.units_7d ?? 0) >= 2;

function ForecastRow({ item, cur }: { item: ForecastItem; cur: string }) {
  const c = useTheme();
  const p = item.product;
  const box = { backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.md, gap: 4 };
  if (item.locked) {
    return (
      <Pressable accessibilityRole="button" onPress={() => router.push('/paywall')} style={box}>
        <T style={{ fontWeight: '700' }}>{p.name}</T>
        <T kind="muted">🔒 Pro forecast</T>
      </Pressable>
    );
  }
  const fc = item.forecast!;
  const plan = item.stock_plan!;
  const moving = moves(item, 'rising') || moves(item, 'declining');
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/product/${p.id}`)} style={({ pressed }) => [box, pressed && { opacity: 0.7 }]}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 4 }}>
          <T numberOfLines={2} style={{ fontWeight: '700' }}>
            {p.name}
          </T>
          <StatusPill status={plan.status} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T style={{ fontWeight: '700' }}>{fc.next_week < 0.05 ? 'No sales' : `Sells ${pace(fc.next_week)}`}</T>
          {moving ? (
            <T kind="muted" style={{ color: fc.trend === 'rising' ? c.positive : c.negative }}>
              {fc.trend === 'rising' ? '▲' : '▼'} {Math.abs(Math.round((fc.trend_pct ?? 0) * 100))}%
            </T>
          ) : null}
        </View>
      </Row>
      {plan.reorder_qty > 0 ? (
        <T kind="secondary">
          {plan.stockout_in_days ? `${plan.stockout_in_days} days left. ` : ''}Order {num(plan.reorder_qty)}
          {plan.order_by ? ` ${orderWhen(plan.order_by)}` : ''}
          {item.product.cost_price ? ` · ${money(plan.reorder_qty * item.product.cost_price, cur)}` : ''}
        </T>
      ) : plan.status === 'healthy' ? null : (
        <T kind="secondary">{plan.reason}</T>
      )}
    </Pressable>
  );
}
