import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { Icon, type IconName } from '@/components/icons';
import { CountUp, FlightPath, moodOf, Sky, SkyButton, skyPad, SkyText } from '@/components/sky';
import { Text } from '@/components/text';
import { Button, Card, changeText, ErrorBox, ListCard, ListRow, Loading, Row, Screen, Section, T, type Tone } from '@/components/ui';
import { DISPLAY, Radius, SkyColors, Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api, DEMO, GET_APP_URL } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { count, money, num, shortDate } from '@/lib/format';
import { notificationsOn, notificationsSupported, scheduleNotifications, turnOnNotifications } from '@/lib/notify';
import { setPrefs, usePrefs } from '@/lib/prefs';
import { tokenStore } from '@/lib/token-store';
import type { Alert, AlertReport, Dashboard, GoalProgress, LeakReport, OpenOrder } from '@/lib/types';

const NOTIFY_ASKED = 'stockpilot.notify-asked';

/** Home: how the store is doing, the few things that need the seller, and the way to everything else. */
export default function DashboardScreen() {
  const { user, local } = useAuth();
  const c = useTheme(), prefs = usePrefs();
  const { data, error, loading, refreshing, refresh } = useApi(api.dashboard);
  // The on-phone brain: alerts, profit leaks and orders on the way (server accounts don't have them).
  const alerts = useApi(async () => (local ? api.alerts() : null));
  const leaks = useApi(async () => (local ? api.leaks() : null));
  const onTheWay = useApi(async () => (local ? api.purchaseOrders() : []));
  const goal = useApi(async () => (local ? api.goal() : null));
  const [offerNotify, setOfferNotify] = useState(false);
  useEffect(() => {
    if (!alerts.data) return;
    void scheduleNotifications(alerts.data);
    if (!notificationsSupported) return;
    void (async () => {
      if ((await tokenStore.get(NOTIFY_ASKED)) || (await notificationsOn())) return;
      setOfferNotify(true);
    })();
  }, [alerts.data]);
  const answerNotify = async (yes: boolean) => {
    setOfferNotify(false);
    await tokenStore.set(NOTIFY_ASKED, '1');
    if (yes && (await turnOnNotifications()) && alerts.data) await scheduleNotifications(alerts.data);
  };
  const refreshAll = () => Promise.all([refresh(), alerts.refresh(), leaks.refresh(), onTheWay.refresh(), goal.refresh()]);
  const [seeding, setSeeding] = useState(false);
  const cur = data?.currency ?? user?.currency ?? 'USD';

  const sellers = (data?.top_sellers ?? []).filter((p) => (p.units_30d ?? 0) > 0);
  // Any sale in the last two months (the 30 days before give the comparison).
  const started = !!data && (data.kpis['30d'].revenue > 0 || data.kpis['30d'].change.revenue !== null);

  const seed = async () => {
    setSeeding(true);
    try {
      await api.seedDemo();
      await refreshAll();
      if (local) router.push('/reveal');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refreshAll}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T kind="muted">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</T>
          <T kind="title" numberOfLines={2}>
            {data?.store_name || user?.store_name || 'Your store'}
          </T>
        </View>
        {prefs.hide ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Show amounts" onPress={() => setPrefs({ hide: false })} hitSlop={8} style={{ padding: 6 }}>
            <Icon name="eyeOff" color={c.tint} />
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} hitSlop={8} style={{ padding: 6 }}>
          <Icon name="gear" color={c.textSecondary} />
        </Pressable>
      </Row>

      {DEMO ? (
        <Card style={{ gap: Spacing.sm, borderColor: c.tint, borderWidth: 1.5 }}>
          <T style={{ fontWeight: '700' }}>This is a sample store. Tap anything!</T>
          <T kind="secondary">To try your own sales file: the gear at the top, then Import. It stays in your browser.</T>
          <Button title="Show me what StockPilot found" onPress={() => router.push('/reveal')} />
          {GET_APP_URL ? <Button title="Get the app" kind="secondary" onPress={() => Linking.openURL(GET_APP_URL)} /> : null}
        </Card>
      ) : null}
      {data?.demo && !DEMO ? (
        <Card style={{ gap: Spacing.sm, borderColor: c.tint, borderWidth: 1.5 }}>
          <T style={{ fontWeight: '700' }}>This is a demo store. Look around!</T>
          <T kind="secondary">Bring in your own sales when you’re ready, and the made-up numbers go away.</T>
          <Button title="Use my own numbers" onPress={() => router.push('/import')} />
        </Card>
      ) : null}
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}

      {data && data.inventory.skus === 0 ? (
        <Sky
          mood="up"
          ground={
            <View style={{ padding: Spacing.lg, gap: Spacing.sm }}>
              <SkyButton title="Import my sales (2 minutes)" onPress={() => router.push('/import')} />
              <SkyButton title="Just look around with a demo store" quiet onPress={seed} loading={seeding} />
              <Text accessibilityRole="link" style={{ color: SkyColors.soft, fontWeight: '600', textAlign: 'center', padding: Spacing.sm }} onPress={() => router.push('/product/edit')}>
                Add a product by hand
              </Text>
            </View>
          }>
          <View style={[skyPad, { gap: Spacing.sm, paddingTop: Spacing.xl }]}>
            <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 27, lineHeight: 36 }}>Know what to order, and what you really earn</Text>
            <SkyText style={{ fontWeight: '400', fontSize: 15, lineHeight: 22 }}>Bring in your sales from eBay, Amazon, Shopify, Etsy, TikTok Shop or Excel. We show you where to click.</SkyText>
          </View>
          <FlightPath values={[2, 2.4, 2.1, 3, 2.8, 3.9, 5]} height={110} label="A plane climbing over the horizon" />
        </Sky>
      ) : null}

      {data && data.inventory.skus > 0 ? (
        <>
          {started ? (
            <Results data={data} cur={cur} />
          ) : (
            <Card style={{ gap: Spacing.sm }}>
              <T kind="heading">Now add your sales</T>
              <T kind="secondary">Then you see your profit, what to order and when.</T>
              <Button title="Import my sales" onPress={() => router.push('/import')} />
            </Card>
          )}
          {started && goal.data ? <Goal g={goal.data} cur={cur} /> : null}
          <AskBar />
          {started || data.todo.length || alerts.data?.items.length ? (
          <Attention data={data} report={alerts.data} leaks={leaks.data} orders={onTheWay.data ?? []} cur={cur} ready={!local || !!alerts.data} />
          ) : null}
          {offerNotify ? (
            <Card style={{ gap: Spacing.sm }}>
              <T style={{ fontWeight: '700' }}>Want a nudge when something needs you?</T>
              <T kind="secondary">One short digest on Mondays, and a reminder on the day an order is due. You can change what and when in Settings.</T>
              <Row>
                <Button title="Turn on" onPress={() => answerNotify(true)} />
                <Button title="Not now" kind="secondary" onPress={() => answerNotify(false)} />
              </Row>
            </Card>
          ) : null}

          {started && prefs.homeChart ? (
          <Card style={{ gap: Spacing.xs }}>
            <T kind="heading">Sales, last 30 days</T>
            <BarChart
              data={data.daily.map((d) => ({ label: shortDate(d.date), value: d.revenue }))}
              readout={(d) => `${d.label}: ${money(d.value, cur)}`}
              hint="Touch a bar to see the day"
            />
          </Card>
          ) : null}

          {sellers.length && prefs.homeSellers ? (
          <Section title="Best sellers this month">
            <ListCard>
              {sellers.map((p, i) => (
                <ListRow
                  key={p.id}
                  first={i === 0}
                  title={p.name}
                  right={money(p.revenue_30d ?? 0, cur)}
                  rightNote={`${num(p.units_30d ?? 0)} sold`}
                  onPress={() => router.push(`/product/${p.id}`)}
                />
              ))}
            </ListCard>
          </Section>
          ) : null}

          <ListCard>
            <ListRow first icon="list" title="This week’s plan" body="What to order, push and clear" onPress={() => router.push('/ai/weekly-plan')} />
            {local ? <ListRow icon="coin" title="Money report" body="What’s left each month after everything" onPress={() => router.push('/money')} /> : null}
            <ListRow
              icon="box"
              title={`${money(data.inventory.stock_value_cost, cur)} in stock`}
              body={`${count(data.inventory.skus, 'product')}, ${count(data.inventory.units_on_hand, 'item')} on the shelf`}
              onPress={() => router.navigate('/inventory')}
            />
          </ListCard>
        </>
      ) : null}
    </Screen>
  );
}

