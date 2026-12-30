import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { LockGate } from '@/components/lock';
import { Text } from '@/components/text';
import { Colors, DISPLAY } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { AuthProvider, useAuth } from '@/lib/auth';
import { listenForTaps } from '@/lib/notify';

void SplashScreen.preventAutoHideAsync();

/** A tapped notification opens its screen, once the app is unlocked. */
function Taps() {
  useEffect(() => listenForTaps(), []);
  return null;
}

function RootStack() {
  const { ready: signedIn, user } = useAuth();
  // A font that fails to load falls back to the phone's own: never a reason to hold the app back.
  const [fontLoaded, fontError] = useFonts({ [DISPLAY]: require('../../assets/fonts/B612_700Bold.ttf') });
  const ready = signedIn && (fontLoaded || !!fontError);
  const scheme = useColorScheme();
  const c = Colors[scheme === 'dark' ? 'dark' : 'light'];

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) {
    // The phone shows the splash screen; the web demo shows this while it loads the sample store.
    return Platform.OS === 'web' ? (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: c.background }}>
        <ActivityIndicator color={c.tint} size="large" />
        <Text style={{ color: c.textSecondary, fontSize: 16 }}>Opening StockPilot…</Text>
      </View>
    ) : null;
  }

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: c.tint, background: c.background, card: c.background, text: c.text, border: c.border },
  };

  return (
    <LockGate>
      <ThemeProvider value={theme}>
        {user ? <Taps /> : null}
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerTintColor: c.tint, headerStyle: { backgroundColor: c.background }, headerShadowVisible: false, headerTitleStyle: { color: c.text, fontFamily: DISPLAY, fontSize: 17 } }}>
          <Stack.Protected guard={!user}>
            <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={!!user}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="product/[id]" options={{ title: 'Product' }} />
            <Stack.Screen name="product/edit" options={{ title: 'Product', presentation: 'modal' }} />
            <Stack.Screen name="ai/weekly-plan" options={{ title: 'Weekly Plan' }} />
            <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
            <Stack.Screen name="settings/store" options={{ title: 'Store profile' }} />
            <Stack.Screen name="settings/currency" options={{ title: 'Currency' }} />
            <Stack.Screen name="settings/money" options={{ title: 'Goal, tax and costs' }} />
            <Stack.Screen name="settings/stock" options={{ title: 'Stock and reordering' }} />
            <Stack.Screen name="settings/suppliers" options={{ title: 'Suppliers' }} />
            <Stack.Screen name="settings/supplier" options={{ title: 'Supplier' }} />
            <Stack.Screen name="settings/appearance" options={{ title: 'Appearance' }} />
            <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
            <Stack.Screen name="settings/privacy" options={{ title: 'Privacy and lock' }} />
            <Stack.Screen name="settings/backup" options={{ title: 'Backup and restore' }} />
            <Stack.Screen name="settings/data" options={{ title: 'Export, undo and delete' }} />
            <Stack.Screen name="settings/archived" options={{ title: 'Archived products' }} />
            <Stack.Screen name="settings/help" options={{ title: 'How do I…?' }} />
            <Stack.Screen name="settings/whats-new" options={{ title: 'What’s new' }} />
            <Stack.Screen name="settings/about" options={{ title: 'About' }} />
            <Stack.Screen name="fees" options={{ title: 'Selling fees' }} />
            <Stack.Screen name="stock-counts" options={{ title: 'Stock & costs' }} />
            <Stack.Screen name="ai/product-check" options={{ title: 'Product Check' }} />
            <Stack.Screen name="calculator" options={{ title: 'Profit calculator' }} />
            <Stack.Screen name="orders" options={{ title: 'Supplier orders' }} />
            <Stack.Screen name="ai/assistant" options={{ title: 'Ask StockPilot' }} />
            <Stack.Screen name="ai/listing" options={{ title: 'Listing Writer' }} />
            <Stack.Screen name="import" options={{ title: 'Import your sales' }} />
            <Stack.Screen name="connect/index" options={{ title: 'Connected shops and sheets' }} />
            <Stack.Screen name="connect/[kind]" options={{ title: 'Connect' }} />
            <Stack.Screen name="reveal" options={{ headerShown: false, animation: 'fade' }} />
            <Stack.Screen name="paywall" options={{ title: 'StockPilot Pro', presentation: 'modal' }} />
            <Stack.Screen name="money" options={{ title: 'Money report' }} />
            <Stack.Screen name="leaks" options={{ title: 'Profit leaks' }} />
            <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
          </Stack.Protected>
        </Stack>
      </ThemeProvider>
    </LockGate>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootStack />
    </AuthProvider>
  );
}
