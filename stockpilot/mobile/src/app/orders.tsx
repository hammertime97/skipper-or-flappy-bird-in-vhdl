import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EmptyStore } from '@/components/empty-store';
import { ExportButton } from '@/components/export-button';
import { Badge, Button, Card, Empty, ErrorBox, Input, ListCard, ListRow, Loading, More, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/dialog';
import { count, money, num, orderWhen, parseNum, shortDate } from '@/lib/format';
import { messageTo, shareText } from '@/lib/share';
import type { ForecastItem, OpenOrder } from '@/lib/types';

const NEEDS_ORDER = ['out_of_stock', 'reorder_now', 'low'];
const NO_SUPPLIER = 'No supplier set';
const FEW = 3;
const SUPPLIERS = 4;

interface Group {
  supplier: string;
  items: ForecastItem[];
  orderBy: string | null;
  runsOut: string | null;
}

/** What to order, per supplier: send it, mark it as ordered, and when it arrives the stock updates itself. */
export default function SupplierOrders() {
  const { user, local } = useAuth();
  const cur = user?.currency ?? 'USD';
  const { data, error, loading, refreshing, refresh } = useApi(() => api.forecasts());
  const open = useApi(async () => (local ? api.purchaseOrders() : []));
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Error | null>(null);
  const [allGroups, setAllGroups] = useState(false);
  const [done, setDone] = useState<{ text: string } | null>(null);
  const { coverWeeks = 2, bufferDays = 0, orderNote = '', suppliers = {} } = user?.settings ?? {};
  const orderBasis = `Each order covers the supplier’s delivery time${bufferDays ? `, ${bufferDays} spare days` : ''}, ${count(coverWeeks, 'more week')} of expected sales, and a small buffer for busy weeks. Change any amount before you send it, or change the rule in Settings → Stock and reordering.`;
  const refreshAll = () => Promise.all([refresh(), open.refresh()]);

  const groups: Group[] = [];
  const dropship: ForecastItem[] = [];
  for (const it of data?.items ?? []) {
    const plan = it.stock_plan;
    if (it.locked || !plan || !NEEDS_ORDER.includes(plan.status)) continue;
    if (it.product.fulfilment === 'dropship') {
      if (plan.status !== 'low') dropship.push(it);
      continue;
    }
    if (plan.reorder_qty <= 0) continue;
    const name = it.product.supplier.trim() || NO_SUPPLIER;
    let g = groups.find((x) => x.supplier === name);
    if (!g) groups.push((g = { supplier: name, items: [], orderBy: null, runsOut: null }));
    g.items.push(it);
    if (plan.order_by && (!g.orderBy || plan.order_by < g.orderBy)) g.orderBy = plan.order_by;
    if (plan.stockout_date && (!g.runsOut || plan.stockout_date < g.runsOut)) g.runsOut = plan.stockout_date;
  }
  groups.sort((a, b) => (a.orderBy ?? '9').localeCompare(b.orderBy ?? '9'));

  const qtyOf = (it: ForecastItem) => {
    const typed = edits[it.product.id];
    return typed === undefined ? it.stock_plan!.reorder_qty : Math.max(0, Math.round(parseNum(typed) ?? 0));
  };
  const costOf = (g: Group) => g.items.reduce((s, it) => s + qtyOf(it) * it.product.cost_price, 0);
  const total = groups.reduce((s, g) => s + costOf(g), 0);

  const act = async (key: string, fn: () => Promise<unknown>, note: string) => {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
      await refreshAll();
      setDone({ text: note });
    } catch (e) {
      setActionError(e as Error);
    } finally {
      setBusy(null);
    }
  };
  const markOrdered = (g: Group) =>
    act(
      `order:${g.supplier}`,
      async () => {
        await api.placeOrder(g.supplier, g.items.map((it) => ({ id: it.product.id, qty: qtyOf(it) })));
        setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !g.items.some((it) => String(it.product.id) === id))));
      },
      `Order from ${g.supplier} saved. We won’t remind you about these while they’re on the way.`,
    );

  return (
    <Screen edges={[]} refreshing={refreshing} onRefresh={refreshAll} topWhen={actionError ?? done}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {actionError ? <ErrorBox error={actionError} /> : null}
      {done ? <Badge text={`✓ ${done.text}`} tone="good" /> : null}

      {open.data?.length ? (
        <Section title="On the way">
          {open.data.map((o) => (
            <OnTheWay
              key={o.id}
              o={o}
              cur={cur}
              busy={busy === `close:${o.id}`}
              onArrived={() => act(`close:${o.id}`, () => api.closeOrder(o.id, 'arrived'), 'Added to your stock.')}
              onCancel={() =>
                confirm({
                  title: 'Cancel this order?',
                  body: 'It comes off “on the way”, and we remind you to reorder again. Your stock stays the same.',
                  action: 'Cancel order',
                  onYes: () => void act(`close:${o.id}`, () => api.closeOrder(o.id, 'cancelled'), 'Order cancelled.'),
                })
              }
            />
          ))}
        </Section>
      ) : null}

      {data && !data.items.length ? <EmptyStore body="Import your sales, and your supplier orders write themselves." /> : null}
      {data && data.items.length > 0 && !groups.length ? (
        <Empty title="Nothing to order right now ✓" body={open.data?.length ? 'What’s on the way covers your expected sales.' : 'Your stock covers your expected sales. Orders show up here when something runs low.'} />
      ) : null}
      {groups.length ? (
        <>
          <Card style={{ gap: 4 }}>
            <T kind="label">Total at cost price</T>
            <T kind="title">{money(total, cur)}</T>
            <T kind="secondary">
              {count(groups.reduce((s, g) => s + g.items.length, 0), 'product')} from {count(groups.length, 'supplier')}
            </T>
            <More label="How are the amounts worked out?">
              {orderBasis}
            </More>
          </Card>
          {(allGroups ? groups : groups.slice(0, SUPPLIERS)).map((g) => (
            <SupplierCard
              key={g.supplier}
              g={g}
              cur={cur}
              contact={suppliers[g.supplier]?.contact ?? ''}
              info={suppliers[g.supplier]?.note ?? ''}
              orderNote={orderNote}
              store={user?.store_name ?? ''}
              cost={costOf(g)}
              qtyOf={qtyOf}
              edits={edits}
              onEdit={(id, v) => setEdits((e) => ({ ...e, [id]: v }))}
              busy={busy === `order:${g.supplier}`}
              onOrdered={local ? () => void markOrdered(g) : undefined}
            />
          ))}
          {!allGroups && groups.length > SUPPLIERS ? <Button title={`Show ${count(groups.length - SUPPLIERS, 'more supplier')}`} kind="secondary" onPress={() => setAllGroups(true)} /> : null}
        </>
      ) : null}

      {dropship.length ? (
        <Section title="Dropship: ask your supplier">
          <ListCard>
            {dropship.slice(0, 5).map((it, i) => (
              <ListRow
                key={it.product.id}
                first={i === 0}
                icon="truck"
                tone={it.stock_plan!.status === 'out_of_stock' ? 'critical' : 'warning'}
                title={it.product.name}
                body={`${it.stock_plan!.status === 'out_of_stock' ? 'Supplier has none left' : `Supplier could run out in ${it.stock_plan!.stockout_in_days} days`}${it.product.supplier ? ` · ${it.product.supplier}` : ''}`}
                onPress={() => router.push(`/product/${it.product.id}`)}
              />
            ))}
          </ListCard>
          {dropship.length > 5 ? <T kind="muted">And {dropship.length - 5} more, in the Stock tab.</T> : null}
        </Section>
      ) : null}

      {data?.locked_count ? (
        <T kind="muted">
          Covers your {num(user?.billing.product_limit ?? 0)} best sellers. {count(data.locked_count, 'more product isn’t', 'more products aren’t')} tracked yet{user?.billing.plan === 'pro' ? '' : '; Pro tracks 3 times as many'}.
        </T>
      ) : null}
      {groups.length ? (
        <ExportButton
          what="supplier-orders"
          title="Export all orders to spreadsheet"
          rows={() => [
            ['Supplier', 'SKU', 'Product', 'Order quantity', 'Unit cost', 'Total cost', 'Order by', 'Runs out', 'Why'],
            ...groups.flatMap((g) =>
              g.items.map((it) => [
                g.supplier, it.product.sku, it.product.name, qtyOf(it), it.product.cost_price || '',
                it.product.cost_price ? qtyOf(it) * it.product.cost_price : '', it.stock_plan!.order_by ?? '',
                it.stock_plan!.stockout_date ?? '', it.stock_plan!.reason,
              ]),
            ),
          ]}
        />
      ) : null}
    </Screen>
  );
}