/** The headline: profit first, the sales flying across the sky, then sales, orders and items under the horizon. */
function Results({ data, cur }: { data: Dashboard; cur: string }) {
  const [period, setPeriod] = useState<'7d' | '30d'>(usePrefs().homePeriod);
  const k = data.kpis[period];
  const cells: [string, string, number | null][] = [
    ['Sales', money(k.revenue, cur), k.change.revenue],
    ['Orders', num(k.orders), k.change.orders],
    ['Items sold', num(k.units), k.change.units],
  ];
  // Whole days only (today isn't over), and a month smoothed over 3 days so the path reads as a trend.
  const days = data.daily.slice(0, -1).map((d) => d.revenue);
  const path = period === '7d' ? days.slice(-7) : days.map((_, i) => { const near = days.slice(Math.max(0, i - 1), i + 2); return near.reduce((a, v) => a + v, 0) / near.length; });
  return (
    <Sky
      mood={moodOf(k.change.profit)}
      ground={
        <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
          <Row style={{ alignItems: 'flex-start' }}>
            {cells.map(([label, value, ch]) => (
              <View key={label} style={{ flex: 1, gap: 1 }}>
                <Text style={{ color: SkyColors.soft, fontSize: 13 }}>{label}</Text>
                <Text style={{ color: '#ffffff', fontSize: 17, fontFamily: DISPLAY }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                {ch !== null ? <Text style={{ color: SkyColors.soft, fontSize: 12 }}>{changeText(ch)}</Text> : null}
              </View>
            ))}
          </Row>
          {data.inventory.cost_missing ? (
            <Text style={{ color: SkyColors.soft, fontSize: 13 }}>Looks higher than it is: {count(data.inventory.cost_missing, 'product')} {data.inventory.cost_missing === 1 ? 'has' : 'have'} no cost price yet.</Text>
          ) : null}
        </View>
      }>
      <View style={skyPad}>
        <Row style={{ justifyContent: 'space-between' }}>
          <SkyText>Profit after fees</SkyText>
          <Row gap={2} style={{ backgroundColor: SkyColors.line, borderRadius: Radius.pill, padding: 2 }}>
            {(['7d', '30d'] as const).map((p) => (
              <Pressable
                key={p}
                accessibilityRole="button"
                accessibilityState={{ selected: p === period }}
                accessibilityLabel={p === '7d' ? 'Last 7 days' : 'Last 30 days'}
                onPress={() => setPeriod(p)}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill, backgroundColor: p === period ? '#ffffff' : 'transparent' }}>
                <Text style={{ color: p === period ? SkyColors.ink : '#ffffff', fontSize: 13, fontWeight: '700' }}>{p === '7d' ? '7 days' : '30 days'}</Text>
              </Pressable>
            ))}
          </Row>
        </Row>
        <CountUp value={k.profit} format={(v) => money(v, cur)} numberOfLines={1} />
        <SkyText style={{ fontWeight: '400' }}>
          {k.change.profit === null ? 'No earlier sales to compare with' : `${changeText(k.change.profit)} on the ${period === '7d' ? 'week' : '30 days'} before`}
        </SkyText>
      </View>
      <FlightPath values={path} label={`Your sales, day by day, over the last ${period === '7d' ? '7' : '30'} days`} />
    </Sky>
  );
}

