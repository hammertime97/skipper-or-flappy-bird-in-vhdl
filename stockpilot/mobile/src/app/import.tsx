import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { File } from 'expo-file-system';
import { getSharedPayloads, clearSharedPayloads } from 'expo-sharing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Badge, Bullets, Button, Card, Chips, ErrorBox, ListCard, ListRow, Loading, Row, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rememberLink, takeOver, type PickedLink } from '@/lib/connect';
import { confirm as askFirst } from '@/lib/dialog';
import { count } from '@/lib/format';
import type { ImportGuide, ImportPreview, ImportResult, ImportSheet } from '@/lib/types';

type Step = 'pick' | 'guide' | 'preview' | 'done';
type Override = { kind?: string; mapping: Record<string, string | null> };
const asList = (o: Record<number, Override>) => Object.entries(o).map(([i, v]) => ({ index: Number(i), kind: v.kind, mapping: v.mapping }));

/**
 * Import wizard: choose a file (or get help finding it, or connect a shop) -> check what we read -> import.
 * A file opened or shared from another app, and a sheet from the link screen, start at the check.
 */
export default function ImportScreen() {
  const params = useLocalSearchParams<{ platform?: string; uri?: string; shared?: string; link?: string; t?: string }>();
  const [guides, setGuides] = useState<ImportGuide[] | null>(null);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [step, setStep] = useState<Step>('pick');
  const [guide, setGuide] = useState<ImportGuide | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [overrides, setOverrides] = useState<Record<number, Override>>({});
  const [link, setLink] = useState<PickedLink | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const { local, refreshUser } = useAuth();
  const [canReveal, setCanReveal] = useState(false);
  const [sampleOnReal, setSampleOnReal] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    api
      .importGuides()
      .then((g) => {
        setGuides(g.guides);
        setRoles(g.roles);
        const pre = g.guides.find((x) => x.key === params.platform);
        if (pre) {
          setGuide(pre);
          setStep('guide');
        }
      })
      .catch((e) => setError(e));
  }, [params.platform]);

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e : new Error(String(e)));
    } finally {
      setBusy(null);
    }
  }, []);

  const openFile = useCallback(async (f: { uri: string; name: string; mimeType?: string; file?: Blob }) => {
    setSampleOnReal(false);
    setLink(null);
    setPreview(await api.uploadFile(f));
    setOverrides({});
    setStep('preview');
  }, []);

  // Another app opened a file with StockPilot, or shared one to it.
  const arrival = params.uri || params.shared || params.link ? `${params.uri ?? ''}|${params.t ?? ''}|${params.link ?? ''}` : '';
  const seen = useRef('');
  useEffect(() => {
    if (!arrival || seen.current === arrival) return;
    seen.current = arrival;
    void run('file', async () => {
      if (params.link) {
        const l = takeOver();
        if (!l) return;
        setLink(l);
        setSampleOnReal(false);
        setOverrides({});
        setPreview(l.preview);
        setStep('preview');
        return;
      }
      let uri = params.uri;
      if (params.shared) {
        uri = getSharedPayloads().find((p) => /^(content|file):/.test(p.value))?.value;
        clearSharedPayloads();
      }
      if (!uri) throw new ApiError('We couldn’t open that file. Save it to your phone first, then choose it here.', 400);
      let name = 'Opened file';
      try {
        const own = Platform.OS === 'web' ? '' : decodeURIComponent(new File(uri).name);
        if (/\.\w{2,5}$/.test(own)) name = own;
      } catch {
        // Not every app gives its files a name.
      }
      try {
        await openFile({ uri, name });
      } catch (e) {
        throw e instanceof ApiError ? e : new ApiError('We couldn’t open that file. Save it to your phone first, then choose it here.', 400);
      }
    });
  }, [arrival, params.link, params.shared, params.uri, run, openFile]);

  const pickFile = () =>
    run('file', async () => {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'text/tab-separated-values',
          'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets[0]) return;
      const f = res.assets[0];
      await openFile({ uri: f.uri, name: f.name, mimeType: f.mimeType, file: f.file });
    });

  const trySample = () =>
    run('sample', async () => {
      const p = await api.trySample(guide?.key ?? 'spreadsheet');
      setLink(null);
      setPreview(p);
      setSampleOnReal(!p.replaces_demo && (await api.products()).length > 0);
      setOverrides({});
      setStep('preview');
    });

  const importNow = () =>
    run('confirm', async () => {
      if (!preview) return;
      const first = !!preview.replaces_demo || (await api.dashboard()).kpis['30d'].revenue === 0;
      const sheets = asList(overrides);
      const done = await api.confirmImport(preview.job_id, sheets, link?.id);
      if (link) await rememberLink(link.id, link.url, link.name, sheets);
      await refreshUser();
      setResult(done);
      setStep('done');
      const sales = preview.sheets.some((sh, i) => (overrides[i]?.kind ?? sh.kind) === 'orders');
      setCanReveal(local && sales);
      // The first sales in: show what they say before anything else. This page waits underneath.
      if (local && sales && first) router.push('/reveal');
    });

  // Made-up sales mixed into a real store would spoil its numbers.
  const confirm = () => {
    if (!sampleOnReal) return void importNow();
    askFirst({ title: 'Add made-up sales to your store?', body: 'This is a sample file. Its products and sales get mixed in with yours.', action: 'Add them', onYes: () => void importNow() });
  };

  const change = (i: number, o: Override) => {
    const next = { ...overrides, [i]: o };
    setOverrides(next);
    // Show at once what the file says with these columns.
    if (local && preview) void run('columns', async () => setPreview(await api.previewImport(preview.job_id, asList(next))));
  };

  if ((!guides && !error) || (busy === 'file' && step === 'pick')) return <Loading />;

  return (
    <Screen edges={[]}>
      {error ? <ErrorBox error={error} /> : null}

      {step === 'pick' && guides ? (
        <>
          <View style={{ gap: 4 }}>
            <T kind="title">Bring in your sales</T>
            <T kind="secondary">Any CSV or Excel file with your sales or stock works. We recognise where it’s from.</T>
          </View>
          <Button title="Choose a file" onPress={pickFile} />
          {local ? (
            <Section title="Or connect it once">
              <ListCard>
                <ListRow first icon="list" title="Google Sheet or file link" body="Your own sheet, read again by itself" onPress={() => router.push('/connect/link')} />
                <ListRow icon="store" title="Shopify" body="New orders and stock come in by themselves" onPress={() => router.push('/connect/shopify')} />
                <ListRow icon="store" title="WooCommerce" body="New orders and stock come in by themselves" onPress={() => router.push('/connect/woocommerce')} />
              </ListCard>
            </Section>
          ) : null}
          <Section title="Where do I get the file?">
            <ListCard>
              {guides.map((g, i) => (
                <ListRow
                  key={g.key}
                  first={i === 0}
                  title={g.name}
                  body={g.what}
                  onPress={() => {
                    setGuide(g);
                    setStep('guide');
                  }}
                />
              ))}
            </ListCard>
          </Section>
          <T kind="muted">Sell in more than one place? Do them one after the other; it all adds up.</T>
        </>
      ) : null}

      {step === 'guide' && guide ? (
        <>
          <View style={{ gap: 4 }}>
            <T kind="title">{guide.key === 'spreadsheet' ? 'Get your file ready' : `Get your ${guide.name} file`}</T>
            <T kind="secondary">{guide.file_hint}</T>
          </View>
          <Card style={{ gap: Spacing.md }}>
            {guide.steps.map((s, i) => (
              <Row key={i} style={{ alignItems: 'flex-start' }}>
                <StepNumber n={i + 1} />
                <T style={{ flex: 1 }}>{s}</T>
              </Row>
            ))}
          </Card>
          <Card style={{ gap: Spacing.xs }}>
            <T kind="label">Tip</T>
            <T kind="secondary">{guide.tip}</T>
            <T kind="secondary">{guide.stock_tip}</T>
            <T kind="secondary">
              File on a computer? Email it to yourself or save it to Google Drive. On your phone, open it with StockPilot or pick it here.
            </T>
          </Card>
          <Button title="I have my file: choose it" onPress={pickFile} loading={busy === 'file'} />
          <Button title={`No file yet? Try a sample ${guide.key === 'spreadsheet' ? 'Excel' : guide.name} file`} kind="secondary" onPress={trySample} loading={busy === 'sample'} />
          <T kind="muted">The sample is made up. Use it to see how this works.</T>
          <Button title="Back" kind="secondary" onPress={() => setStep('pick')} />
        </>
      ) : null}

      {step === 'preview' && preview ? (
        <>
          <View style={{ gap: 4 }}>
            <T kind="title">Check what we found</T>
            <T kind="secondary">Nothing is saved until you tap Import.</T>
          </View>
          {preview.replaces_demo && !preview.sheets.every((sh) => sh.missing.length) ? (
            <Card>
              <T kind="secondary">This replaces the demo store, so made-up and real numbers never mix.</T>
            </Card>
          ) : null}
          {preview.sheets.map((sh, i) => (
            <SheetCard
              key={i}
              sheet={sh}
              roles={roles}
              canChange={local}
              override={overrides[i]}
              onChange={(o) => change(i, o)}
            />
          ))}
          <Button
            title="Looks right: import"
            onPress={confirm}
            loading={busy === 'confirm' || busy === 'columns'}
            disabled={!preview.sheets.some((sh, i) => sh.ready || isFixed(sh, overrides[i], roles))}
          />
          <Button title="Choose a different file" kind="secondary" onPress={() => setStep(guide ? 'guide' : 'pick')} />
        </>
      ) : null}

      {step === 'done' && result ? (
        <>
          <T kind="title">{link ? 'Your sheet is linked' : 'Your file is in'}</T>
          <Card>
            <Bullets items={link ? [...result.summary, 'From now on StockPilot reads this sheet again when you open the app.'] : result.summary} />
          </Card>
          {canReveal ? <Button title="See what we found" kind="secondary" onPress={() => router.push('/reveal')} /> : null}
          {result.needs_stock.length ? (
            <Card style={{ gap: Spacing.sm }}>
              <T style={{ fontWeight: '700' }}>Next: how many do you have?</T>
              <T kind="secondary">
                Type the stock for {count(result.needs_stock.length, 'product')} and we tell you what to reorder and when. Dropshipping? Use your supplier&apos;s stock, or skip this.
              </T>
              <Button title="Add stock counts" onPress={() => router.replace('/stock-counts')} />
            </Card>
          ) : null}
          {result.needs_cost.length ? (
            <Card style={{ gap: Spacing.sm }}>
              <T style={{ fontWeight: '700' }}>Then: what do you pay per item?</T>
              <T kind="secondary">Add the cost for {count(result.needs_cost.length, 'product')} so your profit is right.</T>
              <Button title="Add costs" kind="secondary" onPress={() => router.replace({ pathname: '/stock-counts', params: { tab: 'cost' } })} />
            </Card>
          ) : null}
          <Button title="See my dashboard" kind={result.needs_stock.length ? 'secondary' : 'primary'} onPress={() => router.navigate('/')} />
          <Button title="Upload another file" kind="secondary" onPress={() => setStep('pick')} />
        </>
      ) : null}
    </Screen>
  );
}

