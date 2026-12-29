import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { ExportButton } from '@/components/export-button';
import { InsightSections, ProTeaser } from '@/components/insights';
import { Button, Card, Chips, Empty, ErrorBox, Input, Loading, More, Row, Screen, T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { channelName, count, money, monthName, parseNum } from '@/lib/format';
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
          <More label="How is this worked out?">
            Sales minus each platform’s fees (change them under Account → Selling fees), minus what you pay per item today, minus the costs you add here. Good for running your shop; for taxes, ask your accountant.
          </More>
        </>
      ) : null}
    </Screen>
  );
}

function MonthCard({ r, cur, onSaved }: { r: MonthReport; cur: string; onSaved: () => Promise<unknown> }) {
  const c = useTheme();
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
  const soft = 'rgba(255,255,255,0.8)';
  return (
    <>
      <View style={{ backgroundColor: r.net < 0 ? c.critical : c.hero, borderRadius: Radius.lg, padding: Spacing.lg }}>
        <Text style={{ color: soft, fontSize: 14, fontWeight: '600' }}>
          What’s left in {monthName(r.month)}{r.so_far ? ', so far' : ''}
        </Text>
        <Text style={{ color: '#ffffff', fontSize: 38, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{money(r.net, cur)}</Text>
        <Text style={{ color: soft, fontSize: 14 }}>
          {r.revenue > 0 ? `${Math.round((r.net / r.revenue) * 100)}% of what customers paid · ${count(r.orders, 'order')}` : 'No sales in this month'}
        </Text>
      </View>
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
