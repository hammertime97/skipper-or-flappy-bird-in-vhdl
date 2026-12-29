import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback } from 'react';

import type { IconName } from '@/components/icons';
import { ListCard, ListRow, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';

interface Tool {
  title: string;
  body: string;
  href: Href;
  icon: IconName;
  /** Needs on-phone data; server accounts don't have it. */
  localOnly?: boolean;
}

const GROUPS: { title: string; tools: Tool[] }[] = [
  {
    title: 'Every day',
    tools: [
      { title: 'Ask StockPilot', body: 'Any question about your sales, answered', href: '/ai/assistant', icon: 'chat' },
      { title: 'Weekly Plan', body: 'What to order, push and clear', href: '/ai/weekly-plan', icon: 'list' },
      { title: 'Supplier orders', body: 'Written for you. Track them until they arrive', href: '/orders', icon: 'truck' },
      { title: 'Smart alerts', body: 'Sell-outs, deadlines, sudden drops', href: '/alerts', icon: 'bell', localOnly: true },
    ],
  },
  {
    title: 'Keep more money',
    tools: [
      { title: 'Profit leak finder', body: 'Where money slips away, and the fix', href: '/leaks', icon: 'drop', localOnly: true },
      { title: 'Money report', body: 'What’s left each month after everything', href: '/money', icon: 'coin', localOnly: true },
      { title: 'Profit calculator', body: 'What one sale earns, and what ads it can carry', href: '/calculator', icon: 'calc' },
    ],
  },
  {
    title: 'Find and launch products',
    tools: [
      { title: 'Trending products', body: 'What’s selling now in 9 niches', href: '/trends', icon: 'trend' },
      { title: 'Product Check', body: 'Is this idea worth selling?', href: '/ai/product-check', icon: 'search' },
      { title: 'Listing Writer', body: 'Title, bullets, description and hashtags', href: '/ai/listing', icon: 'pencil' },
    ],
  },
  {
    title: 'Your data',
    tools: [
      { title: 'Import sales or stock', body: 'eBay, Amazon, Shopify, Etsy, TikTok, Excel', href: '/import', icon: 'box' },
      { title: 'Stock and costs', body: 'Type in many products at once', href: '/stock-counts', icon: 'bolt' },
    ],
  },
];

export default function ToolsScreen() {
  const { user, refreshUser, local } = useAuth();
  const pro = user?.billing.plan === 'pro';
  useFocusEffect(
    useCallback(() => {
      refreshUser().catch(() => {});
    }, [refreshUser]),
  );
  return (
    <Screen>
      <T kind="title">Tools</T>
      {GROUPS.map((g) => (
        <Section key={g.title} title={g.title}>
          <ListCard>
            {g.tools
              .filter((t) => local || !t.localOnly)
              .map((t, i) => (
                <ListRow key={t.title} first={i === 0} icon={t.icon} title={t.title} body={t.body} onPress={() => router.push(t.href)} />
              ))}
          </ListCard>
        </Section>
      ))}
      {user && !pro ? (
        <ListCard>
          <ListRow first icon="spark" title="Upgrade to Pro" body="3× the products, every leak, exports" onPress={() => router.push('/paywall')} />
        </ListCard>
      ) : null}
    </Screen>
  );
}
