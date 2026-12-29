import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { ErrorBox, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { datedName, shareSpreadsheet } from '@/lib/export';

type Cell = string | number | null | undefined;

/** Pro: export a table to a spreadsheet. Free users are shown what Pro includes instead. */
export function ExportButton({ what, rows, title = 'Export to spreadsheet' }: { what: string; rows: () => Cell[][]; title?: string }) {
  const { user } = useAuth();
  const c = useTheme();
  const pro = user?.billing.plan === 'pro';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const run = async () => {
    if (!pro) {
      router.push('/paywall');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await shareSpreadsheet(datedName(what), rows());
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Pressable accessibilityRole="button" onPress={run} disabled={busy} hitSlop={8} style={({ pressed }) => [{ alignSelf: 'center', padding: Spacing.sm }, (pressed || busy) && { opacity: 0.5 }]}>
        <T style={{ color: c.tint, fontWeight: '700' }}>{pro ? title : `${title} (Pro)`}</T>
      </Pressable>
      {error ? <ErrorBox error={error} /> : null}
    </>
  );
}
