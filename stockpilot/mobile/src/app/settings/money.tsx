import { useState } from 'react';
import { View } from 'react-native';

import { useSaved, useStoreSettings } from '@/components/setting-rows';
import { Button, Card, ErrorBox, Input, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { parseNum } from '@/lib/format';

const show = (v: number) => (v ? String(v) : '');

export default function GoalAndCosts() {
  const { s, save, error } = useStoreSettings();
  const [form, setForm] = useState({ goal: show(s.goal), tax: show(s.taxPct), ads: show(s.monthly.ads), shipping: show(s.monthly.shipping), other: show(s.monthly.other) });
  const [bad, setBad] = useState<Error | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, showSaved] = useSaved();
  const set = (k: keyof typeof form) => (v: string) => setForm({ ...form, [k]: v });

  const submit = async () => {
    const n = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() ? parseNum(v) : 0]));
    const wrong = Object.keys(n).find((k) => n[k] === null || n[k]! < 0);
    setBad(wrong ? new Error(`“${form[wrong as keyof typeof form]}” isn’t an amount we can use.`) : n.tax! > 100 ? new Error('Tax can’t be more than 100%.') : null);
    if (wrong || n.tax! > 100) return;
    setSaving(true);
    const monthly = { ads: n.ads!, shipping: n.shipping!, other: n.other! };
    const same = (['ads', 'shipping', 'other'] as const).every((k) => monthly[k] === s.monthly[k]);
    if (await save({ goal: n.goal!, taxPct: n.tax!, ...(same ? {} : { monthly }) })) showSaved();
    setSaving(false);
  };
  return (
    <Screen edges={[]} topWhen={bad ?? error}>
      {bad ?? error ? <ErrorBox error={(bad ?? error)!} /> : null}
      <Card style={{ gap: Spacing.sm }}>
        <T kind="heading">Monthly profit goal</T>
        <T kind="secondary">What you want to have left each month. Home shows how close you are.</T>
        <Input value={form.goal} onChangeText={set('goal')} keyboardType="decimal-pad" placeholder="e.g. 3000" accessibilityLabel="Monthly profit goal" />
      </Card>
      <Card style={{ gap: Spacing.sm }}>
        <T kind="heading">Put aside for tax</T>
        <T kind="secondary">A percentage of your profit. The Money report shows how much to keep back and what’s yours to spend.</T>
        <Input value={form.tax} onChangeText={set('tax')} keyboardType="decimal-pad" placeholder="e.g. 20 (percent)" accessibilityLabel="Tax percentage" />
      </Card>
      <Card style={{ gap: Spacing.sm }}>
        <T kind="heading">Regular monthly costs</T>
        <T kind="secondary">Taken off your profit every month, from this month on. A month where you type its own costs in the Money report uses those instead.</T>
        <Row>
          {([['Ads', 'ads', '250'], ['Shipping', 'shipping', '80'], ['Other', 'other', '20']] as const).map(([label, k, hint]) => (
            <View key={k} style={{ flex: 1 }}>
              <Input label={label} value={form[k]} onChangeText={set(k)} keyboardType="decimal-pad" placeholder={hint} />
            </View>
          ))}
        </Row>
      </Card>
      <Button title={saved ? 'Saved ✓' : 'Save'} onPress={submit} loading={saving} />
    </Screen>
  );
}
