import { Bullets, Card, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';

const NEWS: { title: string; items: string[] }[] = [
  {
    title: 'Settings, your way',
    items: [
      'Dark mode switch, text size, and what Home shows',
      'A monthly profit goal, money for tax, and regular costs',
      'Decide how long orders last and how early to order',
      'Supplier contacts: send an order straight to WhatsApp or email',
      'App lock with your fingerprint, face or PIN, and hidden amounts',
      'Pick which notifications you get, and when',
      'Undo an import, and bring back archived products',
    ],
  },
  { title: 'New look', items: ['Your sales as a flight path across the sky', 'After your first import, StockPilot shows what it found'] },
  { title: 'Orders and money', items: ['Track supplier orders until they arrive', 'Money report: what’s left each month after everything', 'Backup and restore'] },
];

export default function WhatsNew() {
  return (
    <Screen edges={[]}>
      {NEWS.map((n) => (
        <Card key={n.title} style={{ gap: Spacing.sm }}>
          <T kind="heading">{n.title}</T>
          <Bullets items={n.items} />
        </Card>
      ))}
    </Screen>
  );
}
