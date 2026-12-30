import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icons';
import { Button, Card, Input, ListCard, ListRow, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { SUPPORT_EMAIL } from '@/lib/links';

type Item = { q: string; a: string; go?: [string, string] };
const TOPICS: { title: string; items: Item[] }[] = [
  {
    title: 'Getting started',
    items: [
      { q: 'How do I get my sales in?', a: 'Pick where you sell and we show you where to tap to download your orders file. Choose the file, check it looks right, and you’re done. Files you add again never count twice.', go: ['Import my sales', '/import'] },
      { q: 'What should I add first?', a: 'Your sales, then what you pay for each product, then your stock counts. Costs make the profit right; counts make the reorder dates right.', go: ['Stock and costs', '/stock-counts'] },
      { q: 'Can it update by itself?', a: 'Yes, with a Google Sheet, Shopify or WooCommerce. Connect it once, and StockPilot looks for new sales when you open the app.', go: ['Connect', '/connect'] },
      { q: 'Can I connect eBay, Amazon, Etsy or TikTok Shop?', a: 'Not yet: they only let approved companies in, through a server. Until then, download their file and open it with StockPilot. It takes about 2 minutes.', go: ['Show me where', '/import'] },
      { q: 'How often should I import a file?', a: 'Once a week is enough for most stores. Your stock counts go down by themselves with each file.' },
      { q: 'It can’t read my file', a: 'Check that the first row has headings like Date, Product, Quantity and Price. In Excel, choose Save as → CSV and try that one. You can also tell us which column is which before you import.', go: ['Try again', '/import'] },
    ],
  },
  {
    title: 'Stock and orders',
    items: [
      { q: 'How does it know when to reorder?', a: 'It forecasts each product’s sales, and works back from the day it runs out by your supplier’s delivery time. You can order earlier or bigger in Settings.', go: ['Stock and reordering', '/settings/stock'] },
      { q: 'How do I order from a supplier?', a: 'Open Supplier orders, change any amount, and tap “Send order”. Then tap “I’ve ordered this”, and “It arrived” when it comes: your stock updates itself.', go: ['Supplier orders', '/orders'] },
      { q: 'I dropship. Does this work for me?', a: 'Yes. Set the product to “Dropship” under Edit product, and the stock figure becomes your supplier’s. We warn you when they’re likely to run out.' },
      { q: 'A stock count is wrong. How do I fix it?', a: 'Open the product and use Quick update, or change many at once under Stock and costs.', go: ['Stock and costs', '/stock-counts'] },
    ],
  },
  {
    title: 'Money',
    items: [
      { q: 'How is my profit worked out?', a: 'Sales, minus the platform’s fees, minus what you pay for the product. The Money report also takes off ads, shipping and other costs.', go: ['Money report', '/money'] },
      { q: 'The fees don’t match mine', a: 'We start with typical rates. Change the percentage and fixed fee for each platform, and every profit figure updates.', go: ['Selling fees', '/fees'] },
      { q: 'What is a profit leak?', a: 'Money you lose without noticing: selling below cost after fees, an old discount still running, or cash stuck in stock that isn’t selling.', go: ['Profit leaks', '/leaks'] },
    ],
  },
  {
    title: 'Your data',
    items: [
      { q: 'Who can see my numbers?', a: 'Only you. They’re stored on your phone and never sent to us. A connected shop talks straight to your phone. You can also lock the app and hide amounts.', go: ['Privacy and lock', '/settings/privacy'] },
      { q: 'I’m getting a new phone', a: 'Save a backup on the old phone and send yourself the file. On the new one, install StockPilot and tap Restore.', go: ['Backup and restore', '/settings/backup'] },
      { q: 'I imported the wrong file', a: 'Undo the last import. Its sales and new products go away, and your stock goes back.', go: ['Undo an import', '/settings/data'] },
    ],
  },
];

export default function Help() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const topics = TOPICS.map((t) => ({ ...t, items: q ? t.items.filter((x) => `${x.q} ${x.a}`.toLowerCase().includes(q)) : t.items })).filter((t) => t.items.length);
  return (
    <Screen edges={[]}>
      <Input value={query} onChangeText={setQuery} placeholder="Search help" accessibilityLabel="Search help" autoCorrect={false} />
      {topics.map((t) => (
        <Section key={t.title} title={t.title}>
          <Card style={{ paddingVertical: 0, paddingHorizontal: 0, overflow: 'hidden' }}>
            {t.items.map((x, i) => (
              <Question key={x.q} x={x} first={i === 0} />
            ))}
          </Card>
        </Section>
      ))}
      {topics.length ? null : <T>Nothing about “{query.trim()}” here.</T>}
      <Section title="Still stuck?">
        <ListCard>
          <ListRow first icon="spark" title="Ask StockPilot" body="Type any question about the app or your store" onPress={() => router.push('/ai/assistant')} />
          {SUPPORT_EMAIL ? <ListRow icon="help" title="Email us" body={SUPPORT_EMAIL} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=StockPilot%20question`)} /> : null}
        </ListCard>
      </Section>
    </Screen>
  );
}

function Question({ x, first }: { x: Item; first: boolean }) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopColor: c.border, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={({ pressed }) => [{ padding: Spacing.lg, minHeight: 54, justifyContent: 'center' }, pressed && { backgroundColor: c.surfaceAlt }]}>
        <Row>
          <T style={{ flex: 1, fontWeight: '600' }}>{x.q}</T>
          <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
            <Icon name="right" color={c.textMuted} size={16} />
          </View>
        </Row>
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.md }}>
          <T kind="secondary">{x.a}</T>
          {x.go ? <Button title={x.go[0]} kind="secondary" style={{ alignSelf: 'flex-start', minHeight: 44 }} onPress={() => router.push(x.go![1] as never)} /> : null}
        </View>
      ) : null}
    </View>
  );
}
