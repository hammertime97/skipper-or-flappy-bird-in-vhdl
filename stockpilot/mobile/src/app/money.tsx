import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { ExportButton } from '@/components/export-button';
import { InsightSections, ProTeaser } from '@/components/insights';
import { CountUp, Sky, SkyText } from '@/components/sky';
import { Button, Card, Chips, Empty, ErrorBox, Input, ListCard, ListRow, Loading, More, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { channelName, count, money, monthName, num, parseNum } from '@/lib/format';
import type { MonthReport } from '@/lib/types';

/** Months the Free plan can open (this one and the last). */
const FREE_MONTHS = 2;

/** Month by month: sales in, everything out, and what's really left. */
export default function MoneyReport() {
  const { user } = useAuth();
  const cur = user?.currency ?? 'USD';
  const pro = user?.billing.plan === 'pro';
  const { data, error, loading, refreshing, refresh } = useApi(() => api.moneyReport());
  const insights = useApi(async () => (pro ? api.insights() : null));
  const [picked, setPicked] = useState<string | null>(null);

  const months = pro ? (data ?? []) : (data ?? []).slice(0, FREE_MONTHS);
  const r = months.find((m) => m.month === picked) ?? months.find((m) => m.revenue > 0) ?? months[0];
  const sold = (data ?? []).some((m) => m.revenue > 0);

  return (
    <Screen edges={[]} refreshing={refreshing} onRefresh={refresh}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {data && !sold ? (
        <Empty title="No sales in the last year" body="Import your sales and see what’s left each month after fees, products and ads." action={<Button title="Import my sales" onPress={() => router.push('/import')} />} />
      ) : null}
      {r && sold ? (
        <>
          <Chips value={r.month} onChange={setPicked} options={months.map((m) => ({ value: m.month, label: monthName(m.month, false) + (m.month.slice(0, 4) === months[0].month.slice(0, 4) ? '' : ` ${m.month.slice(2, 4)}`) }))} />
          <MonthCard key={r.month} r={r} cur={cur} onSaved={refresh} />
          {r.channels.length > 1 ? (
            <Card style={{ gap: Spacing.sm }}>
              <T kind="heading">By platform</T>
              {r.channels.map((ch) => (
                <Row key={ch.channel} style={{ justifyContent: 'space-between' }}>
                  <T style={{ flex: 1 }}>{channelName(ch.channel)}</T>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T style={{ fontWeight: '700' }}>{money(ch.profit, cur)}</T>
                    <T kind="muted">of {money(ch.revenue, cur)} sales</T>
                  </View>
                </Row>
              ))}
            </Card>
          ) : null}
          {pro && months.length > 2 ? (
            <Card style={{ gap: Spacing.xs }}>
              <T kind="heading">What was left, by month</T>
              <BarChart
                data={[...months].reverse().map((m) => ({ label: monthName(m.month, false).slice(0, 3), value: Math.max(0, m.net) }))}
                readout={(d) => `${d.label}: ${money(d.value, cur)}`}
                hint="Touch a bar to see the month"
              />
            </Card>
          ) : null}
          {pro ? (
            <>
              {insights.data ? <InsightSections data={insights.data} cur={cur} /> : null}
              <ExportButton
                what="money"
                title="Export months to spreadsheet"
                rows={() => [
                  ['Month', 'Sales', 'Platform fees', 'Product cost', 'Ads', 'Shipping', 'Other costs', 'What’s left', 'Orders', 'Items'],
                  ...months.map((m) => [m.month, m.revenue, m.fees, m.product_cost, m.ads, m.shipping, m.other, m.net, m.orders, m.units]),
                ]}
              />
            </>
          ) : (
            <ProTeaser title="A full year, and your money makers" body="Every month side by side, the products that earn most of your profit, and which ones to bundle." />
          )}
          {user?.settings && !user.settings.goal ? (
            <ListCard>
              <ListRow first icon="target" title="Set a goal, tax and monthly costs" onPress={() => router.push('/settings/money')} />
            </ListCard>
          ) : null}
          <More label="How is this worked out?">
            Sales minus each platform’s fees (change them in Settings → Selling fees), minus what you pay per item today, minus the costs you add here. Good for running your shop; for taxes, ask your accountant.
          </More>
        </>
      ) : null}
    </Screen>
  );
}

function MonthCard({ r, cur, onSaved }: { r: MonthReport; cur: string; onSaved: () => Promise<unknown> }) {
  const c = useTheme();
  const { user } = useAuth();
  const { goal = 0, taxPct = 0 } = user?.settings ?? {};
  const tax = taxPct && r.net > 0 ? (r.net * taxPct) / 100 : 0;
  const has = r.ads + r.shipping + r.other > 0;
  const [open, setOpen] = useState(false);
  const show = (v: number) => (v ? String(v) : '');
  const [form, setForm] = useState({ ads: show(r.ads), shipping: show(r.shipping), other: show(r.other) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.setMonthCosts(r.month, { ads: parseNum(form.ads) ?? 0, shipping: parseNum(form.shipping) ?? 0, other: parseNum(form.other) ?? 0 });
      await onSaved();
      setOpen(false);
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };
  const lines: [string, number][] = [
    ['Platform fees', -r.fees],
    ['Products', -r.product_cost],
    ['Ads', -r.ads],
    ['Shipping', -r.shipping],
    ['Other', -r.other],
  ];
  return (
    <>
      <Sky mood={r.net < 0 ? 'down' : 'up'} skyStyle={{ padding: Spacing.lg, paddingBottom: 48 }}>
        <SkyText>
          What’s left in {monthName(r.month)}{r.so_far ? ', so far' : ''}
        </SkyText>
        <CountUp value={r.net} format={(v) => money(v, cur)} numberOfLines={1} />
        <SkyText style={{ fontWeight: '400', color: '#ffffff' }}>
          {r.revenue > 0 ? `${Math.round((r.net / r.revenue) * 100)}% of what customers paid · ${count(r.orders, 'order')}` : 'No sales in this month'}
        </SkyText>
      </Sky>
      <Card style={{ gap: Spacing.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ fontWeight: '700' }}>Sales</T>
          <T style={{ fontWeight: '700' }}>{money(r.revenue, cur)}</T>
        </Row>
        {lines.filter(([, v], i) => i < 2 || v).map(([label, v]) => (
          <Row key={label} style={{ justifyContent: 'space-between' }}>
            <T kind="secondary">{label}</T>
            <T kind="secondary">{money(v, cur)}</T>
          </Row>
        ))}
        <Row style={{ justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, paddingTop: Spacing.sm }}>
          <T style={{ fontWeight: '700' }}>What’s left</T>
          <T style={{ fontWeight: '700' }}>{money(r.net, cur)}</T>
        </Row>
        {tax ? (
          <>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="secondary">Put aside for tax ({num(taxPct, 1)}%)</T>
              <T kind="secondary">{money(-tax, cur)}</T>
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <T style={{ fontWeight: '700' }}>Yours to spend</T>
              <T style={{ fontWeight: '700', color: c.positive }}>{money(r.net - tax, cur)}</T>
            </Row>
          </>
        ) : null}
        {goal && r.revenue > 0 ? <T kind="secondary">{r.net >= goal ? `✓ Goal of ${money(goal, cur)} reached` : `${money(goal - r.net, cur)} short of your ${money(goal, cur)} goal${r.so_far ? ', with days to go' : ''}`}</T> : null}
        {r.regular ? <T kind="muted">Uses your regular monthly costs from Settings.</T> : null}
        {r.units_without_cost ? (
          <T kind="muted" onPress={() => router.push({ pathname: '/stock-counts', params: { tab: 'cost' } })}>
            {count(r.units_without_cost, 'item')} sold with no cost price, so this looks too high. <T kind="muted" style={{ color: c.tint, fontWeight: '700' }}>Add costs</T>
          </T>
        ) : null}
        {open ? (
          <>
            <Row>
              <View style={{ flex: 1 }}>
                <Input label="Ads" value={form.ads} onChangeText={(v) => setForm({ ...form, ads: v })} keyboardType="decimal-pad" placeholder="250" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Shipping" value={form.shipping} onChangeText={(v) => setForm({ ...form, shipping: v })} keyboardType="decimal-pad" placeholder="80" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Other" value={form.other} onChangeText={(v) => setForm({ ...form, other: v })} keyboardType="decimal-pad" placeholder="20" />
              </View>
            </Row>
            <T kind="muted">Totals for {monthName(r.month)}. Leave out shipping that’s already in your cost per item. Other: apps, packaging, refunds.</T>
            {error ? <ErrorBox error={error} /> : null}
            <Button title="Save" onPress={save} loading={saving} />
          </>
        ) : (
          <Button title={has ? 'Change ads and other costs' : 'Add ads, shipping, other costs'} kind="secondary" onPress={() => setOpen(true)} />
        )}
      </Card>
    </>
  );
}