function SupplierCard({
  g, cur, store, contact, info, orderNote, cost, qtyOf, edits, onEdit, busy, onOrdered,
}: {
  g: Group;
  cur: string;
  store: string;
  /** WhatsApp number or email from Settings → Suppliers. */
  contact: string;
  info: string;
  orderNote: string;
  cost: number;
  qtyOf: (it: ForecastItem) => number;
  edits: Record<number, string>;
  onEdit: (id: number, v: string) => void;
  busy: boolean;
  onOrdered?: () => void;
}) {
  const c = useTheme();
  const [all, setAll] = useState(false);
  const [sent, setSent] = useState<'shared' | 'copied' | null>(null);
  const items = all || g.items.length <= FEW + 1 ? g.items : g.items.slice(0, FEW);
  const lines = g.items.filter((it) => qtyOf(it) > 0);
  const when = g.orderBy ? orderWhen(g.orderBy) : null;

  const message = [
    g.supplier === NO_SUPPLIER ? 'Hi,' : `Hi ${g.supplier},`,
    '',
    "I'd like to place an order:",
    ...lines.map((it) => `• ${num(qtyOf(it))} × ${it.product.name}${it.product.sku ? ` (SKU ${it.product.sku})` : ''}`),
    '',
    ...(orderNote ? [orderNote, ''] : []),
    'Please confirm the price and the delivery date.',
    '',
    'Thanks,',
    store,
  ].join('\n').trim();
  const send = async () => {
    if (contact && (await messageTo(contact, message, `Order from ${store || 'our store'}`))) {
      setSent('shared');
      return;
    }
    const r = await shareText(message, `Order for ${g.supplier}`);
    if (r !== 'dismissed') setSent(r);
  };
  const copy = async () => {
    await Clipboard.setStringAsync(message);
    setSent('copied');
  };

  return (
    <Card style={{ gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T kind="heading">{g.supplier}</T>
          <T kind="muted">
            {count(g.items.length, 'product')}
            {cost > 0 ? ` · ${money(cost, cur)}` : ''}
          </T>
        </View>
        {when ? <Badge text={`Order ${when}`} tone={when === 'today' ? 'critical' : 'warning'} /> : null}
      </Row>
      <View>
        {items.map((it, i) => (
          <Row key={it.product.id} style={{ paddingVertical: 6, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.border }}>
            <View style={{ flex: 1 }}>
              <T numberOfLines={2} onPress={() => router.push(`/product/${it.product.id}`)}>
                {it.product.name}
              </T>
              <T kind="muted">
                {it.stock_plan!.status === 'out_of_stock' ? 'Sold out' : `${it.stock_plan!.stockout_in_days} days left`}
                {it.product.cost_price ? ` · ${money(qtyOf(it) * it.product.cost_price, cur)}` : ''}
              </T>
            </View>
            <View style={{ width: 76 }}>
              <Input
                value={edits[it.product.id] ?? String(it.stock_plan!.reorder_qty)}
                onChangeText={(v) => onEdit(it.product.id, v)}
                keyboardType="number-pad"
                selectTextOnFocus
                style={{ textAlign: 'center' }}
                accessibilityLabel={`Quantity of ${it.product.name}`}
              />
            </View>
          </Row>
        ))}
      </View>
      {items.length < g.items.length ? (
        <T style={{ color: c.tint, fontWeight: '700', paddingVertical: Spacing.xs }} onPress={() => setAll(true)}>
          Show all {g.items.length}
        </T>
      ) : null}
      {info ? <T kind="muted">Your note: {info}</T> : null}
      {g.supplier === NO_SUPPLIER ? <T kind="muted">Add a supplier on each product and orders are grouped by supplier.</T> : null}
      <Row>
        <Button title={contact ? (contact.includes('@') ? 'Email order' : 'Send on WhatsApp') : 'Send order'} onPress={send} disabled={!lines.length} style={{ flex: 1 }} kind={sent && onOrdered ? 'secondary' : 'primary'} />
        <Button title={sent === 'copied' ? 'Copied ✓' : 'Copy'} kind="secondary" onPress={copy} disabled={!lines.length} />
      </Row>
      {onOrdered ? (
        <>
          {sent ? <T kind="secondary">Sent it? Mark it as ordered, and we’ll track the delivery.</T> : null}
          <Button title="I’ve ordered this" kind={sent ? 'primary' : 'secondary'} onPress={onOrdered} loading={busy} disabled={!lines.length} />
        </>
      ) : null}
    </Card>
  );
}

function OnTheWay({ o, cur, busy, onArrived, onCancel }: { o: OpenOrder; cur: string; busy: boolean; onArrived: () => void; onCancel: () => void }) {
  const c = useTheme();
  const late = o.days_left < 0;
  return (
    <Card style={{ gap: Spacing.sm }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '700' }}>{o.supplier}</T>
          <T kind="muted">
            {count(o.items.reduce((s, it) => s + it.qty, 0), 'item')}
            {o.cost > 0 ? ` · ${money(o.cost, cur)}` : ''} · ordered {shortDate(o.placed_at)}
          </T>
        </View>
        <Badge text={late ? `${count(-o.days_left, 'day')} late` : o.days_left === 0 ? 'Due today' : `Due ${shortDate(o.due_at)}`} tone={late ? 'warning' : 'good'} />
      </Row>
      <T kind="secondary">
        {o.items.slice(0, FEW).map((it) => `${num(it.qty)} × ${it.name}`).join(', ')}
        {o.items.length > FEW ? ` and ${o.items.length - FEW} more` : ''}
      </T>
      <Row style={{ justifyContent: 'space-between' }}>
        <Button title="It arrived" onPress={onArrived} loading={busy} />
        <T style={{ color: c.textSecondary, fontWeight: '600', padding: Spacing.sm }} onPress={onCancel}>
          Cancel order
        </T>
      </Row>
    </Card>
  );
}
