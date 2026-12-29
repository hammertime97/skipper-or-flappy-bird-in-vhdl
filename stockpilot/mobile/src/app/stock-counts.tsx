import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chips, ErrorBox, Input, Loading, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { parseNum, price } from '@/lib/format';

const PAGE = 40; // big stores: show products a page at a time

/** Type stock (or cost per item) for many products at once, e.g. right after importing a sales file. */
export default function StockCounts() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { user } = useAuth();
  const cur = user?.currency ?? 'USD';
  const [tab, setTab] = useState<'stock' | 'cost'>(params.tab === 'cost' ? 'cost' : 'stock');
  const { data, error, loading, refresh } = useApi(() => api.products());
  const [values, setValues] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<Error | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);

  const ql = q.trim().toLowerCase();
  const rows = (data ?? []).filter(
    (p) =>
      (showAll ? true : tab === 'stock' ? !p.stock_known : p.cost_price <= 0) &&
      (!ql || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(ql)),
  );

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const items = Object.entries(values)
        .map(([id, v]) => ({ id: Number(id), value: parseNum(v) }))
        .filter((i): i is { id: number; value: number } => i.value !== null);
      if (tab === 'stock') await api.setStockCounts(items.map((i) => ({ id: i.id, stock_qty: Math.max(0, Math.round(i.value)) })));
      else await api.setCosts(items.map((i) => ({ id: i.id, cost_price: Math.max(0, i.value) })));
      setValues({});
      await refresh();
    } catch (e) {
      setSaveError(e as Error);
    } finally {
      setSaving(false);
    }
  };

  const filled = Object.values(values).filter((v) => parseNum(v) !== null).length;

  return (
    <Screen edges={[]}>
      <Chips
        value={tab}
        onChange={(t) => {
          setTab(t);
          setValues({});
        }}
        options={[
          { value: 'stock', label: 'Stock counts' },
          { value: 'cost', label: 'Cost per item' },
        ]}
      />
      <T kind="secondary">
        {tab === 'stock'
          ? 'How many do you have right now? After this, imported sales come off by themselves. Dropship: use your supplier’s stock.'
          : 'What you pay per item, with shipping. This makes your profit right.'}
      </T>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {data && (data.length > PAGE || q) ? (
        <Input value={q} onChangeText={(v) => { setQ(v); setShown(PAGE); }} placeholder="Search name, SKU or category" autoCorrect={false} />
      ) : null}
      {filled ? <Button title={`Save ${filled}`} onPress={save} loading={saving} /> : null}
      {data && rows.length === 0 && q ? <T kind="secondary">No product matches “{q}”.</T> : null}
      {data && rows.length === 0 && !q ? (
        <Card style={{ gap: Spacing.sm }}>
          <T style={{ fontWeight: '700' }}>All done here ✓</T>
          <Button title="Show all products" kind="secondary" onPress={() => setShowAll(true)} />
          <Button title="Back to Home" onPress={() => router.navigate('/')} />
        </Card>
      ) : null}
      {rows.slice(0, shown).map((p) => (
        <Card key={p.id} style={{ paddingVertical: Spacing.md }}>
          <Row>
            <View style={{ flex: 1 }}>
              <T numberOfLines={2} style={{ fontWeight: '600' }}>
                {p.name}
              </T>
              <T kind="muted">
                {p.sku} · sells for {price(p.sell_price, cur)}
                {tab === 'stock' && p.stock_known ? ` · now ${p.stock_qty}` : ''}
                {tab === 'cost' && p.cost_price > 0 ? ` · now ${price(p.cost_price, cur)}` : ''}
              </T>
            </View>
            <View style={{ width: 96 }}>
              <Input
                value={values[p.id] ?? ''}
                onChangeText={(v) => setValues({ ...values, [p.id]: v })}
                keyboardType={tab === 'stock' ? 'number-pad' : 'decimal-pad'}
                placeholder={tab === 'stock' ? 'Qty' : '0.00'}
                accessibilityLabel={`${tab === 'stock' ? 'Stock' : 'Cost'} for ${p.name}`}
              />
            </View>
          </Row>
        </Card>
      ))}
      {rows.length > shown ? (
        <Button title="Show more" kind="secondary" onPress={() => setShown(shown + PAGE)} />
      ) : null}
      {saveError ? <ErrorBox error={saveError} /> : null}
      {rows.length ? <Button title={filled ? `Save ${filled}` : 'Save'} onPress={save} loading={saving} disabled={!filled} /> : null}
    </Screen>
  );
}
