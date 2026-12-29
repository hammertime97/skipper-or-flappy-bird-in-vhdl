import { useState } from 'react';

import { Badge, Empty, ErrorBox, ListCard, ListRow, Loading, Screen, T } from '@/components/ui';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import type { Product } from '@/lib/types';

export default function Archived() {
  const { data, error, loading, refresh } = useApi(() => api.archivedProducts());
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState<Error | null>(null);
  const back = async (p: Product) => {
    setFailed(null);
    try {
      await api.unarchiveProduct(p.id);
      setNote(`${p.name} is back in your store.`);
      await refresh();
    } catch (e) {
      setFailed(e as Error);
    }
  };
  return (
    <Screen edges={[]} topWhen={failed ?? note}>
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={refresh} /> : null}
      {failed ? <ErrorBox error={failed} /> : null}
      {note ? <Badge text={`✓ ${note}`} tone="good" /> : null}
      {data && !data.length ? <Empty title="Nothing archived" body="Archive a product you stopped selling: open it, scroll down and tap “Archive product”. Its past sales still count." /> : null}
      {data?.length ? (
        <>
          <T kind="secondary">Tap one to bring it back, with its sales history.</T>
          <ListCard>
            {data.map((p, i) => (
              <ListRow key={p.id} first={i === 0} icon="undo" title={p.name} body={p.sku} onPress={() => void back(p)} />
            ))}
          </ListCard>
        </>
      ) : null}
    </Screen>
  );
}
