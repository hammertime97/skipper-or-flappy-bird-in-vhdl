import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Platform } from 'react-native';

import { Hint } from '@/components/setting-rows';
import { Badge, Button, Card, ErrorBox, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { startOver } from '@/lib/connect';
import { confirm } from '@/lib/dialog';
import { datedName, shareFile } from '@/lib/export';
import { ago, count } from '@/lib/format';
import { setPrefs, usePrefs } from '@/lib/prefs';

export default function BackupSettings() {
  const { setUser } = useAuth();
  const { lastBackup } = usePrefs();
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const run = async (fn: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    setError(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setError(e as Error);
    } finally {
      setWorking(false);
    }
  };
  const backUp = () =>
    run(async () => {
      await shareFile(datedName('backup', 'json'), await api.backup(), 'application/json', 'public.json');
      setPrefs({ lastBackup: Date.now() });
    });
  const restore = () =>
    run(async () => {
      const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
      const f = res.canceled ? null : res.assets[0];
      if (!f) return;
      const raw = f.file ? await f.file.text() : await new File(f.uri).text();
      confirm({
        title: 'Restore this backup?',
        body: 'It replaces everything in the app now with what’s in the file.',
        action: 'Restore',
        onYes: () =>
          void run(async () => {
            const r = await api.restore(raw);
            await startOver();
            setUser(await api.me());
            setNote(`Restored ${count(r.products, 'product')} and ${count(r.sales, 'sale')}.`);
          }),
      });
    });

  return (
    <Screen edges={[]} topWhen={error ?? note}>
      {error ? <ErrorBox error={error} /> : null}
      {note ? <Badge text={`✓ ${note}`} tone="good" /> : null}
      <Hint icon="save">
        {`Your data lives only ${Platform.OS === 'web' ? 'in this browser' : 'on this phone'}. If it’s lost, only a backup brings it back.`}
      </Hint>
      <Card style={{ gap: Spacing.md }}>
        <T kind="heading">{lastBackup ? `Last backup: ${ago(new Date(lastBackup).toISOString())}` : 'No backup yet'}</T>
        <T kind="secondary">One file with your products, sales, orders, costs and store settings. Send it to yourself, or keep it in Drive or iCloud.</T>
        <Button title="Save a backup" onPress={backUp} disabled={working} />
      </Card>
      <Card style={{ gap: Spacing.md }}>
        <T kind="heading">New phone, or lost data?</T>
        <T kind="secondary">Pick your backup file, and your store is back as it was.</T>
        <Button title="Restore" kind="secondary" onPress={restore} disabled={working} />
      </Card>
    </Screen>
  );
}
