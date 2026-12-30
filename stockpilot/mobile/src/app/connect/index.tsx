import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { SwitchRow } from '@/components/setting-rows';
import { Badge, Button, Card, ErrorBox, ListCard, ListRow, Loading, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { type Connection, connections, disconnect, KIND_NAME, setAuto, updateNow } from '@/lib/connect';
import { confirm } from '@/lib/dialog';
import { ago, count } from '@/lib/format';

/** Everything that brings in sales by itself, and the ways to add one. */
export default function Connections() {
  const [list, setList] = useState<Connection[] | null>(null);
  const load = useCallback(async () => setList(await connections()), []);
  useFocusEffect(useCallback(() => void load(), [load]));
  if (!list) return <Loading />;
  return (
    <Screen edges={[]}>
      {list.map((c) => <One key={c.id} c={c} reload={load} />)}
      <Section title={list.length ? 'Add another' : 'Connect once, and new sales come in by themselves'}>
        <ListCard>
          <ListRow first icon="list" title="Google Sheet or file link" body="Your own sheet, read again by itself" onPress={() => router.push('/connect/link')} />
          <ListRow icon="store" title="Shopify" body="Orders, products, costs and stock" onPress={() => router.push('/connect/shopify')} />
          <ListRow icon="store" title="WooCommerce" body="Orders, products and stock" onPress={() => router.push('/connect/woocommerce')} />
        </ListCard>
      </Section>
      <Card style={{ gap: Spacing.sm }}>
        <T style={{ fontWeight: '700' }}>eBay, Amazon, Etsy or TikTok Shop?</T>
        <T kind="secondary">They don’t let phone apps connect directly. Bring in their orders file instead: 2 minutes, and nothing counts twice.</T>
        <Button title="Show me where to get it" kind="secondary" onPress={() => router.push('/import')} />
      </Card>
    </Screen>
  );
}

function One({ c, reload }: { c: Connection; reload: () => Promise<void> }) {
  const { refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState(0);
  const [note, setNote] = useState('');
  const update = async () => {
    setBusy(true);
    setNote('');
    setRead(0);
    try {
      const r = await updateNow(c, setRead);
      setNote(r.sales ? `${count(r.sales, 'new sale')} came in.` : 'Everything is up to date.');
      await refreshUser();
    } catch {
      // The reason shows in the card.
    } finally {
      setBusy(false);
      await reload();
    }
  };
  return (
    <Card style={{ gap: Spacing.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T kind="heading" numberOfLines={1}>{c.name}</T>
          <T kind="muted">{KIND_NAME[c.kind]}{c.at ? `, updated ${ago(new Date(c.at).toISOString())}` : ''}</T>
        </View>
        <Badge text={c.error ? 'Needs a look' : 'Connected'} tone={c.error ? 'warning' : 'good'} />
      </Row>
      {c.error ? <ErrorBox error={c.error} /> : null}
      {note ? <T kind="secondary">{note}</T> : null}
      <View style={{ marginHorizontal: -Spacing.lg }}>
        <SwitchRow first title="Update when I open the app" value={c.auto} onChange={async (v) => { await setAuto(c.id, v); await reload(); }} />
      </View>
      <Button title={busy && read ? `Reading… ${count(read, 'order')}` : 'Update now'} loading={busy && !read} disabled={busy} onPress={update} />
      <Button
        title="Disconnect"
        kind="secondary"
        disabled={busy}
        onPress={() => confirm({ title: `Disconnect ${c.name}?`, body: 'The sales it brought in stay. New ones no longer come in by themselves.', action: 'Disconnect', onYes: () => void disconnect(c.id).then(reload) })}
      />
    </Card>
  );
}
