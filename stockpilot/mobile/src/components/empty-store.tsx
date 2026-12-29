import { router } from 'expo-router';

import { Button, Empty } from '@/components/ui';

/** Shown instead of "all clear" while there are no products to check. */
export function EmptyStore({ body }: { body: string }) {
  return <Empty title="No products yet" body={body} action={<Button title="Import my sales" onPress={() => router.push('/import')} />} />;
}