/** This month against the goal from Settings: a bar, and one line on what it takes. */
function Goal({ g, cur }: { g: GoalProgress; cur: string }) {
  const c = useTheme();
  const done = g.net >= g.goal, share = Math.max(0, Math.min(1, g.net / g.goal));
  const line = done
    ? 'You made it. Everything from here is extra.'
    : g.pace !== null && g.pace >= g.goal
      ? `On track: at this pace the month ends near ${money(g.pace, cur)}`
      : `${money(g.per_day, cur)} a day gets you there, with ${count(g.days_left, 'day')} left`;
  return (
    <Card style={{ gap: Spacing.sm }} onPress={() => router.push('/money')}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T style={{ fontWeight: '700' }}>{done ? 'Goal reached ✓' : 'This month’s goal'}</T>
        <T kind="secondary">
          {money(g.net, cur)} of {money(g.goal, cur)}
        </T>
      </Row>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }} style={{ height: 10, borderRadius: Radius.pill, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ width: `${share * 100}%`, height: 10, borderRadius: Radius.pill, backgroundColor: done || (g.pace ?? 0) >= g.goal ? c.good : SkyColors.beacon }} />
      </View>
      <T kind="muted">{line}</T>
    </Card>
  );
}

function AskBar() {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/ai/assistant')}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: Radius.pill, paddingHorizontal: Spacing.lg, minHeight: 48 },
        pressed && { opacity: 0.7 },
      ]}>
      <Icon name="spark" color={c.tint} size={20} />
      <T style={{ color: c.textSecondary, flex: 1 }} numberOfLines={1}>
        Ask anything: “What should I reorder?”
      </T>
    </Pressable>
  );
}

