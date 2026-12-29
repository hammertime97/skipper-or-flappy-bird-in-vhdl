import { EmptyStore } from '@/components/empty-store';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable } from 'react-native';

import { Sources, Working } from '@/components/ai-bits';
import { ActionCard } from '@/components/insights';
import { Bullets, Button, Card, Empty, ErrorBox, ListCard, ListRow, Loading, Screen, Section, StatTile, T, Tiles } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAiRun } from '@/hooks/use-ai';
import { useApi } from '@/hooks/use-api';
import { useTheme } from '@/hooks/use-theme';
import { api, SERVER_ENABLED } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ago, count, money, num } from '@/lib/format';
import { shareText } from '@/lib/share';
import type { WeeklyBriefReport } from '@/lib/types';

/** To-dos shown before "Show more" (orders are one line on top). */
const FEW = 6;

export default function WeeklyPlan() {
  const [all, setAll] = useState(false);
  const c = useTheme();
  const { user, local } = useAuth();
  const cur = user?.currency ?? 'USD';
  const smart = useApi(api.plan);
  const latest = useApi(() => (SERVER_ENABLED && !local ? api.reports<WeeklyBriefReport>('weekly_brief', 1) : Promise.resolve([])));
  const [fresh, setFresh] = useState<WeeklyBriefReport | null>(null);
  const { run, running, error } = useAiRun(api.weeklyBrief);
  const report = fresh ?? latest.data?.[0] ?? null;

  const generate = async () => {
    const r = await run();
    if (r) setFresh(r);
  };

  const plan = smart.data;
  const aiAvailable = SERVER_ENABLED && !local;
  const isOrder = (kind: string) => kind === 'reorder' || kind === 'restock_urgent';
  const orders = plan?.actions.filter((a) => isOrder(a.kind)) ?? [];
  const urgent = orders.filter((a) => a.priority === 'high').length;
  const pause = plan?.actions.filter((a) => a.kind === 'pause').length ?? 0;
  const rest = plan?.actions.filter((a) => !isOrder(a.kind) && a.kind !== 'pause') ?? [];
  const others = all ? rest : rest.slice(0, FEW);
  const [copied, setCopied] = useState(false);
  const sharePlan = async () => {
    if (!plan) return;
    const lines = [`This week's plan${user?.store_name ? ` for ${user.store_name}` : ''}`, '', plan.summary, '', ...orders.slice(0, 20).map((a) => `• ${a.title}`), ...(orders.length > 20 ? [`• …and ${orders.length - 20} more to order`] : []), ...rest.slice(0, FEW).map((a) => `• ${a.title}`)];
    setCopied((await shareText(lines.join('\n'), 'This week’s plan')) === 'copied');
  };

  return (
    <Screen edges={[]} refreshing={smart.refreshing} onRefresh={smart.refresh}>
      {smart.loading ? <Loading /> : null}
      {smart.error ? <ErrorBox error={smart.error} onRetry={smart.refresh} /> : null}
      {plan?.products === 0 ? <EmptyStore body="Import your sales, and we write your plan." /> : null}
      {plan && plan.products !== 0 ? (
        <>
          <Card style={{ gap: Spacing.sm }}>
            <T kind="heading">{urgent > 1 ? `Order ${count(urgent, 'product')} first` : plan.headline}</T>
            <T>{plan.summary}</T>
          </Card>
          <Tiles>
            <StatTile label="Next week revenue" value={money(plan.store_forecast.next_weeks_revenue[0] ?? 0, cur)} />
            <StatTile label="Next week profit" value={money(plan.store_forecast.next_weeks_profit[0] ?? 0, cur)} />
          </Tiles>
          <Section title="Do this week">
            {orders.length ? (
              <ListCard>
                <ListRow
                  first
                  icon="truck"
                  tone={urgent ? 'critical' : 'warning'}
                  title={`Order ${count(orders.length, 'product')}${urgent ? `, ${num(urgent)} urgent` : ''}`}
                  body="The orders are written, ready to send"
                  onPress={() => router.push('/orders')}
                />
              </ListCard>
            ) : null}
            {others.map((a, i) => (
              <ActionCard key={i} a={a} />
            ))}
            {rest.length > others.length ? <Button title={`Show ${rest.length - others.length} more`} kind="secondary" onPress={() => setAll(true)} /> : null}
            {pause ? (
              <ListCard>
                <ListRow first icon="box" tone="neutral" title={`Don’t reorder ${count(pause, 'product')} yet`} body="You have months of stock. See which in Profit leaks" onPress={local ? () => router.push('/leaks') : undefined} />
              </ListCard>
            ) : null}
            {plan.actions.length ? null : (
              <Empty title="All clear ✓" body="Stock covers expected sales on every product." />
            )}
          </Section>
          {plan.locked_count ? (
            <T kind="muted">
              Covers your {num(user?.billing.product_limit ?? 0)} best sellers. {count(plan.locked_count, 'more product isn’t', 'more products aren’t')} tracked yet{user?.billing.plan === 'pro' ? '' : '; Pro tracks 3 times as many'}.
            </T>
          ) : null}
          <Button title={copied ? 'Copied ✓' : 'Share this plan'} kind="secondary" onPress={sharePlan} />
        </>
      ) : null}

      {aiAvailable ? (
      <Card style={{ gap: Spacing.sm }}>
        <T style={{ fontWeight: '700' }}>Want a second opinion?</T>
        <T kind="secondary">
          AI checks upcoming events, news and viral moments around your products, and adjusts next week&apos;s forecast where
          your sales history can&apos;t know about them.
        </T>
        <Button title={report ? 'Check again with AI' : 'Check with AI'} kind="secondary" onPress={generate} loading={running} />
        <T kind="muted">Takes 1–2 minutes. Uses 1 AI request.</T>
      </Card>
      ) : null}
      {running ? <Working text="Reading your sales and forecasts, and checking upcoming events and news. This takes 1–2 minutes." /> : null}
      {error ? <ErrorBox error={error} onRetry={generate} /> : null}

      {report && !running ? (
        <>
          <Section title="AI second opinion">
            <Card style={{ gap: Spacing.sm }}>
              <T kind="muted">Made {ago(report.created_at)}</T>
              <T style={{ fontWeight: '700' }}>{report.brief.headline}</T>
              <T>{report.brief.summary}</T>
            </Card>
          </Section>
          {report.adjusted?.length ? (
            <Section title="AI forecast adjustments">
              <T kind="muted">Changes to next week&apos;s forecast for things your sales history can&apos;t know about.</T>
              {report.adjusted.map((a) => (
                <Card key={a.sku} style={{ gap: 4 }}>
                  <T style={{ fontWeight: '700' }}>{a.name}</T>
                  <T>
                    {Math.round(a.base_next_week)} → {Math.round(a.adjusted_next_week)} units next week ({a.change_pct > 0 ? '+' : ''}
                    {Math.round(a.change_pct)}%)
                  </T>
                  <T kind="secondary">{a.reason}</T>
                  {a.source_url ? (
                    <Pressable onPress={() => Linking.openURL(a.source_url)} accessibilityRole="link">
                      <T kind="muted" style={{ color: c.tint, textDecorationLine: 'underline' }}>
                        Source
                      </T>
                    </Pressable>
                  ) : null}
                </Card>
              ))}
            </Section>
          ) : null}
          {report.brief.market_notes?.length ? (
            <Section title="What's happening out there">
              <Card>
                <Bullets items={report.brief.market_notes} />
              </Card>
            </Section>
          ) : null}
          <Section title="AI to-do list">
            {report.brief.actions.map((a, i) => (
              <ActionCard key={i} a={a} />
            ))}
          </Section>
          {report.brief.opportunities.length ? (
            <Section title="Opportunities">
              <Card>
                <Bullets items={report.brief.opportunities} />
              </Card>
            </Section>
          ) : null}
          {report.brief.risks.length ? (
            <Section title="Watch out for">
              <Card>
                <Bullets items={report.brief.risks} />
              </Card>
            </Section>
          ) : null}
          {report.sources?.length ? <Sources sources={report.sources} /> : null}
        </>
      ) : null}
    </Screen>
  );
}
