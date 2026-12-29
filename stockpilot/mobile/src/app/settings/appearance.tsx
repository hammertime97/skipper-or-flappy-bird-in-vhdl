import { Pressable, View } from 'react-native';

import { Choice, Setting, SwitchRow } from '@/components/setting-rows';
import { Icon } from '@/components/icons';
import { ListCard, Row, Screen, Section, T } from '@/components/ui';
import { Colors, Radius, SkyColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setPrefs, usePrefs, type Prefs } from '@/lib/prefs';

export default function Appearance() {
  const p = usePrefs();
  return (
    <Screen edges={[]}>
      <Setting title="Theme">
        <Row gap={Spacing.md} style={{ alignItems: 'stretch' }}>
          <Look value="system" label="Same as phone" on={p.theme === 'system'} />
          <Look value="light" label="Light" on={p.theme === 'light'} />
          <Look value="dark" label="Dark" on={p.theme === 'dark'} />
        </Row>
      </Setting>
      <Setting title="Text size" body="On top of your phone’s own text size.">
        <Choice label="Text size" value={p.text} onChange={(text) => setPrefs({ text })} options={[{ value: 0.9, label: 'Small' }, { value: 1, label: 'Normal' }, { value: 1.15, label: 'Large' }, { value: 1.3, label: 'Huge' }]} />
      </Setting>
      <Section title="Home screen">
        <Setting title="Opens with the last">
          <Choice label="Home opens with" value={p.homePeriod} onChange={(homePeriod) => setPrefs({ homePeriod })} options={[{ value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }]} />
        </Setting>
        <ListCard>
          <SwitchRow first title="Sales chart" body="Your last 30 days, day by day" value={p.homeChart} onChange={(homeChart) => setPrefs({ homeChart })} />
          <SwitchRow title="Best sellers" body="This month’s top products" value={p.homeSellers} onChange={(homeSellers) => setPrefs({ homeSellers })} />
        </ListCard>
      </Section>
      <ListCard>
        <SwitchRow first title="Animations" body="Numbers that count up and charts that draw themselves" value={p.motion} onChange={(motion) => setPrefs({ motion })} />
      </ListCard>
    </Screen>
  );
}

/** A small picture of Home in that theme. */
function Look({ value, label, on }: { value: Prefs['theme']; label: string; on: boolean }) {
  const c = useTheme();
  const page = (scheme: 'light' | 'dark') => {
    const k = Colors[scheme];
    return (
      <View style={{ flex: 1, backgroundColor: k.background, padding: 6, gap: 5 }}>
        <View style={{ height: 26, borderRadius: 5, backgroundColor: SkyColors.ink, justifyContent: 'flex-end', padding: 4 }}>
          <View style={{ height: 3, width: '60%', borderRadius: 2, backgroundColor: SkyColors.beacon }} />
        </View>
        {[0.85, 0.6].map((w) => (
          <View key={w} style={{ height: 14, borderRadius: 4, backgroundColor: k.surface, borderWidth: 1, borderColor: k.border, justifyContent: 'center', paddingHorizontal: 4 }}>
            <View style={{ height: 3, borderRadius: 2, width: `${w * 100}%`, backgroundColor: k.textMuted }} />
          </View>
        ))}
        <View style={{ height: 10, borderRadius: 4, backgroundColor: k.action }} />
      </View>
    );
  };
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={`Theme: ${label}`} onPress={() => setPrefs({ theme: value })} style={({ pressed }) => [{ flex: 1, gap: 6, alignItems: 'center' }, pressed && { opacity: 0.7 }]}>
      <View style={{ alignSelf: 'stretch', height: 96, flexDirection: 'row', borderRadius: Radius.sm, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? c.action : c.border }}>
        {value === 'dark' ? null : page('light')}
        {value === 'light' ? null : page('dark')}
      </View>
      <Row gap={4}>
        {on ? <View style={{ flexShrink: 0 }}><Icon name="check" color={c.tint} size={14} /></View> : null}
        <T style={{ fontWeight: on ? '700' : '400', fontSize: 13, textAlign: 'center', flexShrink: 1 }}>{label}</T>
      </Row>
    </Pressable>
  );
}