const ICON: Record<Alert['severity'], { icon: IconName; tone: Tone }> = {
  urgent: { icon: 'alert', tone: 'critical' },
  warning: { icon: 'alert', tone: 'warning' },
  good: { icon: 'trend', tone: 'good' },
  info: { icon: 'bell', tone: 'neutral' },
};

/** One short list: set-up gaps, the top alerts, money slipping away, deliveries on the way. */
function Attention({ data, report, leaks, orders, cur, ready }: { data: Dashboard; report: AlertReport | null; leaks: LeakReport | null; orders: OpenOrder[]; cur: string; ready: boolean }) {
  const c = useTheme();
  if (!ready) return <Loading />;
  const top = (report?.items ?? []).filter((a) => a.severity !== 'info').slice(0, 3);
  const more = (report?.items.length ?? 0) - top.length;
  const rows: Omit<React.ComponentProps<typeof ListRow>, 'first'>[] = [
    ...data.todo.map((t) => ({
      icon: 'pencil' as IconName,
      title: t.key === 'stock' ? `Add stock for ${count(t.count, 'product')}` : `Add what you pay for ${count(t.count, 'product')}`,
      body: t.key === 'stock' ? 'So we can tell you when to reorder' : 'So your profit is right',
      onPress: () => router.push({ pathname: '/stock-counts', params: { tab: t.key } }),
    })),
    ...top.map((a) => ({ ...ICON[a.severity], title: a.title, body: a.short ?? a.body, onPress: a.action ? () => router.push(a.action!.href as never) : undefined })),
  ];
  if (leaks && leaks.monthly_total >= 1) {
    rows.push({ icon: 'drop', tone: 'critical', title: `${money(leaks.monthly_total, cur)} a month is slipping away`, body: `${count(leaks.count, 'profit leak')} found, each with the fix`, onPress: () => router.push('/leaks') });
  }
  if (orders.length) {
    const next = orders[0];
    rows.push({ icon: 'truck', tone: 'good', title: `${count(orders.length, 'order')} on the way`, body: next.days_left < 0 ? `${next.supplier} is late` : `Next: ${next.supplier}, due ${shortDate(next.due_at)}`, onPress: () => router.push('/orders') });
  }
  return (
    <View style={{ gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T kind="heading">Needs your attention</T>
        {more > 0 ? (
          <T style={{ color: c.tint, fontWeight: '700' }} onPress={() => router.push('/alerts')}>
            {more} more
          </T>
        ) : null}
      </Row>
      <ListCard>
        {rows.length ? rows.map((r, i) => <ListRow key={r.title} first={i === 0} {...r} />) : <ListRow first icon="check" tone="good" title="All clear today" body="Stock is covered and sales are steady" />}
      </ListCard>
    </View>
  );
}
