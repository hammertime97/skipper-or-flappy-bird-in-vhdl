import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { Button, Card, ErrorBox, Input, ListCard, ListRow, Loading, More, Row, Screen, StatTile, StatusPill, T, Tiles } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/dialog';
import { channelName, count, money, num, orderWhen, pace, parseNum, price, shortDate } from '@/lib/format';
import type { Forecast, ProductDetail, StockPlan } from '@/lib/types';

const RECENT = 5;

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pid = Number(id);
  const { user } = useAuth();
  const c = useTheme();
  const cur = user?.currency ?? 'USD';
  const { data: p, error, loading, refreshing, refresh } = useApi(() => api.product(pid));
  const [qty, setQty] = useState('1');
  const [stockDelta, setStockDelta] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setActionError(e as Error);
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <Loading />;
  if (error || !p) return <Screen edges={[]}>{error ? <ErrorBox error={error} onRetry={refresh} /> : null}</Screen>;

  const sold = Math.round(parseNum(qty) ?? 0);
  const delta = Math.round(parseNum(stockDelta) ?? 0);
  const archive = () =>
    confirm({
      title: 'Archive this product?',
      body: 'It disappears from your lists and forecasts. Its past sales still count, and adding the same SKU brings it back.',
      action: 'Archive',
      onYes: () => {
        setBusy('archive');
        api.archiveProduct(p.id).then(
          () => router.back(),
          (e) => {
            setActionError(e);
            setBusy(null);
          },
        );
      },
    });

  return (
    <Screen edges={[]} refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ title: 'Product' }} />
      <View style={{ gap: 4 }}>
        <T kind="title">{p.name}</T>
        <T kind="muted">{[p.sku, p.supplier, p.fulfilment === 'dropship' ? 'Dropship' : ''].filter(Boolean).join(' · ')}</T>
        {p.stock_plan ? <StatusPill status={p.stock_plan.status} /> : null}
      </View>

      {p.locked || !p.forecast || !p.stock_plan ? (
        <Card style={{ gap: Spacing.sm }}>
          <T style={{ fontWeight: '700' }}>🔒 No forecast for this one</T>
          <T kind="secondary">
            Your plan forecasts your {num(user?.billing.product_limit ?? 0)} best sellers.{user?.billing.plan === 'pro' ? '' : ' Pro covers 3 times as many.'}
          </T>
          {user?.billing.plan === 'pro' ? null : <Button title="See Pro" onPress={() => router.push('/paywall')} />}
        </Card>
      ) : (
        <>
          <WhatToDo p={p} plan={p.stock_plan} cur={cur} />
          {p.forecast.next_week >= 0.05 || p.weekly_units.slice(-12).some((v) => v > 0) ? <ForecastCard p={p} fc={p.forecast} cur={cur} /> : null}
        </>
      )}

      <Numbers p={p} cur={cur} />

      <Card style={{ gap: Spacing.md }}>
        <T kind="heading">Quick update</T>
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input label="Items sold" value={qty} onChangeText={setQty} keyboardType="number-pad" />
          </View>
          <Button title="Record sale" loading={busy === 'sale'} disabled={sold <= 0} onPress={() => act('sale', () => api.recordSale(p.id, sold))} />
        </Row>
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input label="Stock in, or out with a minus" value={stockDelta} onChangeText={setStockDelta} keyboardType="numbers-and-punctuation" placeholder="50 or -3" />
          </View>
          <Button
            title="Update"
            loading={busy === 'stock'}
            disabled={!delta}
            onPress={() =>
              act('stock', async () => {
                await api.adjustStock(p.id, delta, delta > 0 && p.incoming_qty > 0);
                setStockDelta('');
              })
            }
          />
        </Row>
        {actionError ? <ErrorBox error={actionError} /> : null}
      </Card>

      {p.recent_sales.length ? (
        <Card style={{ gap: Spacing.sm }}>
          <T kind="heading">Latest sales</T>
          {p.recent_sales.slice(0, RECENT).map((s) => (
            <Row key={s.id} style={{ justifyContent: 'space-between' }}>
              <T kind="secondary" style={{ flex: 1 }}>
                {shortDate(s.sold_at)} · {s.manual ? 'added by you' : channelName(s.channel)}
              </T>
              {s.manual ? (
                <T style={{ color: c.tint, fontWeight: '700' }} onPress={() => act(`undo:${s.id}`, () => api.undoSale(s.id))}>
                  Undo
                </T>
              ) : null}
              <T>
                {num(s.quantity)} × {price(s.unit_price, cur)}
              </T>
            </Row>
          ))}
        </Card>
      ) : null}

      <ListCard>
        <ListRow first icon="pencil" title="Edit product" onPress={() => router.push({ pathname: '/product/edit', params: { id: String(p.id) } })} />
        <ListRow icon="spark" title="Write a listing" onPress={() => router.push({ pathname: '/ai/listing', params: { productId: String(p.id) } })} />
      </ListCard>
      <Button title="Archive product" kind="danger" onPress={archive} loading={busy === 'archive'} />
    </Screen>
  );
}

