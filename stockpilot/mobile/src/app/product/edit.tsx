import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chips, ErrorBox, Input, Loading, More, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { parseNum } from '@/lib/format';
import type { Fulfilment } from '@/lib/types';

const EMPTY = {
  sku: '',
  name: '',
  category: '',
  cost_price: '',
  sell_price: '',
  stock_qty: '',
  incoming_qty: '',
  lead_time_days: '7',
  supplier: '',
  fulfilment: 'own_stock' as Fulfilment,
};

export default function EditProduct() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = id !== undefined;
  const { local, user } = useAuth();
  const [form, setForm] = useState({ ...EMPTY, lead_time_days: String(user?.settings?.leadDays ?? 7) });
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!editing) return;
    api
      .product(Number(id))
      .then((p) =>
        setForm({
          sku: p.sku,
          name: p.name,
          category: p.category,
          cost_price: p.cost_price ? String(p.cost_price) : '',
          sell_price: String(p.sell_price),
          stock_qty: p.stock_known ? String(p.stock_qty) : '',
          incoming_qty: String(p.incoming_qty),
          lead_time_days: String(p.lead_time_days),
          supplier: p.supplier,
          fulfilment: p.fulfilment,
        }),
      )
      .catch((e) => setError(e))
      .finally(() => setLoading(false));
  }, [editing, id]);

  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    // A price nobody can read must not be saved as 0.
    const unreadable = ([['What you pay', form.cost_price], ['Selling price', form.sell_price], ['Stock', form.stock_qty], ['Delivery time', form.lead_time_days]] as const).find(([, v]) => v.trim() !== '' && parseNum(v) === null);
    if (unreadable) {
      setError(new Error(`${unreadable[0]}: “${unreadable[1]}” isn’t a number.`));
      return;
    }
    setSaving(true);
    setError(null);
    const body = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      cost_price: Math.max(0, parseNum(form.cost_price) ?? 0),
      sell_price: Math.max(0, parseNum(form.sell_price) ?? 0),
      stock_qty: Math.max(0, Math.round(parseNum(form.stock_qty) ?? 0)),
      incoming_qty: Math.max(0, Math.round(parseNum(form.incoming_qty) ?? 0)),
      lead_time_days: Math.max(0, Math.round(parseNum(form.lead_time_days) ?? 7)),
      supplier: form.supplier.trim(),
      fulfilment: form.fulfilment,
      image_url: '',
    };
    try {
      if (editing) {
        const { sku: _sku, image_url: _image, ...rest } = body;
        // A product whose stock was never counted stays that way unless a number was typed.
        const { stock_qty, ...others } = rest;
        await api.updateProduct(Number(id), form.stock_qty.trim() === '' ? others : { ...others, stock_qty });
        router.back();
      } else {
        const p = await api.createProduct({ ...body, stock_known: form.stock_qty.trim() !== '' });
        router.replace(`/product/${p.id}`);
      }
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: editing ? 'Edit product' : 'New product' }} />
      <Card style={{ gap: Spacing.md }}>
        <Input label="Name" value={form.name} onChangeText={set('name')} placeholder="No-Pull Dog Harness" />
        <View style={{ gap: Spacing.xs }}>
          <T kind="label">How do you fulfil it?</T>
          <Chips
            value={form.fulfilment}
            onChange={(v) => setForm((f) => ({ ...f, fulfilment: v }))}
            options={[
              { value: 'own_stock', label: 'I hold stock' },
              { value: 'dropship', label: 'Dropship (supplier ships)' },
            ]}
          />
        </View>
        <Row>
          <View style={{ flex: 1 }}>
            <Input label="You pay, with shipping" value={form.cost_price} onChangeText={set('cost_price')} keyboardType="decimal-pad" placeholder="6.50" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Selling price" value={form.sell_price} onChangeText={set('sell_price')} keyboardType="decimal-pad" placeholder="24.99" />
          </View>
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Input
              label={form.fulfilment === 'dropship' ? 'Supplier stock' : 'In stock'}
              value={form.stock_qty}
              onChangeText={set('stock_qty')}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Delivery takes (days)" value={form.lead_time_days} onChangeText={set('lead_time_days')} keyboardType="number-pad" />
          </View>
        </Row>
        <Input label="Supplier" value={form.supplier} onChangeText={set('supplier')} placeholder="Who you order it from" />
        <More label="SKU, category and more">
          <View style={{ gap: Spacing.md }}>
            <Input label={editing ? 'SKU (can’t be changed)' : 'SKU (leave empty and we make one)'} value={form.sku} onChangeText={set('sku')} editable={!editing} autoCapitalize="characters" placeholder="PET-002" />
            <Input label="Category" value={form.category} onChangeText={set('category')} />
            <Input label="Already on the way" value={form.incoming_qty} onChangeText={set('incoming_qty')} keyboardType="number-pad" />
          </View>
        </More>
        {error ? <ErrorBox error={error} /> : null}
        <Button title={editing ? 'Save changes' : 'Add product'} onPress={save} loading={saving} disabled={!form.name.trim() || (!local && !form.sku.trim())} />
      </Card>
    </Screen>
  );
}
