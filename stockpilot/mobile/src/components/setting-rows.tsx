import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icons';
import { Card, Row, T } from '@/components/ui';
import { Text } from '@/components/text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { SETTINGS, type StoreSettings } from '@/local/settings';

/** The store's own settings, and a way to change them that shows any problem. */
export function useStoreSettings() {
  const { user, setUser } = useAuth();
  const [error, setError] = useState<Error | null>(null);
  const save = async (patch: Partial<StoreSettings>) => {
    setError(null);
    try {
      setUser(await api.updateMe({ settings: patch }));
      return true;
    } catch (e) {
      setError(e as Error);
      return false;
    }
  };
  return { s: user?.settings ?? SETTINGS, cur: user?.currency ?? 'USD', save, error };
}

/** "Saved ✓" for a moment after saving. */
export function useSaved(): [boolean, () => void] {
  const [saved, setSaved] = useState(false);
  return [
    saved,
    () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  ];
}

export function SwitchRow({ title, body, value, onChange, first = false, disabled }: { title: string; body?: string; value: boolean; onChange: (v: boolean) => void; first?: boolean; disabled?: boolean }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={title}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.row, { borderTopColor: c.border, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth }, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1, gap: 1 }}>
        <T style={{ fontWeight: '600' }}>{title}</T>
        {body ? <T kind="muted">{body}</T> : null}
      </View>
      {/* Drawn here so it looks the same on Android, iPhone and the web; the whole row is what you tap. */}
      <View style={[styles.track, { backgroundColor: value ? c.action : 'transparent', borderColor: value ? c.action : c.textMuted, justifyContent: value ? 'flex-end' : 'flex-start' }]}>
        <View style={[styles.knob, { backgroundColor: value ? c.actionText : c.textMuted }, value ? null : { transform: [{ scale: 0.75 }] }]} />
      </View>
    </Pressable>
  );
}

/** A few choices side by side; the picked one is filled. Applies at once. */
export function Choice<V extends string | number>({ options, value, onChange, label }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; label: string }) {
  const c = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, selected: on }}
            accessibilityLabel={`${label}: ${o.label}`}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.choice, { borderColor: on ? c.action : c.border, backgroundColor: on ? c.action : c.surface }, pressed && { opacity: 0.7 }]}>
            <Text style={{ color: on ? c.actionText : c.text, fontWeight: '600', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One question in a card: what it is, what it does, and the control. */
export function Setting({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <Card style={{ gap: Spacing.md }}>
      <View style={{ gap: 2 }}>
        <T style={{ fontWeight: '700', fontSize: 16 }}>{title}</T>
        {body ? <T kind="secondary">{body}</T> : null}
      </View>
      {children}
    </Card>
  );
}

/** A number changed with − and +, for days. */
export function Stepper({ value, onChange, min, max, unit, label }: { value: number; onChange: (v: number) => void; min: number; max: number; unit: (v: number) => string; label: string }) {
  const c = useTheme();
  const button = (sign: '−' | '+', to: number, name: string) => {
    const off = to < min || to > max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}: ${label}`}
        disabled={off}
        onPress={() => onChange(to)}
        hitSlop={4}
        style={({ pressed }) => [styles.step, { borderColor: c.border, backgroundColor: c.surfaceAlt }, (pressed || off) && { opacity: 0.4 }]}>
        <Text style={{ color: c.tint, fontSize: 22, lineHeight: 26, fontWeight: '700' }}>{sign}</Text>
      </Pressable>
    );
  };
  return (
    <Row gap={Spacing.md}>
      {button('−', value - 1, 'Less')}
      <View style={{ minWidth: 84, alignItems: 'center' }}>
        <T style={{ fontWeight: '700', fontSize: 17 }}>{unit(value)}</T>
      </View>
      {button('+', value + 1, 'More')}
    </Row>
  );
}

/** A short explanation with an icon, above the controls it's about. */
export function Hint({ icon, children }: { icon: IconName; children: ReactNode }) {
  const c = useTheme();
  return (
    <Row style={{ alignItems: 'flex-start', backgroundColor: c.tintSoft, borderRadius: Radius.md, padding: Spacing.md }} gap={Spacing.md}>
      <Icon name={icon} color={c.tint} size={20} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <T>{children}</T> : children}</View>
    </Row>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, minHeight: 60 },
  track: { width: 50, height: 30, borderRadius: Radius.pill, borderWidth: 2, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  knob: { width: 22, height: 22, borderRadius: 11 },
  choice: { borderWidth: 1, borderRadius: Radius.pill, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  step: { width: 44, height: 44, borderRadius: Radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
