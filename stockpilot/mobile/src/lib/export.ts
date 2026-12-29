/** Export a table as a spreadsheet file (CSV opens in Excel, Google Sheets and Numbers) and share it. */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { today } from './format';

type Cell = string | number | null | undefined;

function cell(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '';
  // Text from imported files could start like a formula; a leading quote keeps spreadsheets from running it.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** Writes a file and opens the share sheet (save to Files or Drive, email, WhatsApp…). In a browser it downloads. */
export async function shareFile(filename: string, content: string, mimeType: string, uti: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing files is not available on this phone.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename, UTI: uti });
}

/** The byte-order mark at the start makes Excel read accents and currency signs correctly. */
export const shareSpreadsheet = (filename: string, rows: Cell[][]) =>
  shareFile(filename, '\uFEFF' + toCsv(rows), 'text/csv', 'public.comma-separated-values-text');

/** A file name like "stockpilot-orders-2026-11-02.csv". */
export const datedName = (what: string, ext = 'csv') => `stockpilot-${what}-${today()}.${ext}`;
