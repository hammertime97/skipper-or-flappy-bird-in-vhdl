import { router } from 'expo-router';
import { useState } from 'react';

import { ErrorBox, Input, ListCard, ListRow, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CURRENCIES, currencyName, money } from '@/lib/format';

export default function Currency() {
  const { user, setUser } = useAuth();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<Error | null>(null);
  const cur = user?.currency ?? 'USD', q = query.trim().toLowerCase();
  // The one in use first, then the usual order.
  const list = [cur, ...CURRENCIES.filter((c) => c !== cur)].filter((c) => `${c} ${currencyName(c)}`.toLowerCase().includes(q));
  const pick = async (currency: string) => {
    try {
      setUser(await api.updateMe({ currency }));
      router.back();
    } catch (e) {
      setError(e as Error);
    }
  };
  return (
    <Screen edges={[]}>
      {error ? <ErrorBox error={error} /> : null}
      <T kind="secondary">Pick the one your sales files are in. It changes the symbol only; amounts aren’t converted.</T>
      <Input value={query} onChangeText={setQuery} placeholder="Search, e.g. euro" accessibilityLabel="Search currencies" autoCorrect={false} />
      {list.length ? (
        <ListCard>
          {list.map((c, i) => (
            <ListRow key={c} first={i === 0} title={currencyName(c)} body={c} value={c === cur ? '✓ In use' : money(1250, c)} onPress={() => void pick(c)} />
          ))}
        </ListCard>
      ) : (
        <T>No currency matches “{query.trim()}”.</T>
      )}
    </Screen>
  );
}
