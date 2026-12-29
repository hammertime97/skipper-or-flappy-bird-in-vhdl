import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons';
import { CountUp, FlightPath, Sky, SkyButton, SkyText } from '@/components/sky';
import { Text } from '@/components/text';
import { Row } from '@/components/ui';
import { DISPLAY, SkyColors, Spacing } from '@/constants/theme';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money, num, price } from '@/lib/format';
import type { Finding } from '@/local/brain/findings';

/** A gentle climb: each finding takes the plane one leg further. */
const ROUTE = [1, 1.7, 1.5, 2.6, 2.4, 3.6, 3.5, 4.8];

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** What StockPilot found in the seller's own numbers, one fact at a time. */
export default function Reveal() {
  const { user } = useAuth();
  const cur = user?.currency ?? 'USD';
  const { height } = useWindowDimensions();
  const { data, error, loading } = useApi(api.findings);
  const [step, setStep] = useState(0);
  const items = data?.items ?? [], it = items[step], last = step >= items.length - 1;
  const show = (f: Finding) => (v: number) => (f.unit === 'money' ? money(v, cur) : f.unit === 'cents' ? price(v, cur) : f.unit === 'percent' ? `${Math.round(v * 100)}%` : num(Math.round(v)));

  return (
    <View style={{ flex: 1, backgroundColor: SkyColors.ink }}>
      <Sky square mood={it?.tone ?? 'flat'} style={{ flex: 1 }} skyStyle={{ flex: 1 }}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <Row style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, minHeight: 44 }} gap={Spacing.md}>
            <Row gap={4} style={{ flex: 1 }}>
              {items.map((f, i) => (
                <View key={f.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= step ? '#ffffff' : 'rgba(255,255,255,0.28)' }} />
              ))}
            </Row>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={12}>
              <Icon name="close" color="#ffffff" size={22} />
            </Pressable>
          </Row>
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.xl, gap: Spacing.sm }}>
            {it ? (
              <View key={it.id} accessibilityLiveRegion="polite" style={{ gap: Spacing.sm }}>
                <SkyText style={{ fontSize: 15 }}>{it.label}</SkyText>
                <CountUp value={it.value} format={show(it)} numberOfLines={1} style={{ fontSize: 60, lineHeight: 74 }} />
                <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 22, lineHeight: 31 }} numberOfLines={5}>{it.title}</Text>
                <SkyText style={{ fontWeight: '400', fontSize: 16, lineHeight: 24, color: '#ffffff', marginTop: Spacing.xs }}>{it.body}</SkyText>
              </View>
            ) : loading ? (
              <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 24, lineHeight: 33 }}>Reading your sales…</Text>
            ) : (
              <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 24, lineHeight: 33 }}>{error ? error.message : 'Nothing to show yet. Import your sales first.'}</Text>
            )}
          </View>
          {/* Short screens keep the words and drop the view. */}
          {height > 620 ? <FlightPath values={ROUTE} height={120} upTo={items.length ? (step + 1) / items.length : 0.1} replay={step} label={items.length ? `Finding ${step + 1} of ${items.length}` : 'Loading'} /> : null}
        </SafeAreaView>
      </Sky>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: SkyColors.ink }}>
        <View style={{ padding: Spacing.lg, gap: Spacing.sm }}>
          {it ? <SkyButton title={last ? 'Got it' : 'Next'} onPress={() => (last ? close() : setStep(step + 1))} /> : loading ? null : <SkyButton title="Close" onPress={close} />}
          <View style={{ minHeight: 44, justifyContent: 'center' }}>
            {/* Halfway through, Back returns here for the rest. */}
            {it?.link ? (
              <Text accessibilityRole="link" onPress={() => (last ? router.replace(it.link!.href as never) : router.push(it.link!.href as never))} style={{ color: '#ffffff', fontSize: 15, fontWeight: '600', textAlign: 'center', padding: Spacing.sm }}>
                {it.link.label}
              </Text>
            ) : null}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
