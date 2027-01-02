/**
 * Reads a shop's sales export without asking the seller which column is which.
 * Handles comma, semicolon and tab files, quoted cells, decimal commas and both day/month orders.
 */

/** Headings that mean the same thing in different shops' exports, lower case with only letters and digits. */
const HEADINGS = {
  date: ['date', 'saledate', 'orderdate', 'purchasedate', 'createdat', 'createdtime', 'paidon', 'datum', 'fecha'],
  product: ['product', 'productname', 'item', 'itemname', 'itemtitle', 'title', 'lineitemname', 'name', 'produkt', 'producto'],
  quantity: ['quantity', 'qty', 'units', 'quantitypurchased', 'lineitemquantity', 'menge', 'cantidad'],
  price: ['price', 'unitprice', 'soldfor', 'itemprice', 'lineitemprice', 'skuunitoriginalprice', 'preis', 'precio'],
  status: ['status', 'orderstatus', 'financialstatus'],
  order: ['order', 'orderid', 'ordernumber', 'amazonorderid'],
};
const DAY = 86_400_000;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const plain = (s) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

/** The separator that splits the first lines into the most columns, the same number on each line. */
export function findSeparator(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = { separator: ',', score: 0 };
  for (const separator of [',', ';', '\t']) {
    const counts = lines.map((l) => l.split(separator).length - 1);
    const agree = counts.filter((n) => n === counts[0]).length;
    const score = counts[0] * agree;
    if (score > best.score) best = { separator, score };
  }
  return best.separator;
}

/** CSV text to rows of cells. Quotes may hold separators, line breaks and doubled quotes. */
export function parseCsv(text, separator = findSeparator(text)) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === separator) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

/** "1.234,50", "1,234.50", "$12" and "(5)" to numbers; null when there is no number. */
export function parseNumber(value, decimalComma = false) {
  let s = String(value ?? '').replace(/[^\d.,()-]/g, '');
  if (!/\d/.test(s)) return null;
  const negative = s.startsWith('-') || /^\(.*\)$/.test(s);
  s = s.replace(/[()-]/g, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  const decimalIsComma = comma > -1 && (dot > -1 ? comma > dot : decimalComma || !/,\d{3}$/.test(s));
  s = decimalIsComma ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

/** A date at midnight UTC in milliseconds, or null. Dates that don't exist (31 Feb) are null too. */
export function parseDate(value, dayFirst = false) {
  const s = String(value ?? '').trim();
  const make = (y, m, d) => {
    if (y < 100) y += 2000;
    const t = Date.UTC(y, m - 1, d), back = new Date(t);
    return back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? t : null;
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) return dayFirst ? make(+m[3], +m[2], +m[1]) : make(+m[3], +m[1], +m[2]);
  m = s.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{2,4})/i);
  if (m) return make(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = s.match(/^([a-z]{3})[a-z]*[ -](\d{1,2})(?:,? |-)(\d{2,4})/i);
  if (m) return make(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  return null;
}

/** 03/04 is ambiguous on its own, but a column usually gives it away: pick the order that reads more rows. */
export function isDayFirst(values) {
  const read = (dayFirst) => values.filter((v) => parseDate(v, dayFirst) !== null).length;
  return read(true) > read(false);
}

/**
 * A sales file to clean sales, plus what was left out, so the seller can trust the result.
 * @returns {{sales: {date: number, product: string, quantity: number, price: number}[], columns: Record<string, string>, skipped: {cancelled: number, unreadable: number}}}
 */
export function readSales(text, today = Date.now()) {
  const rows = parseCsv(text.replace(/^\ufeff/, ''));
  const roles = (row) => {
    const found = {};
    const names = row.map(plain);
    for (const [role, words] of Object.entries(HEADINGS)) {
      const word = words.find((w) => names.includes(w));
      if (word) found[role] = names.indexOf(word);
    }
    return found;
  };
  // Some exports put a title or a blank line above the headings.
  const head = rows.slice(0, 10).findIndex((r) => { const f = roles(r); return 'date' in f && 'product' in f; });
  if (head < 0) throw new Error('This file needs at least a date column and a product column.');
  const at = roles(rows[head]), body = rows.slice(head + 1);
  const cell = (r, role) => (role in at ? r[at[role]] ?? '' : '');

  const dayFirst = isDayFirst(body.map((r) => cell(r, 'date')));
  const decimalComma = body.some((r) => /,\d{1,2}$/.test(cell(r, 'price')));
  const sales = [], skipped = { cancelled: 0, unreadable: 0 };
  let above = { date: '', status: '' };
  for (const r of body) {
    // Shopify writes an order's date and status only on its first line.
    if (cell(r, 'date')) above = { date: cell(r, 'date'), status: cell(r, 'status') };
    const date = parseDate(above.date, dayFirst), product = cell(r, 'product');
    const quantity = 'quantity' in at ? parseNumber(cell(r, 'quantity')) : 1;
    const price = parseNumber(cell(r, 'price'), decimalComma) ?? 0;
    if (/cancel|refund|void|unpaid/i.test(cell(r, 'status') || above.status) || quantity < 0) skipped.cancelled++;
    else if (date === null || date > today + DAY || !product || !quantity) skipped.unreadable++;
    else sales.push({ date, product, quantity, price });
  }
  if (!sales.length) throw new Error('No sales could be read from this file.');
  return { sales, columns: Object.fromEntries(Object.entries(at).map(([role, i]) => [role, rows[head][i]])), skipped };
}
