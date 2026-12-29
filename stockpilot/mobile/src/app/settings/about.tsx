import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { Sky, skyPad, SkyText } from '@/components/sky';
import { Text } from '@/components/text';
import { ListCard, ListRow, More, Screen, T } from '@/components/ui';
import { DISPLAY, Spacing } from '@/constants/theme';
import { PRIVACY_URL, SHARE_URL, STORE_URL, SUPPORT_EMAIL, TERMS_URL } from '@/lib/links';
import { shareText } from '@/lib/share';

export default function About() {
  const [copied, setCopied] = useState(false);
  const version = Constants.expoConfig?.version ?? '';
  const tell = async () => {
    const r = await shareText(`I use StockPilot to see my real profit and know what to reorder. Try it: ${SHARE_URL}`, 'StockPilot');
    if (r === 'copied') {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };
  const mail = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`StockPilot ${version} on ${Platform.OS}`)}`;
  const rows = [
    SHARE_URL ? { icon: 'people' as const, title: 'Tell another seller', body: copied ? 'Link copied ✓' : undefined, onPress: () => void tell() } : null,
    STORE_URL ? { icon: 'star' as const, title: 'Rate StockPilot', onPress: () => void Linking.openURL(STORE_URL) } : null,
    SUPPORT_EMAIL ? { icon: 'pencil' as const, title: 'Send feedback', body: SUPPORT_EMAIL, onPress: () => void Linking.openURL(mail) } : null,
    { icon: 'spark' as const, title: 'What’s new', onPress: () => router.push('/settings/whats-new') },
    { icon: 'lock' as const, title: 'Privacy', onPress: () => router.push('/settings/privacy') },
    PRIVACY_URL ? { icon: 'list' as const, title: 'Privacy policy', onPress: () => void Linking.openURL(PRIVACY_URL) } : null,
    TERMS_URL ? { icon: 'list' as const, title: 'Terms of use', onPress: () => void Linking.openURL(TERMS_URL) } : null,
  ].filter((r) => r !== null);
  return (
    <Screen edges={[]}>
      <Sky mood="flat">
        <View style={[skyPad, { gap: Spacing.sm, paddingTop: Spacing.xl, paddingBottom: Spacing.xl }]}>
          <Text style={{ color: '#ffffff', fontFamily: DISPLAY, fontSize: 24, lineHeight: 32 }}>StockPilot</Text>
          <SkyText style={{ fontWeight: '400' }}>Know what to order, and what you really earn.</SkyText>
          <SkyText style={{ fontWeight: '400' }}>Version {version}</SkyText>
        </View>
      </Sky>
      <ListCard>
        {rows.map((r, i) => (
          <ListRow key={r.title} first={i === 0} {...r} />
        ))}
      </ListCard>
      <More label="Open-source software">
        <T kind="secondary">StockPilot is built with React Native and Expo (MIT licence), SheetJS (Apache 2.0), RevenueCat (MIT) and the B612 typeface (SIL Open Font License 1.1). Thank you to everyone who made them.</T>
      </More>
    </Screen>
  );
}