const KINDS = [
  { value: 'orders', label: 'List of sales' },
  { value: 'stock', label: 'Stock list' },
];
/** What the seller can point at another column, most important first. */
const FIELDS: Record<ImportSheet['kind'], string[]> = {
  orders: ['date', 'name', 'quantity', 'unit_price', 'line_total', 'sku', 'order_id', 'status', 'channel', 'cost'],
  stock: ['name', 'stock', 'cost', 'unit_price', 'sku', 'supplier', 'category', 'lead_time_days'],
};

function isFixed(sh: ImportSheet, o: Override | undefined, roles: Record<string, string>) {
  if (!o) return false;
  const labelToRole = Object.fromEntries(Object.entries(roles).map(([k, v]) => [v, k]));
  return sh.missing.every((label) => o.mapping[labelToRole[label]]);
}

function StepNumber({ n }: { n: number }) {
  const c = useTheme();
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ color: c.tintText, fontWeight: '800', fontSize: 13 }}>{n}</T>
    </View>
  );
}

function SheetCard({
  sheet,
  roles,
  override,
  canChange,
  onChange,
}: {
  sheet: ImportSheet;
  roles: Record<string, string>;
  override?: Override;
  /** The seller can point any field at another column, and see the result straight away. */
  canChange: boolean;
  onChange: (o: Override) => void;
}) {
  const c = useTheme();
  const [changing, setChanging] = useState(false);
  const reads = Object.fromEntries(sheet.reads.map((r) => [r.role, r.column]));
  const labelToRole = Object.fromEntries(Object.entries(roles).map(([k, v]) => [v, k]));
  const o: Override = override ?? { mapping: {} };
  const columns = [...new Set(sheet.columns.filter(Boolean))];
  return (
    <Card style={{ gap: Spacing.sm }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <Badge text={sheet.platform === 'spreadsheet' ? 'Spreadsheet' : sheet.platform_name} tone="tint" />
        <Badge text={sheet.kind === 'orders' ? 'Sales' : 'Stock list'} />
        {sheet.sheet ? <Badge text={`Tab: ${sheet.sheet}`} /> : null}
        {sheet.ai_mapped ? <Badge text="Columns read by AI" /> : null}
      </Row>
      <T style={{ fontWeight: '700' }}>{sheet.headline}</T>
      {sheet.notes.length ? <Bullets items={sheet.notes} /> : null}
      {sheet.reads.length ? (
        <View style={{ gap: 2 }}>
          <T kind="label">We read</T>
          {sheet.reads.map((r) => (
            <T key={r.role} kind="secondary">
              {r.label} ← “{r.column}”
            </T>
          ))}
        </View>
      ) : null}
      {sheet.examples.length ? (
        <View style={{ gap: 2 }}>
          <T kind="label">First rows</T>
          {sheet.examples.map((e, i) => (
            <T key={i} kind="muted" numberOfLines={1}>
              {Object.values(e)
                .filter((v) => v !== null && v !== '')
                .join(' · ')}
            </T>
          ))}
        </View>
      ) : null}
      {sheet.missing.length ? (
        <View style={{ gap: Spacing.sm }}>
          <T style={{ fontWeight: '700' }}>Help us with {sheet.missing.length === 1 ? 'one column' : 'a few columns'}</T>
          {sheet.platform === 'spreadsheet' ? (
            <View style={{ gap: 4 }}>
              <T kind="label">This sheet is a…</T>
              <Chips
                value={o.kind ?? sheet.kind}
                onChange={(kind) => onChange({ ...o, kind })}
                options={KINDS}
              />
            </View>
          ) : null}
          {sheet.missing.map((label) => {
            const role = labelToRole[label];
            return (
              <View key={label} style={{ gap: 4 }}>
                <T kind="label">Which column is “{label}”?</T>
                <Chips
                  value={o.mapping[role] ?? ''}
                  onChange={(col) => onChange({ ...o, mapping: { ...o.mapping, [role]: col } })}
                  options={columns.map((col) => ({ value: col, label: col }))}
                />
              </View>
            );
          })}
        </View>
      ) : canChange ? (
        <View style={{ gap: Spacing.md }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: changing }} onPress={() => setChanging(!changing)} hitSlop={8}>
            <T style={{ color: c.tint, fontWeight: '700' }}>{changing ? 'Done' : 'Something wrong? Change the columns'}</T>
          </Pressable>
          {changing ? (
            <>
              {sheet.platform === 'spreadsheet' ? (
                <Chips value={o.kind ?? sheet.kind} onChange={(kind) => onChange({ kind, mapping: {} })} options={KINDS} />
              ) : null}
              {FIELDS[sheet.kind].map((role) => (
                <View key={role} style={{ gap: 4 }}>
                  <T kind="label">{roles[role]}</T>
                  <Chips
                    value={reads[role] ?? ''}
                    onChange={(col) => onChange({ ...o, mapping: { ...o.mapping, [role]: col || null } })}
                    options={[{ value: '', label: 'Not in this file' }, ...columns.map((col) => ({ value: col, label: col }))]}
                  />
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