/** The one thing to do about this product's stock, then the numbers behind it. */
function WhatToDo({ p, plan, cur }: { p: ProductDetail; plan: StockPlan; cur: string }) {
  const { user } = useAuth();
  const drop = p.fulfilment === 'dropship';
  const act = ['out_of_stock', 'reorder_now', 'low'].includes(plan.status);
  const headline =
    act && drop ? 'Ask your supplier for more'
    : act && plan.reorder_qty > 0 ? `Order ${num(plan.reorder_qty)}${plan.order_by ? ` ${orderWhen(plan.order_by)}` : ''}`
    : plan.status === 'on_the_way' ? 'Nothing to do: more is on the way'
    : plan.status === 'stock_unknown' ? 'How many do you have?'
    : plan.status === 'dead_stock' ? 'Not selling: bundle it or lower the price'
    : plan.status === 'no_demand' ? 'No sales yet'
    : plan.status === 'overstock' ? 'Plenty in stock: don’t reorder yet'
    : 'Nothing to do';
  return (
    <Card style={{ gap: Spacing.sm }}>
      <T kind="heading">{headline}</T>
      <T kind="secondary">{plan.reason}</T>
      {plan.status === 'stock_unknown' ? (
        <Button title="Add stock counts" onPress={() => router.push('/stock-counts')} />
      ) : (
        <>
          <Tiles>
            <StatTile label={drop ? 'Supplier has' : 'In stock'} value={num(p.stock_qty)} />
            {p.incoming_qty ? <StatTile label="On the way" value={num(p.incoming_qty)} /> : null}
            <StatTile label="Runs out" value={p.stock_qty <= 0 ? 'Now' : plan.stockout_date ? shortDate(plan.stockout_date) : 'Not soon'} />
          </Tiles>
          {act && !drop && plan.reorder_qty > 0 ? (
            <>
              <Button title={p.cost_price ? `Order it · ${money(plan.reorder_qty * p.cost_price, cur)}` : 'Order it'} onPress={() => router.push('/orders')} />
              <More label="Why this many?">
                {`Enough for the ${count(p.lead_time_days, 'day')} delivery takes, ${user?.settings?.bufferDays ? `${user.settings.bufferDays} spare days, ` : ''}plus ${count(user?.settings?.coverWeeks ?? 2, 'week')} of sales and ${num(plan.safety_stock)} spare for a busy week${p.incoming_qty ? `, minus the ${num(p.incoming_qty)} on the way` : ''}.`}
              </More>
            </>
          ) : null}
        </>
      )}
    </Card>
  );
}

