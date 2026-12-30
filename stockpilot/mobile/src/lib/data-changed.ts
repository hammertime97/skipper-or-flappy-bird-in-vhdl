/** New numbers came in behind the screen's back (a connected shop): the screen in view loads them. */
const listeners = new Set<() => void>();

export function dataChanged() {
  for (const f of listeners) f();
}

export function onDataChanged(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
