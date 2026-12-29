import { router } from 'expo-router';

import { Card, Row, T } from '@/components/ui';
import { Icon } from '@/components/icons';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Alert } from '@/lib/types';

/** One alert in full; tapping it opens where it can be fixed. */
export function AlertCard({ a }: { a: Alert }) {
  const c = useTheme();
  const color = a.severity === 'urgent' ? c.critical : a.severity === 'warning' ? c.warning : a.severity === 'good' ? c.good : c.textMuted;
  return (
    <Card style={{ gap: Spacing.xs }} onPress={a.action ? () => router.push(a.action!.href as never) : undefined}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Icon name={a.severity === 'good' ? 'trend' : a.severity === 'info' ? 'bell' : 'alert'} color={color} size={20} />
        <T style={{ fontWeight: '700', flex: 1 }}>{a.title}</T>
      </Row>
      <T kind="secondary">{a.body}</T>
      {a.action ? <T style={{ fontWeight: '700', color: c.tint }}>{a.action.label} →</T> : null}
    </Card>
  );
}
