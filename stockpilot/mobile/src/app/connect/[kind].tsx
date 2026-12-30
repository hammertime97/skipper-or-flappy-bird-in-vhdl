import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Bullets, Button, Card, ErrorBox, Input, More, Row, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { canConnect, connectShop, handOver, type Kind, KIND_NAME, newId, openLink } from '@/lib/connect';
import { SCOPES } from '@/lib/connect/shopify';
import { count } from '@/lib/format';
import type { SyncResult } from '@/lib/types';

const HOW: Record<Kind, { title: string; steps: string[]; safe: string }> = {
  link: {
    title: 'Link a sheet',
    steps: [
      'In Google Sheets, open the sheet with your sales and tap Share.',
      'Under General access, choose “Anyone with the link”, as Viewer.',
      'Tap Copy link, and paste it here.',
    ],
    safe: 'Anyone who has the link can see that sheet, so keep customer names out of it. Links to a CSV or Excel file on Dropbox, Google Drive or your own site work too.',
  },
  shopify: {
    title: 'Connect Shopify',
    steps: [
      'On a computer, go to dev.shopify.com and sign in with your store’s account.',
      'Click Create app and name it StockPilot.',
      'Under Access scopes, paste the text from the button below. Then click Release.',
      'On the app’s Home page, click Install app and pick your store.',
      'Open the app’s Settings. Copy the Client ID and secret into the boxes here.',
    ],
    safe: 'StockPilot can only read orders, products and stock. It can’t change your store and never asks for customer details. The key stays on this phone.',
  },
  woocommerce: {
    title: 'Connect WooCommerce',
    steps: [
      'In WordPress, open WooCommerce → Settings → Advanced → REST API.',
      'Tap Add key. Description: StockPilot. Permissions: Read.',
      'Tap Generate API key, and copy both parts into the boxes here.',
    ],
    safe: 'A Read key can’t change anything in your shop. StockPilot never asks for customer details, and the key stays on this phone.',
  },
};

/** Three short forms with the clicks to get what goes in them. */
export default function Connect() {
  const params = useLocalSearchParams<{ kind: string; url?: string }>();
  const kind: Kind = params.kind === 'shopify' || params.kind === 'woocommerce' ? params.kind : 'link';
  const how = HOW[kind];
  const { refreshUser } = useAuth();
  const [url, setUrl] = useState(params.url ?? '');
  const [shop, setShop] = useState('');
  const [key, setKey] = useState('');
  const [secret, setSecret] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    setRead(0);
    try {
      if (kind === 'link') {
        const f = await openLink(url), data = f.data;
        const preview = await api.uploadFile({ uri: '', name: f.name, file: { arrayBuffer: async () => data } as Blob });
        handOver({ id: newId(), url: url.trim(), name: f.name, preview });
        router.replace({ pathname: '/import', params: { link: '1', t: String(Date.now()) } });
        return;
      }
      const first = (await api.dashboard()).demo || (await api.dashboard()).kpis['30d'].revenue === 0;
      const done = await connectShop(kind === 'shopify' ? { shopify: { shop, clientId: key, secret } } : { woo: { url: shop, key, secret } }, setRead);
      await refreshUser();
      setResult(done.result);
      if (first && done.result.sales) router.push('/reveal');
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };

  const steps = (
    <Card style={{ gap: Spacing.md }}>
      {how.steps.map((s, i) => (
        <Row key={i} style={{ alignItems: 'flex-start' }}>
          <Num n={i + 1} />
          <T style={{ flex: 1 }}>{s}</T>
        </Row>
      ))}
      {kind === 'shopify' ? (
        <Button
          title={copied ? 'Copied ✓' : 'Copy the access scopes'}
          kind="secondary"
          onPress={async () => {
            await Clipboard.setStringAsync(SCOPES);
            setCopied(true);
          }}
        />
      ) : null}
      {kind === 'shopify' ? <T kind="muted">{SCOPES}</T> : null}
    </Card>
  );

  if (result) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: KIND_NAME[kind] }} />
        <T kind="title">You’re connected</T>
        <Card>
          <Bullets
            items={[
              `${count(result.sales, 'sale')} and ${count(result.products, 'product')} are in.`,
              'StockPilot looks for new ones when you open the app.',
              ...(result.cleared ? ['The demo store is gone: from here it’s your own numbers.'] : []),
              ...(result.currency ? [`Your shop sells in ${result.currency}. Switch StockPilot to it in Settings → Store profile.`] : []),
            ]}
          />
        </Card>
        <Button title="See my dashboard" onPress={() => router.navigate('/')} />
        <Button title="Add what I pay per product" kind="secondary" onPress={() => router.replace({ pathname: '/stock-counts', params: { tab: 'cost' } })} />
      </Screen>
    );
  }

  const ready = kind === 'link' ? url.trim().length > 8 : !!shop.trim() && !!secret.trim();
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: KIND_NAME[kind] }} />
      <T kind="title">{how.title}</T>
      {!canConnect ? (
        <Card style={{ gap: Spacing.sm }}>
          <T style={{ fontWeight: '700' }}>This works in the phone app</T>
          <T kind="secondary">A web page isn’t allowed to read your shop or sheet. Here in the demo you can try a file.</T>
          <Button title="Choose a file" onPress={() => router.replace('/import')} />
        </Card>
      ) : null}
      {steps}
      {error ? <ErrorBox error={error} /> : null}
      <Card style={{ gap: Spacing.md }}>
        {kind === 'link' ? (
          <Input label="Link" value={url} onChangeText={setUrl} placeholder="https://docs.google.com/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        ) : (
          <>
            <Input label="Shop address" value={shop} onChangeText={setShop} placeholder={kind === 'shopify' ? 'my-shop.myshopify.com' : 'myshop.com'} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <Input label={kind === 'shopify' ? 'Client ID' : 'Consumer key'} value={key} onChangeText={setKey} placeholder={kind === 'shopify' ? '' : 'ck_…'} autoCapitalize="none" autoCorrect={false} />
            <Input label={kind === 'shopify' ? 'Client secret' : 'Consumer secret'} value={secret} onChangeText={setSecret} placeholder={kind === 'shopify' ? '' : 'cs_…'} autoCapitalize="none" autoCorrect={false} secureTextEntry />
          </>
        )}
        <Button title={busy && read ? `Reading… ${count(read, 'order')}` : kind === 'link' ? 'Read my sheet' : 'Connect'} loading={busy && !read} disabled={busy || !ready || !canConnect} onPress={go} />
        {busy && kind !== 'link' ? <T kind="muted">The first time can take a few minutes for a big shop. Keep the app open.</T> : null}
      </Card>
      <T kind="muted">{how.safe}</T>
      {kind === 'shopify' ? (
        <More label="I already have an access token">
          <T kind="secondary">Older custom apps gave you a token that starts with shpat_. Paste it as the client secret and leave the Client ID empty.</T>
        </More>
      ) : null}
    </Screen>
  );
}

function Num({ n }: { n: number }) {
  const c = useTheme();
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ color: c.tintText, fontWeight: '800', fontSize: 13 }}>{n}</T>
    </View>
  );
}
