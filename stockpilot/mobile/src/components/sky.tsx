/**
 * The cockpit view: a dusk sky over a dark horizon, with the store's own sales flying across it as a
 * plane's path. The sky follows the numbers: sunrise when things go up, overcast when they go down.
 */
import { useId, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/text';
import { DISPLAY, Radius, SkyColors, Spacing } from '@/constants/theme';
import { useRamp } from '@/hooks/use-ramp';

export type Mood = 'up' | 'flat' | 'down';

const SKY: Record<Mood, { stops: [number, string][]; sun: string; glow: number }> = {
  up: { stops: [[0, '#0c1b33'], [0.45, '#1d3f73'], [0.8, '#8c6283'], [1, '#f08f63']], sun: '#ffd59e', glow: 0.75 },
  flat: { stops: [[0, '#0c1b33'], [0.5, '#1b4680'], [1, '#5c9cc9']], sun: '#e3f3ff', glow: 0.45 },
  down: { stops: [[0, '#0c1b33'], [0.5, '#24374f'], [1, '#64768c']], sun: '#c9d5e2', glow: 0.3 },
};
// A few stars near the top, where the sky is darkest (share of width, pixels from the top, size).
const STARS: [number, number, number][] = [[0.07, 14, 0.9], [0.31, 9, 0.7], [0.46, 26, 1], [0.58, 12, 0.7], [0.72, 60, 0.9], [0.86, 72, 0.7], [0.94, 58, 1], [0.64, 84, 0.6]];

/** The mood for a change against the period before. Small dips are normal weeks: only a real drop clouds the sky. */
export const moodOf = (change: number | null | undefined): Mood => (change == null ? 'flat' : change > 0.03 ? 'up' : change < -0.1 ? 'down' : 'flat');

export function Sky({ mood, children, ground, style, skyStyle, square }: {
  mood: Mood;
  /** Over the sky. White text only. */
  children: ReactNode;
  /** Under the horizon. */
  ground?: ReactNode;
  style?: StyleProp<ViewStyle>;
  skyStyle?: StyleProp<ViewStyle>;
  /** Fills the screen: no rounded corners. */
  square?: boolean;
}) {
  const id = useId().replace(/\W/g, '');
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  const s = SKY[mood];
  return (
    <View style={[{ backgroundColor: SkyColors.ink, borderRadius: square ? 0 : Radius.lg, overflow: 'hidden' }, style]}>
      <View style={skyStyle} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {w > 0 ? (
          <Svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
                {s.stops.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}
              </LinearGradient>
              <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
                <Stop offset={0} stopColor={s.sun} stopOpacity={s.glow} />
                <Stop offset={1} stopColor={s.sun} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={w} height={h} fill={`url(#${id}s)`} />
            <Circle cx={w * 0.84} cy={h} r={Math.min(w * 0.42, 190)} fill={`url(#${id}g)`} />
            {STARS.map(([x, y, r]) => <Circle key={x} cx={x * w} cy={y} r={r} fill="#ffffff" opacity={0.55} />)}
            <Rect x={0} y={h - 1} width={w} height={1} fill={s.sun} opacity={0.55} />
          </Svg>
        ) : null}
        {children}
      </View>
      {ground}
    </View>
  );
}

/** A smooth curve through the values, as points in a w × h box. */
function curve(values: number[], w: number, h: number): [number, number][] {
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo;
  const ys = values.map((v) => (span > 0 ? h - ((v - lo) / span) * h : h / 2)), last = ys.length - 1, out: [number, number][] = [], steps = Math.max(2, Math.ceil(90 / last));
  for (let i = 0; i < last; i++) {
    const p0 = ys[Math.max(0, i - 1)], p1 = ys[i], p2 = ys[i + 1], p3 = ys[Math.min(last, i + 2)];
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const t = k / steps;
      const y = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
      out.push([((i + t) / last) * w, Math.max(0, Math.min(h, y))]);
    }
  }
  return out;
}

/** The values flown by a plane from left to right. `upTo` (0–1) stops it on the way. */
export function FlightPath({ values, height = 84, label, upTo = 1, replay }: { values: number[]; height?: number; label: string; upTo?: number; replay?: unknown }) {
  const id = useId().replace(/\W/g, '');
  const [w, setW] = useState(0);
  const ramp = useRamp(replay ?? label, 1100);
  const pad = 14, pts = w > 0 && values.length > 1 ? curve(values, w - 62, height - pad * 2) : [];
  const n = Math.max(1, Math.round((pts.length - 1) * ramp * upTo)), shown = pts.slice(0, n + 1).map(([x, y]) => [x + 16, y + pad]);
  const tip = shown[shown.length - 1], back = shown[Math.max(0, shown.length - 7)];
  const angle = tip && back && tip !== back ? Math.max(-32, Math.min(32, (Math.atan2(tip[1] - back[1], tip[0] - back[0]) * 180) / Math.PI)) : 0;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {tip ? (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id={`${id}t`} x1={16} y1="0" x2={Math.max(17, tip[0])} y2="0" gradientUnits="userSpaceOnUse">
              <Stop offset={0} stopColor="#ffffff" stopOpacity={0.12} />
              <Stop offset={1} stopColor="#ffffff" stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Path d={shown.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} stroke={`url(#${id}t)`} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <G transform={`translate(${tip[0].toFixed(1)} ${tip[1].toFixed(1)}) rotate(${angle.toFixed(1)})`}>
            <Path d="M24,0 L-5,-10 L1,0 Z" fill="#ffffff" />
            <Path d="M24,0 L1,0 L-5,10 Z" fill={SkyColors.beacon} />
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

/** A number that counts up to its value when it appears or changes. */
export function CountUp({ value, format, style, numberOfLines }: { value: number; format: (v: number) => string; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const t = useRamp(value, 800);
  return (
    <Text accessibilityLabel={format(value)} numberOfLines={numberOfLines} adjustsFontSizeToFit={!!numberOfLines} style={[{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 40, lineHeight: 50 }, style]}>
      {format(t >= 1 ? value : value * t)}
    </Text>
  );
}

/** A small caption on the sky. */
export function SkyText({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ color: SkyColors.soft, fontSize: 14, lineHeight: 20, fontWeight: '600' }, style]}>{children}</Text>;
}

/** Room around the text on the sky. */
export const skyPad = { padding: Spacing.lg, paddingBottom: 0 } as const;

/** A button on the dark ground: white, or quiet (outlined). */
export function SkyButton({ title, onPress, quiet, loading, style }: { title: string; onPress: () => void; quiet?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const fg = quiet ? '#ffffff' : SkyColors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        { minHeight: 50, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.lg, backgroundColor: quiet ? SkyColors.line : '#ffffff' },
        pressed && { opacity: 0.7 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>{title}</Text>}
    </Pressable>
  );
}