function ForecastCard({ p, fc, cur }: { p: ProductDetail; fc: Forecast; cur: string }) {
  const recent = p.weekly_units.slice(-12);
  const bars = [
    ...recent.map((v, i) => ({ label: i === 0 ? `${recent.length} weeks ago` : i === recent.length - 1 ? 'Last 7 days' : `${recent.length - 1 - i} weeks ago`, value: v })),
    ...fc.weeks.map((v, i) => ({ label: i === 0 ? 'Next week' : `In ${i + 1} weeks`, value: v, forecast: true })),
  ];
  const moving = (fc.trend === 'rising' || fc.trend === 'declining') && fc.next_week >= 2;
  return (
    <Card style={{ gap: Spacing.sm }}>
      <T kind="heading">{fc.next_week < 0.05 ? 'No sales expected' : `Sells about ${pace(fc.next_week)}`}</T>
      <T kind="secondary">
        {fc.next_week < 0.05
          ? 'Nobody bought it lately.'
          : `Next week likely ${num(fc.lower[0])} to ${num(fc.upper[0])}, about ${money(fc.next_week * p.sell_price, cur)}.${moving ? ` ${fc.trend === 'rising' ? 'Up' : 'Down'} ${Math.abs(Math.round((fc.trend_pct ?? 0) * 100))}% this month.` : ''}`}
      </T>
      <BarChart data={bars} readout={(d) => `${d.label}: ${num(d.value, d.forecast && d.value < 10 ? 1 : 0)}${d.forecast ? ' expected' : ' sold'}`} format={(v) => num(v, v < 5 ? 1 : 0)} />
      <More label="How good is this forecast?">
        {fc.accuracy != null
          ? `We tested it on the last ${fc.tested_weeks} weeks of your own sales and it was ${Math.round(fc.accuracy * 100)}% right.${fc.accuracy < 0.5 ? ' Sales of this product jump around, so treat it as a rough guide.' : ''}${fc.seasonal ? ' It uses the same time last year too.' : ''}`
          : 'There isn’t enough history to test it yet. It gets sharper after 8 weeks of sales.'}
      </More>
    </Card>
  );
}

/** Price, cost, what a sale leaves, and what another price would do. */
function Numbers({ p, cur }: { p: ProductDetail; cur: string }) {
  const c = useTheme();
  const [test, setTest] = useState('');
  // This product's own fee rate from its last 30 days, else the store's average, else no fee (and we say so).
  const own = p.revenue_30d && p.fees_30d !== undefined ? p.fees_30d / p.revenue_30d : null;
  const rate = own ?? p.store_fee_rate ?? null;
  const keep = (at: number) => at - p.cost_price - at * (rate ?? 0);
  const now = keep(p.sell_price), known = p.cost_price > 0;
  const t = parseNum(test), next = t !== null && t > 0 ? keep(t) : null;

  let verdict = '';
  if (next !== null && t !== null) {
    if (next <= 0) verdict = `At ${price(t, cur)} you lose ${price(-next, cur)} on every sale.`;
    else if (now <= 0) verdict = `You’d keep ${price(next, cur)} a sale. Today you lose money on each one.`;
    else {
      const change = now / next - 1; // sales needed to earn the same
      verdict =
        Math.abs(change) < 0.01 ? 'About the same as today.'
        : change < 0 ? `You’d keep ${price(next, cur)} a sale. Even with ${Math.round(-change * 100)}% fewer sales you’d earn the same.`
        : `You’d keep ${price(next, cur)} a sale. You’d need ${Math.round(change * 100)}% more sales to earn the same.`;
    }
  }
  return (
    <Card style={{ gap: Spacing.sm }}>
      <T kind="heading">Money</T>
      <Tiles>
        <StatTile label="Price" value={price(p.sell_price, cur)} />
        <StatTile label="You pay" value={known ? price(p.cost_price, cur) : 'Not set'} />
      </Tiles>
      <Tiles>
        <StatTile label="You keep per sale" value={known ? price(now, cur) : '?'} />
        <StatTile label="Sold in 30 days" value={num(p.units_30d ?? 0)} />
      </Tiles>
      {known ? (
        <View style={{ gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: Spacing.md }}>
          <Input label="Try another price" value={test} onChangeText={setTest} keyboardType="decimal-pad" placeholder={(Math.floor(p.sell_price * 1.1) + 0.99).toFixed(2)} />
          {verdict ? <T style={{ fontWeight: '600', color: next !== null && next <= 0 ? c.critical : c.text }}>{verdict}</T> : null}
          <T kind="muted">{rate === null ? 'Before platform fees. They come off once you have sales.' : `After what you pay and ${Math.round(rate * 100)}% fees, ${own !== null ? 'this product’s real rate' : 'your store’s average'}.`}</T>
        </View>
      ) : (
        <Button title="Add what you pay for it" kind="secondary" onPress={() => router.push({ pathname: '/product/edit', params: { id: String(p.id) } })} />
      )}
    </Card>
  );
}
