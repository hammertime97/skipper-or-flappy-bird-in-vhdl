/** A sales file opened with StockPilot, or shared to it, goes straight to the import check. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  if (/^(content|file):\/\//i.test(path)) return `/import?uri=${encodeURIComponent(path)}&t=${Date.now()}`;
  if (/^[\w.-]+:\/\/expo-sharing\b/i.test(path)) return `/import?shared=1&t=${Date.now()}`;
  return path;
}
