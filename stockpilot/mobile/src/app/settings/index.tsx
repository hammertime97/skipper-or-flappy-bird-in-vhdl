import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import type { IconName } from '@/components/icons';
import { useStoreSettings } from '@/components/setting-rows';
import { Badge, Button, Card, Input, ListCard, ListRow, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { SERVER_ENABLED } from '@/lib/api';
import { connections } from '@/lib/connect';
import { useAuth } from '@/lib/auth';
import { ago, count, money, num } from '@/lib/format';
import { notificationsOn, notificationsSupported } from '@/lib/notify';
import { usePrefs } from '@/lib/prefs';

/** What people type when they look for a setting, and where it is. */
const FIND: { title: string; words: string; href: string; icon: IconName; phone?: boolean }[] = [
  { title: 'Dark mode', words: 'dark light theme night colour color appearance black', href: '/settings/appearance', icon: 'sun' },
  { title: 'Text size', words: 'font big small letters larger read zoom', href: '/settings/appearance', icon: 'sun' },
  { title: 'Animations', words: 'motion movement reduce', href: '/settings/appearance', icon: 'sun' },
  { title: 'What Home shows', words: 'home screen chart best sellers 7 days 30 days dashboard', href: '/settings/appearance', icon: 'sun' },
  { title: 'Store name', words: 'shop business niche profile what i sell', href: '/settings/store', icon: 'store' },
  { title: 'Currency', words: 'dollar euro pound money symbol usd eur gbp', href: '/settings/currency', icon: 'store' },
  { title: 'Monthly profit goal', words: 'target aim', href: '/settings/money', icon: 'target' },
  { title: 'Money for tax', words: 'vat taxes set aside percent', href: '/settings/money', icon: 'target' },
  { title: 'Regular monthly costs', words: 'ads shipping subscription apps expenses rent', href: '/settings/money', icon: 'target' },
  { title: 'Selling fees', words: 'ebay amazon etsy shopify tiktok commission platform percent', href: '/fees', icon: 'calc' },
  { title: 'How long an order should last', words: 'reorder weeks cover stock quantity amount', href: '/settings/stock', icon: 'box' },
  { title: 'Order early', words: 'safety buffer spare late low stock warning threshold reorder', href: '/settings/stock', icon: 'box' },
  { title: 'Usual delivery time', words: 'lead time days shipping supplier default', href: '/settings/stock', icon: 'box' },
  { title: 'Supplier contacts', words: 'whatsapp email phone vendor rename delivery time', href: '/settings/suppliers', icon: 'truck' },
  { title: 'Delivery address on orders', words: 'note message supplier address', href: '/settings/suppliers', icon: 'truck' },
  { title: 'Notifications', words: 'reminders digest monday push alerts time hour day', href: '/settings/notifications', icon: 'bell' },
  { title: 'Which alerts you see', words: 'mute hide warnings', href: '/settings/notifications', icon: 'bell' },
  { title: 'App lock', words: 'fingerprint face id pin password security passcode', href: '/settings/privacy', icon: 'lock', phone: true },
  { title: 'Hide amounts', words: 'privacy money mask secret', href: '/settings/privacy', icon: 'eyeOff' },
  { title: 'Import sales or stock', words: 'upload csv excel file ebay amazon', href: '/import', icon: 'box' },
  { title: 'Connected shops and sheets', words: 'link sync google sheet shopify woocommerce api automatic update disconnect connection', href: '/connect', icon: 'bolt' },
  { title: 'Stock and costs', words: 'count inventory cost price many bulk', href: '/stock-counts', icon: 'pencil' },
  { title: 'Save a backup', words: 'export copy new phone transfer safe', href: '/settings/backup', icon: 'save' },
  { title: 'Restore a backup', words: 'new phone transfer import', href: '/settings/backup', icon: 'save' },
  { title: 'Export to a spreadsheet', words: 'excel csv download sales products google sheets', href: '/settings/data', icon: 'archive' },
  { title: 'Undo the last import', words: 'mistake wrong file revert remove', href: '/settings/data', icon: 'undo' },
  { title: 'Archived products', words: 'deleted hidden bring back restore', href: '/settings/archived', icon: 'archive' },
  { title: 'Demo stores', words: 'sample example try', href: '/settings/data', icon: 'search' },
  { title: 'Delete everything', words: 'erase wipe reset clear start over', href: '/settings/data', icon: 'trash' },
  { title: 'Pro plan', words: 'subscription upgrade cancel billing restore purchase price', href: '/paywall', icon: 'star' },
  { title: 'How do I…?', words: 'help questions support faq answers guide', href: '/settings/help', icon: 'help' },
  { title: 'About StockPilot', words: 'version licence contact feedback rate share privacy policy terms', href: '/settings/about', icon: 'info' },
  { title: 'What’s new', words: 'changes update version', href: '/settings/whats-new', icon: 'spark' },
];

const THEME = { system: 'Same as phone', light: 'Light', dark: 'Dark' };

/** Everything the seller can change, in four short groups, with a search on top. */
export default function SettingsScreen() {
  const { user, local, signOut } = useAuth();
  const { s, cur } = useStoreSettings();
  const prefs = usePrefs();
  const [query, setQuery] = useState('');
  const [notify, setNotify] = useState<boolean | null>(null);
  const [linked, setLinked] = useState(0);
  useFocusEffect(useCallback(() => {
    void notificationsOn().then(setNotify);
    void connections().then((c) => setLinked(c.length));
  }, []));

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = FIND.filter((f) => !(f.phone && Platform.OS === 'web') && (local || !/^\/settings\/(money|stock|suppliers|backup|data|archived)|^\/connect/.test(f.href)));
  const found = words.length ? all.filter((f) => words.every((w) => `${f.title} ${f.words}`.toLowerCase().includes(w))) : [];
  const b = user?.billing, pro = b?.plan === 'pro';

  return (
    <Screen edges={[]}>
      <Input value={query} onChangeText={setQuery} placeholder="Search settings" accessibilityLabel="Search settings" autoCorrect={false} returnKeyType="search" />
      {words.length ? (
        found.length ? (
          <ListCard>
            {found.map((f, i) => (
              <ListRow key={f.title} first={i === 0} icon={f.icon} title={f.title} onPress={() => router.push(f.href as never)} />
            ))}
          </ListCard>
        ) : (
          <Card style={{ gap: Spacing.sm }}>
            <T>Nothing called “{query.trim()}”.</T>
            <Button title="Ask StockPilot instead" kind="secondary" onPress={() => router.push('/ai/assistant')} />
          </Card>
        )
      ) : (
        <>
          {b ? (
            <Card style={{ gap: Spacing.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T kind="heading" numberOfLines={1}>{user?.store_name || 'Your store'}</T>
                  <T kind="muted">{local ? `Forecasts for your ${num(b.product_limit)} best sellers` : `${b.ai_calls_used} of ${b.ai_calls_limit} AI requests used this month`}</T>
                </View>
                <Badge text={pro ? 'Pro' : 'Free'} tone={pro ? 'good' : 'neutral'} />
              </Row>
              <Button title={pro ? 'Manage subscription' : 'Upgrade to Pro'} kind={pro ? 'secondary' : 'primary'} onPress={() => router.push('/paywall')} />
            </Card>
          ) : null}

          <Section title="Your store">
            <ListCard>
              <ListRow first icon="store" title="Store profile" value={cur} onPress={() => router.push('/settings/store')} />
              {local ? <ListRow icon="target" title="Goal, tax and monthly costs" value={s.goal ? money(s.goal, cur) : undefined} onPress={() => router.push('/settings/money')} /> : null}
              <ListRow icon="calc" title="Selling fees" onPress={() => router.push('/fees')} />
              {local ? (
                <>
                  <ListRow icon="box" title="Stock and reordering" value={count(s.coverWeeks, 'week')} onPress={() => router.push('/settings/stock')} />
                  <ListRow icon="truck" title="Suppliers" onPress={() => router.push('/settings/suppliers')} />
                </>
              ) : null}
            </ListCard>
          </Section>

          <Section title="The app">
            <ListCard>
              <ListRow first icon="sun" title="Appearance" value={THEME[prefs.theme]} onPress={() => router.push('/settings/appearance')} />
              <ListRow icon="bell" title="Notifications" value={notificationsSupported && notify !== null ? (notify ? 'On' : 'Off') : undefined} onPress={() => router.push('/settings/notifications')} />
              <ListRow icon="lock" title="Privacy and lock" value={prefs.lock ? 'Locked' : prefs.hide ? 'Amounts hidden' : undefined} onPress={() => router.push('/settings/privacy')} />
            </ListCard>
          </Section>

          <Section title="Your data">
            <ListCard>
              <ListRow first icon="list" title="Import sales or stock" onPress={() => router.push('/import')} />
              {local ? <ListRow icon="bolt" title="Connected shops and sheets" value={linked ? String(linked) : undefined} onPress={() => router.push('/connect')} /> : null}
              <ListRow icon="pencil" title="Stock and costs" onPress={() => router.push('/stock-counts')} />
              {local ? (
                <>
                  <ListRow icon="save" title="Backup and restore" value={prefs.lastBackup ? ago(new Date(prefs.lastBackup).toISOString()) : 'Never'} onPress={() => router.push('/settings/backup')} />
                  <ListRow icon="archive" title="Export, undo and delete" onPress={() => router.push('/settings/data')} />
                </>
              ) : null}
            </ListCard>
          </Section>

          <Section title="Help">
            <ListCard>
              <ListRow first icon="help" title="How do I…?" onPress={() => router.push('/settings/help')} />
              <ListRow icon="spark" title="What’s new" onPress={() => router.push('/settings/whats-new')} />
              <ListRow icon="info" title="About StockPilot" onPress={() => router.push('/settings/about')} />
            </ListCard>
          </Section>

          {local && !SERVER_ENABLED ? null : (
            <View style={{ gap: Spacing.sm }}>
              {local ? null : <T kind="muted">Signed in as {user?.email}</T>}
              <Button title={local ? 'Leave on-phone mode' : 'Sign out'} kind={local ? 'secondary' : 'danger'} onPress={signOut} />
            </View>
          )}
        </>
      )}
    </Screen>
  );
}
