/* StockPilot engine for the browser preview: a line-by-line port of the backend's
 * importer.py, services_import.py, forecasting.py, fees.py and services.py.
 * Tables (column names, platform fingerprints, guides, fees) come from the backend as CFG.
 * Only here, not in the backend: old Excel, OpenDocument and zip files, sheets with a month in each column,
 * several products in one cell (tidy), and working out columns that have no usable heading (inferColumns). */
(function (root) {
  'use strict';
  const CFG = root.ENGINE_CONFIG;
  const DAY = 86400000;

  // ------------------------------------------------------------------ importer
  const stripAccents = (s) => { try { return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''); } catch { return s; } };
  const norm = (h) => stripAccents(String(h ?? '').toLowerCase()).replace(/[^a-z0-9]/g, '');
  const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
  const MAX_ROWS = 250000, MAX_QTY_PER_LINE = 100000, MAX_UNIT_PRICE = 1000000;
  const TOO_MANY_ROWS = `This file has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Download a shorter date range (for example the last 12 months) and upload that.`;
  const KNOWN = new Set(Object.values(CFG.role_synonyms).flat());
  const SKIP_STATUS = /cancel|refund|return|void|fail|declin|unpaid|pending payment/i;
  const MONTH_FIRST = new Set(['etsy', 'amazon', 'tiktok', 'shopify']);

  class ImportProblem extends Error {}

  function sniffDelimiter(sample) {
    const lines = sample.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
    let best = ',', bestScore = -1;
    for (const d of [',', '\t', ';', '|']) {
      const counts = lines.map((l) => l.split(d).length - 1);
      if (!counts.length) continue;
      const freq = {};
      for (const c of counts) freq[c] = (freq[c] || 0) + 1;
      let common = 0, cnt = 0;
      for (const [k, v] of Object.entries(freq)) if (v > cnt || (v === cnt && +k > common)) { common = +k; cnt = v; }
      const score = common ? common * cnt : 0;
      if (score > bestScore) { best = d; bestScore = score; }
    }
    return best;
  }

  function parseCsv(text, delim) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c));
  }

  // Words that make a heading mean something else ("Shipping price", "Customer name", "Last updated").
  const NOT_LOOSE = /ship|tax|discount|fee|customer|buyer|client|billing|refund|phone|email|address|currency|status|updat|expir|deliver|due|birth|total|number|user|store|shop/;
  const LOOSE_ROLES = ['date', 'name', 'quantity', 'unit_price', 'stock'];
  const looseMatch = (h, syn, any) => syn.length >= 4 && (h.startsWith(syn) || (any && h.includes(syn) && !NOT_LOOSE.test(h)));

  function rowHits(r) { return r.reduce((n, c) => n + (KNOWN.has(norm(c)) ? 1 : 0), 0); }
  function headerScore(rows) { return rows.length ? Math.max(...rows.slice(0, 15).map(rowHits)) : -1; }

  // ------------------------------------------------------------------ text decoding
  // Browsers have TextDecoder; phone JavaScript engines may lack it or ignore `fatal`, so these work without it.
  let nativeUtf8 = null;
  function strictNativeUtf8() {
    if (nativeUtf8 !== null) return nativeUtf8;
    nativeUtf8 = false;
    try {
      const d = new TextDecoder('utf-8', { fatal: true });
      try { d.decode(new Uint8Array([0xff])); } catch { nativeUtf8 = d; } // only trust it if it really rejects bad bytes
    } catch { /* no TextDecoder */ }
    return nativeUtf8;
  }
  const fromCodes = (codes) => { let out = ''; for (let i = 0; i < codes.length; i += 8192) out += String.fromCharCode.apply(null, codes.slice(i, i + 8192)); return out; };
  function decodeUtf8Strict(bytes) {
    const native = strictNativeUtf8();
    if (native) return native.decode(bytes);
    const codes = [];
    for (let i = 0; i < bytes.length;) {
      const b = bytes[i];
      let cp, n;
      if (b < 0x80) { cp = b; n = 0; } else if (b >= 0xc2 && b < 0xe0) { cp = b & 0x1f; n = 1; } else if (b >= 0xe0 && b < 0xf0) { cp = b & 0x0f; n = 2; } else if (b >= 0xf0 && b < 0xf5) { cp = b & 0x07; n = 3; } else throw new Error('bad utf-8');
      if (i + n >= bytes.length && n) throw new Error('bad utf-8');
      for (let k = 1; k <= n; k++) { const c = bytes[i + k]; if ((c & 0xc0) !== 0x80) throw new Error('bad utf-8'); cp = (cp << 6) | (c & 0x3f); }
      if ((n === 2 && (cp < 0x800 || (cp >= 0xd800 && cp < 0xe000))) || (n === 3 && (cp < 0x10000 || cp > 0x10ffff))) throw new Error('bad utf-8');
      if (cp > 0xffff) { cp -= 0x10000; codes.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); } else codes.push(cp);
      i += n + 1;
    }
    return fromCodes(codes);
  }
  const CP1252 = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x2c6, 0x89: 0x2030, 0x8a: 0x160, 0x8b: 0x2039, 0x8c: 0x152, 0x8e: 0x17d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x2dc, 0x99: 0x2122, 0x9a: 0x161, 0x9b: 0x203a, 0x9c: 0x153, 0x9e: 0x17e, 0x9f: 0x178 };
  function decodeCp1252(bytes) { const codes = new Array(bytes.length); for (let i = 0; i < bytes.length; i++) codes[i] = CP1252[bytes[i]] || bytes[i]; return fromCodes(codes); }
  function decodeUtf16(bytes, little) { const codes = []; for (let i = 2; i + 1 < bytes.length; i += 2) codes.push(little ? bytes[i] | (bytes[i + 1] << 8) : (bytes[i] << 8) | bytes[i + 1]); return fromCodes(codes); }

  const text4 = (bytes) => String.fromCharCode.apply(null, bytes.subarray(0, 400)).replace(/^\u00ef\u00bb\u00bf/, '').trimStart().toLowerCase();

  /** name + ArrayBuffer -> [{sheet, rows}], ready for analyse. */
  function readTables(name, buf) {
    return readSheets(name, buf).map(({ sheet, rows }) => ({ sheet, rows: tidy(rows) }));
  }

  function readSheets(name, buf, inZip) {
    const lower = (name || '').toLowerCase();
    const bytes = new Uint8Array(buf);
    if (!bytes.length) throw new ImportProblem('The file is empty.');
    const start = text4(bytes);
    if (start.startsWith('%pdf') || lower.endsWith('.pdf')) throw new ImportProblem("This is a PDF, and we can't read sales from those. Download the CSV or Excel version instead.");
    const packed = bytes[0] === 0x50 && bytes[1] === 0x4b, oldExcel = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    if (packed || oldExcel || start.startsWith('<')) {
      if (!root.XLSX) throw new ImportProblem("Excel files can't be read here right now. Save it as CSV and try again.");
      if (packed && !inZip) {
        const inside = unzip(bytes);
        if (inside) return inside;
      }
      return readExcel(bytes, /^<(!doctype html|html|table|meta|head)/.test(start));
    }
    let text;
    if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) text = decodeUtf16(bytes, bytes[0] === 0xff);
    else if (bytes.subarray(0, 4096).includes(0)) throw new ImportProblem("This doesn't look like a sales or stock file. Please upload the CSV, TXT or Excel file you downloaded.");
    else {
      try { text = decodeUtf8Strict(bytes); }
      catch { text = decodeCp1252(bytes); } // Excel on Windows saves CSV this way
    }
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const sep = text.match(/^sep=(.)\r?\n/i);
    if (sep) text = text.slice(sep[0].length);
    const rows = parseCsv(text, sep ? sep[1] : sniffDelimiter(text.slice(0, 20000)));
    if (rows.length > MAX_ROWS) throw new ImportProblem(TOO_MANY_ROWS);
    return [{ sheet: '', rows }];
  }

  /** The tables of every file in a zip, or null when this "zip" is really a spreadsheet. */
  function unzip(bytes) {
    let c;
    try { c = root.XLSX.CFB.read(bytes, { type: 'array' }); }
    catch { return null; } // let the Excel reader say what's wrong
    const files = c.FullPaths.map((p, i) => ({ path: p.replace(/^Root Entry\//, ''), f: c.FileIndex[i] })).filter((x) => x.path && !x.path.endsWith('/'));
    if (files.some((x) => /^(\[content_types\]\.xml|mimetype|index\/|index\.zip)/i.test(x.path))) return null;
    const useful = files.filter((x) => /\.(csv|txt|tsv|xlsx?|xlsm|xlsb|ods)$/i.test(x.path) && !/(^|\/)(__macosx|\.)/i.test(x.path));
    if (!useful.length) throw new ImportProblem('This zip file has no CSV or Excel file in it. Open it and pick the sales file inside.');
    const out = [];
    for (const { path, f } of useful) {
      const file = path.split('/').pop();
      for (const t of readSheets(file, Uint8Array.from(f.content).buffer, true)) out.push({ sheet: t.sheet ? `${file}: ${t.sheet}` : file, rows: t.rows });
    }
    return out;
  }

  function readExcel(bytes, page) {
    let wb;
    try { wb = root.XLSX.read(bytes, { type: 'array', cellNF: true, cellHTML: false, cellFormula: false, raw: !!page }); }
    catch (e) {
      if (/password/i.test(String(e && e.message))) throw new ImportProblem('This Excel file is locked with a password. Save a copy without the password and pick that one.');
      throw new ImportProblem("We couldn't open this Excel file. Try saving it again as .xlsx or CSV.");
    }
    const from1904 = wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904 ? 1462 : 0;
    const all = wb.SheetNames.map((sheet) => ({ sheet, rows: sheetRows(wb.Sheets[sheet], from1904) }));
    if (all.some((s) => s.rows.length > MAX_ROWS)) throw new ImportProblem(TOO_MANY_ROWS);
    // Tabs with sales or stock headings; else the biggest table, whatever its headings are called.
    const known = all.filter((s) => headerScore(s.rows) >= 2);
    if (known.length) return known;
    const tables = all.filter((s) => s.rows.length > 1 && s.rows.filter((r) => r.filter((v) => v).length >= 2).length > 1).sort((a, b) => b.rows.length - a.rows.length);
    if (!tables.length) throw new ImportProblem("We couldn't find sales or stock columns in this Excel file. Make sure the first rows of a sheet have headings like Date, Product, Quantity, Price or Stock.");
    return [tables[0]];
  }

  /** A sheet's rows as text. Dates come from Excel's own day number, so a phone's time zone can't move them. */
  function sheetRows(ws, from1904) {
    const rows = [], isDate = {};
    for (const at in ws) {
      if (at[0] === '!') continue;
      const cell = ws[at];
      if (!cell || cell.v === undefined || cell.v === null || cell.t === 'e' || cell.t === 'z') continue;
      const m = at.match(/^([A-Z]+)(\d+)$/);
      if (!m) continue;
      let col = 0;
      for (let i = 0; i < m[1].length; i++) col = col * 26 + m[1].charCodeAt(i) - 64;
      let v = cell.v;
      if (cell.t === 'n' && cell.z && v > 1 && v < 2958466) {
        const z = cell.z;
        if (isDate[z] === undefined) isDate[z] = root.XLSX.SSF.is_date(String(z)) && /[dmy]/i.test(String(z).replace(/\[[^\]]*\]|"[^"]*"/g, ''));
        if (isDate[z]) v = new Date(Date.UTC(1899, 11, 30) + Math.round((v + from1904) * 86400) * 1000).toISOString().slice(0, 19).replace('T', ' ');
      }
      const r = (rows[+m[2] - 1] = rows[+m[2] - 1] || []);
      r[col - 1] = cellText(v);
    }
    const width = rows.reduce((n, r) => Math.max(n, r ? r.length : 0), 0);
    return rows.filter((r) => r && r.some((v) => v)).map((r) => Array.from({ length: Math.min(width, 400) }, (_, i) => r[i] || ''));
  }

  // ------------------------------------------------------------------ sheets people make themselves
  const PACK = /^(\d+)\s*[\u00d7x]\s+(.+)$/;

  /** Turns layouts that aren't one sale per row into one that is. */
  function tidy(rows) {
    if (rows.length < 2) return rows;
    return unpack(unpivot(rows));
  }

  /** "2× Blue Mug, 1× Lamp" in one cell (WooCommerce's orders export): one row for each product. */
  function unpack(rows) {
    const h = findHeader(rows), names = rows[h].map(norm), body = rows.slice(h + 1);
    const at = names.findIndex((n) => ['products', 'product', 'items', 'lineitems'].includes(n));
    if (at < 0) return rows;
    const filled = body.slice(0, 200).filter((r) => r[at]);
    if (!filled.length || filled.filter((r) => PACK.test(r[at])).length < filled.length * 0.8) return rows;
    let qty = names.findIndex((n) => ['itemssold', 'quantity', 'qty', 'items'].includes(n) );
    const head = [...rows[h]];
    if (qty < 0) { qty = head.length; head.push('Quantity'); }
    const money = names.map((n, i) => (/revenue|sales|total|amount|price/.test(n) ? i : -1)).filter((i) => i >= 0);
    const out = [...rows.slice(0, h), head];
    for (const r of body) {
      const parts = String(r[at] || '').split(/,\s*(?=\d+\s*[\u00d7x]\s)/).map((p) => p.match(PACK));
      if (!parts.every(Boolean)) { out.push(r); continue; }
      for (const m of parts) {
        const row = Array.from({ length: head.length }, (_, i) => r[i] ?? '');
        row[at] = m[2].trim(); row[qty] = m[1];
        if (parts.length > 1) for (const i of money) row[i] = ''; // the order's total isn't this product's
        out.push(row);
      }
    }
    return out;
  }

  /** "Jan 2026", "2026-01", "January", or a full date: the day a column of numbers starts. */
  function columnDate(h, now) {
    const v = stripAccents(String(h || '')).trim().toLowerCase();
    let m = v.match(/^(\d{4})[-/.](\d{1,2})$/) || (v.match(/^(\d{1,2})[-/.](\d{4})$/) || []).map((x, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : x));
    if (m && m.length && +m[2] >= 1 && +m[2] <= 12) return { t: Date.UTC(+m[1], +m[2] - 1, 1), month: true };
    m = v.match(/^([a-z]{3,10})\.?[\s\-/']*(\d{4}|\d{2})?$/);
    if (m && monthOf(m[1]) !== null) {
      const mon = monthOf(m[1]), d = new Date(now);
      const y = m[2] ? year4(+m[2]) : d.getUTCFullYear() - (mon > d.getUTCMonth() ? 1 : 0);
      return { t: Date.UTC(y, mon, 1), month: true };
    }
    const t = parseDate(v, null);
    return t === null || /^\d+$/.test(v) ? null : { t, month: false };
  }

  /** A product per row with a column for each month, week or day becomes a row per sale. */
  function unpivot(rows, now = Date.now()) {
    let h = -1, cols = [];
    for (let i = 0; i < Math.min(rows.length, 15) && h < 0; i++) {
      const found = rows[i].map((c, at) => ({ at, d: c ? columnDate(c, now) : null })).filter((c) => c.d);
      if (found.length >= 3 && new Set(found.map((c) => c.d.t)).size === found.length) { h = i; cols = found; }
    }
    if (h < 0) return rows;
    const numbers = rows.slice(h + 1).flatMap((r) => cols.map((c) => r[c.at])).filter((v) => v);
    if (!numbers.length || numbers.filter((v) => /^-?[\d.,\s]+$/.test(v)).length < numbers.length * 0.9) return rows;
    const times = cols.map((c) => c.d.t).sort((a, b) => a - b);
    // A whole month (or a first-of-the-month date) is spread over its weeks: forecasts look at weeks.
    const monthly = cols.every((c) => c.d.month) || times.slice(1).every((t, i) => t - times[i] >= 27 * DAY);
    const used = new Set(cols.map((c) => c.at)), keep = rows[h].map((_, i) => i).filter((i) => !used.has(i));
    const headKeep = keep.map((i) => rows[h][i] || (keep[0] === i ? 'Product' : ''));
    const out = [[...headKeep, 'Date', 'Quantity']];
    for (const r of rows.slice(h + 1)) {
      if (r.some((c) => TOTAL.test(c))) continue;
      for (const c of cols) {
        const units = Math.round(parseNumber(r[c.at]) || 0);
        if (units <= 0) continue;
        const base = keep.map((i) => r[i] ?? '');
        const d = new Date(c.d.t), end = monthly ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) : c.d.t + DAY;
        const days = []; for (let t = c.d.t + (monthly ? 3 * DAY : 0); t < Math.min(end, now) || !days.length; t += 7 * DAY) days.push(t);
        let given = 0;
        days.forEach((t, i) => {
          const upTo = Math.round((units * (i + 1)) / days.length);
          if (upTo > given) out.push([...base, new Date(t).toISOString().slice(0, 10), String(upTo - given)]);
          given = upTo;
        });
      }
    }
    return out;
  }

  function cellText(v) {
    if (v === null || v === undefined) return '';
    return String(v).trim();
  }

  function findHeader(rows) {
    let bi = 0, bh = -1;
    const top = rows.slice(0, 15);
    top.forEach((r, i) => { const h = rowHits(r); if (h > bh) { bi = i; bh = h; } });
    if (bh >= 2) return bi;
    // Unusual headings ("Which item", "Sold on what date"): the row that comes closest.
    top.forEach((r, i) => { const h = r.reduce((n, c) => n + (c.length < 40 && LOOSE_ROLES.some((role) => CFG.role_synonyms[role].some((s) => looseMatch(norm(c), s, true))) ? 1 : 0), 0); if (h > bh) { bi = i; bh = h; } });
    return bi;
  }

  function detectPlatform(headers) {
    const have = new Set(headers.map(norm));
    for (const [platform, kind, needed] of CFG.platform_signatures) if (needed.every((n) => have.has(n))) return [platform, kind];
    return ['spreadsheet', null];
  }

  function mapColumns(headers, platform) {
    const normed = headers.map(norm), mapping = {}, used = new Set();
    for (const [role, syns] of Object.entries(CFG.platform_overrides[platform] || {})) {
      const idx = normed.findIndex((h) => syns.includes(h));
      if (idx >= 0) { mapping[role] = idx; used.add(idx); }
    }
    for (const [role, syns] of Object.entries(CFG.role_synonyms)) {
      if (role in mapping) continue;
      for (const syn of syns) {
        const idx = normed.findIndex((h, i) => h === syn && !used.has(i));
        if (idx >= 0) { mapping[role] = idx; used.add(idx); break; }
      }
    }
    for (const [role, syns] of Object.entries(CFG.role_synonyms)) {
      if (role in mapping) continue;
      for (const syn of syns) {
        if (syn.length < 4) continue;
        const idx = normed.findIndex((h, i) => !used.has(i) && h.startsWith(syn));
        if (idx >= 0) { mapping[role] = idx; used.add(idx); break; }
      }
    }
    // Last, the word anywhere in the heading ("Which product", "How many units").
    if (platform === 'spreadsheet') for (const role of LOOSE_ROLES) {
      if (role in mapping) continue;
      for (const syn of CFG.role_synonyms[role]) {
        const idx = normed.findIndex((h, i) => !used.has(i) && looseMatch(h, syn, true));
        if (idx >= 0) { mapping[role] = idx; used.add(idx); break; }
      }
    }
    return mapping;
  }

  const requiredRoles = (kind) => (kind === 'orders' ? ['date'] : ['stock']);

  function missingFor(kind, mapping) {
    const m = requiredRoles(kind).filter((r) => !(r in mapping));
    if (!['sku', 'item_id', 'name'].some((r) => r in mapping)) m.push('name');
    return m;
  }

  function analyse(rows) {
    if (!rows.length) throw new ImportProblem('The file is empty.');
    let h = findHeader(rows), headers = rows[h];
    let [platform, kind] = detectPlatform(headers);
    let mapping = mapColumns(headers, platform), guessed = false;
    if (platform === 'spreadsheet' && (missingFor('orders', mapping).length && !('stock' in mapping) && !('cost' in mapping))) {
      const g = inferColumns(rows, h, mapping);
      if (g) ({ mapping, header_row: h, columns: headers } = g), guessed = true;
    }
    if (platform === 'shopify') { delete mapping.line_total; delete mapping.channel; } // its Total is the whole order; its Source is "web"
    // Most uploads are sales files: only call it a stock list when it has stock or cost columns and no dates.
    if (!kind) kind = ('stock' in mapping || 'cost' in mapping) && !('date' in mapping) ? 'stock' : 'orders';
    if (kind === 'stock' && !('stock' in mapping) && 'quantity' in mapping) { mapping.stock = mapping.quantity; delete mapping.quantity; }
    const missing = missingFor(kind, mapping);
    const confident = !guessed && !missing.length && (platform !== 'spreadsheet' || Object.keys(mapping).length >= 3);
    return { platform, kind, header_row: h, columns: headers, mapping, missing, confident, guessed };
  }

  /** Headings missing or in words we don't know: go by what's in the columns. The seller checks the result. */
  function inferColumns(rows, h, known) {
    const looksData = (r) => r.some((c) => /\d/.test(c) && !/^\d+$/.test(c) && parseDate(c, null) !== null) || (r.length > 1 && r.filter((c) => /^[^A-Za-z]*\d[^A-Za-z]*$/.test(c)).length >= 2);
    const bare = !Object.keys(known).length && looksData(rows[0]);
    const body = rows.slice(bare ? 0 : h + 1).slice(0, 200).filter((r) => r.filter((c) => c).length >= 2);
    if (body.length < 2 && !(bare && body.length)) return null;
    const mapping = { ...known }, used = new Set(Object.values(known)), width = Math.max(...body.map((r) => r.length));
    const cols = [];
    for (let i = 0; i < width; i++) {
      const v = body.map((r) => r[i] || '').filter((c) => c);
      if (used.has(i) || v.length < body.length * 0.6) continue;
      const share = (f) => v.filter(f).length / v.length, nums = v.map(parseNumber).filter((n) => n !== null);
      cols.push({
        i, distinct: new Set(v).size / v.length, length: v.reduce((s, c) => s + c.length, 0) / v.length, mean: nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0,
        date: share((c) => parseDate(c, null) !== null && !/^\d{10,13}$/.test(c)) >= 0.8, words: share((c) => /[A-Za-z\u00c0-\uffff]{2}/.test(c)) >= 0.8,
        whole: share((c) => /^\d{1,6}$/.test(c)) >= 0.9, number: share((c) => /^[^A-Za-z\d]*\d[\d.,\s]*[^\d]{0,4}$/.test(c)) >= 0.9,
      });
    }
    const take = (role, list) => { if (role in mapping) return; const c = list.find((x) => !used.has(x.i)); if (c) { mapping[role] = c.i; used.add(c.i); } };
    take('date', cols.filter((c) => c.date));
    if (!('date' in mapping)) return null;
    if (!('sku' in mapping) && !('item_id' in mapping)) take('name', cols.filter((c) => c.words && !c.date).sort((a, b) => b.length - a.length));
    if (missingFor('orders', mapping).length) return null;
    take('order_id', cols.filter((c) => c.whole && c.mean > 100 && c.distinct > 0.5));
    take('quantity', cols.filter((c) => c.whole && c.mean <= 100).sort((a, b) => a.mean - b.mean));
    take('unit_price', cols.filter((c) => c.number && !c.date && !(c.whole && c.distinct > 0.9)));
    return { mapping, header_row: bare ? -1 : h, columns: bare ? Array.from({ length: width }, (_, i) => `Column ${i + 1}: ${String(rows[0][i] || '').slice(0, 24)}`) : rows[h] };
  }

  // Month names in the languages the headings come in, by their first letters.
  const MONTHS = { jan: 0, ene: 0, gen: 0, feb: 1, fev: 1, mar: 2, mrt: 2, maa: 2, apr: 3, abr: 3, avr: 3, may: 4, mai: 4, mei: 4, mag: 4, jun: 5, juin: 5, giu: 5, jul: 6, juil: 6, lug: 6, aug: 7, ago: 7, aou: 7, sep: 8, set: 8, oct: 9, okt: 9, out: 9, ott: 9, nov: 10, dec: 11, dez: 11, dic: 11 };
  const monthOf = (w) => { const k = stripAccents(w.toLowerCase()); return MONTHS[k.slice(0, 4)] ?? MONTHS[k.slice(0, 3)] ?? null; };
  const year4 = (y) => (y < 100 ? 2000 + y : y);

  function parseDate(value, dayFirst) {
    let v = String(value ?? '').trim();
    if (!v || v.length > 80) return null;
    // A spreadsheet date serial (days since 30 Dec 1899) that lost its date format, e.g. 46299 = 2026-10-03.
    if (/^\d{5}(\.\d+)?$/.test(v) && +v >= 30000 && +v <= 80000) return Date.UTC(1899, 11, 30) + Math.round(+v * DAY);
    if (/^1\d{9}(\d{3})?$/.test(v)) return +v.padEnd(13, '0'); // seconds or milliseconds since 1970
    let hh = 0, mi = 0, ss = 0;
    // The clock time as the platform shows it (an offset is dropped), so days add up like in the seller's own dashboard.
    const t = v.match(/(?:[T\s,]|^)(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(?:([ap])\.?\s?m\b)?/i);
    if (t) {
      hh = +t[1]; mi = +t[2]; ss = +(t[3] || 0);
      if (t[4]) { const pm = t[4].toLowerCase() === 'p'; hh = hh === 12 ? (pm ? 12 : 0) : pm ? hh + 12 : hh; }
      if (hh > 23 || mi > 59 || ss > 59) return null;
      v = v.slice(0, t.index);
    } else v = v.replace(/(\s*(PST|PDT|EST|EDT|CST|CDT|MST|MDT|GMT|UTC|BST|CET|CEST|AEST|AEDT|Z)|\s+[+-]\d{2}:?\d{2})$/i, '');
    v = v.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*[.,]*\s+/i, '').replace(/(\d)(st|nd|rd|th)\b/gi, '$1').replace(/\s+de\s+/gi, ' ').replace(/[\s,]+$/, '').trim();
    const at = (y, mon, day) => {
      if (mon < 1 || mon > 12 || day < 1) return null;
      const d = Date.UTC(year4(y), mon - 1, day, hh, mi, ss);
      return new Date(d).getUTCMonth() === mon - 1 ? d : null; // 31 February isn't a day
    };
    let m = v.match(/^(20\d{2}|19\d{2})(\d{2})(\d{2})$/) || v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (m) return at(+m[1], +m[2], +m[3]);
    m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
    if (m) {
      const a = +m[1], b = +m[2], monthFirst = b > 12 || (dayFirst === false && a <= 12);
      return monthFirst ? at(+m[3], a, b) : at(+m[3], b, a);
    }
    m = v.match(/^([^\d\s.,-]{3,10})\.?[\s-]*(\d{1,2}),?[\s-]+(\d{4}|\d{2})$/);
    if (m && monthOf(m[1]) !== null) return at(+m[3], monthOf(m[1]) + 1, +m[2]);
    m = v.match(/^(\d{1,2})\.?[\s-]*([^\d\s.,-]{3,10})[.,]?[\s-]*(\d{4}|\d{2})$/);
    if (m && monthOf(m[2]) !== null) return at(+m[3], monthOf(m[2]) + 1, +m[1]);
    return null;
  }

  /** Decide between 03/04/2026 = 3 April (UK) or 4 March (US) from the whole column. */
  function guessDayFirst(values, latest = Date.now() + DAY) {
    let f = false, s = false;
    const A = new Set(), B = new Set(), seen = new Set();
    for (const v of values) {
      const m = String(v || '').match(/^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/);
      if (!m) continue;
      f = f || +m[1] > 12; s = s || +m[2] > 12;
      A.add(+m[1]); B.add(+m[2]); seen.add(m[0]);
    }
    if (f && !s) return true;
    if (s && !f) return false;
    if (f || !seen.size) return null;
    // Every number is 12 or lower. Sales can't be in the future, and days change more often than months.
    const late = (dayFirst) => [...seen].some((v) => (parseDate(v, dayFirst) ?? 0) > latest);
    const dayLate = late(true), monthLate = late(false);
    if (dayLate !== monthLate) return monthLate;
    if (Math.max(A.size, B.size) >= 3 && A.size !== B.size && Math.max(A.size, B.size) >= 2 * Math.min(A.size, B.size)) return A.size > B.size;
    return null;
  }

  function parseNumber(value, decimalComma) {
    let v = String(value ?? '').trim();
    if (!v) return null;
    const neg = (v.startsWith('(') && v.endsWith(')')) || /^[^\d]*[-\u2212]/.test(v) || /\d-$/.test(v);
    const m = v.replace(/[\s'\u2019]/g, '').match(/\d+(?:[.,]\d+)*/);
    if (!m) return null;
    let s = m[0];
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf('.') > s.lastIndexOf(',') ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) s = /^\d{1,3}(,\d{3})+$/.test(s) && !decimalComma ? s.replace(/,/g, '') : s.replace(',', '.');
    else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s) || (decimalComma && /^\d{1,3}\.\d{3}$/.test(s))) s = s.replace(/\./g, '');
    const n = parseFloat(s);
    if (Number.isNaN(n)) return null;
    return neg ? -n : n;
  }

  /** Whether the file writes 12,50 (so 1.250 is one thousand two hundred and fifty). */
  function usesDecimalComma(values) {
    let comma = false;
    for (const v of values) {
      if (/\d\.\d{1,2}(?!\d)/.test(v)) return false;
      comma = comma || /\d,\d{1,2}(?!\d)/.test(v);
    }
    return comma;
  }

  const slug = (t) => (t.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'ITEM');

  function productKey(sku, itemId, name, platform) {
    if (sku) return [sku.toUpperCase(), sku];
    if (itemId) { const made = `${platform.toUpperCase().slice(0, 6)}-${itemId}`; return [made.toUpperCase(), made]; }
    if (name) { const made = slug(name); return [made, made]; }
    return ['', ''];
  }

  const TOTAL = /^\s*((grand|sub|overall|gesamt)\s*-?\s*)?(totals?|totale?n?|summe|suma|totaal|somme|gesamt)\s*:?\s*$/i;
  /** A totals line or a note under the table: no date of its own, and it says so. */
  const isFooter = (r, date) => (!date && r.some((c) => TOTAL.test(c))) || (/record\(s\) downloaded|seller id :|^total\b|^totals\b/.test(r.join(' ').toLowerCase()) && r.filter((c) => c).length <= 3);
  /** An order that's only partly refunded still counts. */
  const isCancelled = (status) => !!status && SKIP_STATUS.test(status) && !/partial/i.test(status);

  function extract(rows, a) {
    const out = { orders: [], stock: [], details: new Map(), skipped_cancelled: 0, skipped_invalid: 0, cancelled: [], problems: [], first: null, last: null };
    const body = rows.slice(a.header_row + 1), m = a.mapping;
    const get = (r, role) => (m[role] !== undefined && m[role] < r.length ? String(r[m[role]] ?? '').trim() : '');
    const money = (r, role) => parseNumber(get(r, role), comma);
    const comma = usesDecimalComma(body.slice(0, 2000).flatMap((r) => ['unit_price', 'line_total', 'cost'].map((role) => get(r, role))));
    if (a.kind === 'orders') {
      let dayFirst = guessDayFirst(body.slice(0, 2000).map((r) => get(r, 'date')));
      if (dayFirst === null && MONTH_FIRST.has(a.platform)) dayFirst = false;
      const cancelledCol = a.columns.findIndex((h) => ['cancelledat', 'cancelleddate'].includes(norm(h)));
      let lastOrder = '', lastDate = '';
      const cancelledOrders = new Set(), seen = {}, latestOk = Date.now() + DAY; // time zones can put today's orders on "tomorrow"
      body.forEach((r, i) => {
        if (isFooter(r, get(r, 'date'))) return;
        const orderRef = get(r, 'order_id') || lastOrder;
        const rawDate = get(r, 'date') || (orderRef === lastOrder ? lastDate : '');
        lastOrder = orderRef; lastDate = rawDate;
        const status = get(r, 'status');
        const cancelled = cancelledCol >= 0 && cancelledCol < r.length && String(r[cancelledCol]).trim();
        if (cancelled || isCancelled(status) || (orderRef && cancelledOrders.has(orderRef))) {
          if (orderRef) cancelledOrders.add(orderRef);
          out.skipped_cancelled++; return;
        }
        const name = get(r, 'name');
        const [key, sku] = productKey(get(r, 'sku'), get(r, 'item_id'), name, a.platform);
        const qRaw = get(r, 'quantity');
        const qty = qRaw ? parseNumber(qRaw, comma) : 1;
        if (key && qty !== null && qty < 0) { out.skipped_cancelled++; return; } // a return, written as -1
        const when = parseDate(rawDate, dayFirst);
        let price = money(r, 'unit_price');
        const reason = !key ? 'no product name or SKU' : when === null ? 'no readable date' : when > latestOk ? 'date is in the future'
          : qty === null || qty <= 0 ? 'no quantity' : qty > MAX_QTY_PER_LINE ? 'quantity looks wrong' : price !== null && Math.abs(price) > MAX_UNIT_PRICE ? 'price looks wrong' : '';
        if (reason) {
          out.skipped_invalid++;
          if (out.problems.length < 20) out.problems.push(`Row ${i + a.header_row + 2}: ${reason}`);
          return;
        }
        const quantity = Math.round(qty);
        const total = money(r, 'line_total');
        if (CFG.line_total_price_platforms.includes(a.platform) && price !== null) price = price / quantity;
        if (price === null && total !== null) price = total / quantity;
        let channel = get(r, 'channel') || CFG.platform_names[a.platform] || '';
        if (a.platform === 'spreadsheet' && channel === CFG.platform_names.spreadsheet) channel = '';
        let ident = [a.platform, orderRef, key, quantity, when, price].join('|');
        seen[ident] = (seen[ident] || 0) + 1;
        ident += '#' + seen[ident];
        out.orders.push({ key, sku, name: name || sku, quantity, unit_price: price, when, order_ref: orderRef, channel: channel.toLowerCase(), import_key: ident });
        // Many sellers keep cost, category and supplier in the same sheet: the newest row of each product counts.
        const cost = money(r, 'cost'), d = { when, key, name: name || sku, cost: cost !== null && cost > 0 && cost <= MAX_UNIT_PRICE ? cost : null, category: get(r, 'category'), supplier: get(r, 'supplier') };
        const had = out.details.get(key);
        if ((d.cost !== null || d.category || d.supplier) && (!had || when >= had.when)) out.details.set(key, { ...d, cost: d.cost ?? had?.cost ?? null, category: d.category || had?.category || '', supplier: d.supplier || had?.supplier || '' });
        if (out.first === null || when < out.first) out.first = when;
        if (out.last === null || when > out.last) out.last = when;
      });
      out.cancelled = [...cancelledOrders];
    } else {
      const merged = new Map();
      body.forEach((r) => {
        if (isFooter(r, '')) return;
        const name = get(r, 'name');
        const [key, sku] = productKey(get(r, 'sku'), get(r, 'item_id'), name, a.platform);
        if (!key) { out.skipped_invalid++; return; }
        const stock = money(r, 'stock'), lead = parseNumber(get(r, 'lead_time_days'));
        const rec = {
          key, sku, name: name || sku, stock: stock !== null ? Math.round(stock) : null,
          price: money(r, 'unit_price'), cost: money(r, 'cost'),
          category: get(r, 'category'), supplier: get(r, 'supplier'), lead_time_days: lead !== null && lead >= 0 && lead <= 180 ? Math.trunc(lead) : null,
        };
        const prev = merged.get(key);
        if (!prev) merged.set(key, rec);
        else {
          for (const f of ['stock', 'price', 'cost', 'lead_time_days']) if (rec[f] !== null) prev[f] = rec[f];
          for (const f of ['category', 'supplier']) if (rec[f]) prev[f] = rec[f];
          if (rec.name && (!prev.name || prev.name === prev.sku)) prev.name = rec.name;
        }
      });
      out.stock = [...merged.values()];
    }
    return out;
  }

  const fmtD = (t) => new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

  function summary(a, x, now) {
    const platform = CFG.platform_names[a.platform] || a.platform;
    let headline;
    if (a.kind === 'orders') {
      const products = new Set(x.orders.map((o) => o.key)).size;
      const units = x.orders.reduce((s, o) => s + o.quantity, 0);
      const span = x.first !== null ? ` from ${fmtD(x.first)} to ${fmtD(x.last)}` : '';
      headline = `We found ${plural(units, 'item')} sold across ${plural(products, 'product')}${span}` + (a.platform === 'spreadsheet' ? '.' : ` in your ${platform} file.`);
    } else {
      headline = `We found ${plural(x.stock.length, 'product')} with stock levels` + (a.platform === 'spreadsheet' ? '.' : ` in your ${platform} file.`);
    }
    const notes = [];
    if (a.guessed) notes.push("We couldn't match the headings, so we went by what's in the columns. Check the first rows below.");
    if (a.kind === 'orders' && !('quantity' in a.mapping)) notes.push('There is no quantity column, so every row counts as 1 sold.');
    if (x.skipped_cancelled) notes.push(`${plural(x.skipped_cancelled, 'cancelled or refunded order')} will be left out.`);
    if (x.skipped_invalid) notes.push(`${plural(x.skipped_invalid, 'row')} will be skipped because a date, product or quantity was missing or unreadable.`);
    if (a.kind === 'orders' && x.last !== null && x.last < now - 21 * DAY) notes.push('The newest sale in this file is over 3 weeks old. Download a file that includes recent sales for better forecasts.');
    if (a.kind === 'orders' && x.first !== null && x.last - x.first < 42 * DAY) notes.push('This file covers less than 6 weeks. Forecasts get much better with 3 months or more of sales.');
    return { headline, notes };
  }

  function describe(a) {
    // A sales list has no use for these two, so don't say we read them.
    return Object.entries(a.mapping).filter(([role]) => a.kind !== 'orders' || (role !== 'stock' && role !== 'lead_time_days')).sort((p, q) => p[1] - q[1]).map(([role, idx]) => ({ role, label: CFG.role_labels[role], column: a.columns[idx] }));
  }

  // ------------------------------------------------------------------ store (services_import + catalogue)
  function newStore() { return { products: [], sales: [], keys: new Set(), nextId: 1, user: { niche: '', market: '', currency: 'USD', store_name: '', fees: {} } }; }

  function findProduct(store, key, name) {
    const nn = norm(name);
    return store.products.find((p) => p.sku.toUpperCase() === key.toUpperCase()) || (name ? store.products.find((p) => norm(p.name) === nn) : undefined);
  }

  function addProduct(store, fields) {
    const p = Object.assign({ id: store.nextId++, sku: '', name: '', category: '', cost_price: 0, sell_price: 0, stock_qty: 0, incoming_qty: 0, lead_time_days: 7, supplier: '', fulfilment: 'own_stock', stock_known: true, stage: 'active', source: '', created_at: Date.now() }, fields);
    store.products.push(p);
    return p;
  }

  /** sheets: [{a, x}] already extracted. Mirrors services_import.confirm_job.
   *  On the phone it also keeps stock up to date: sales made after a product's last stock count come off its stock. */
  function applyImport(store, sheets, now = Date.now()) {
    const created = [], updated = new Set();
    // Look products up by SKU, then by name, through indexes (same rule as findProduct, but fast for big stores).
    const bySku = new Map(), byName = new Map();
    const remember = (p) => {
      const k = p.sku.toUpperCase(), n = norm(p.name);
      if (!bySku.has(k)) bySku.set(k, p);
      if (n && !byName.has(n)) byName.set(n, p);
    };
    store.products.forEach(remember);
    const find = (key, name) => bySku.get(String(key).toUpperCase()) || (name ? byName.get(norm(name)) : undefined);
    const add = (fields) => { const p = addProduct(store, fields); remember(p); return p; };
    let added = 0, dupes = 0, cancelled = 0, units = 0, taken = 0;
    for (const { a, x } of sheets.filter((s) => s.a.kind === 'stock')) {
      for (const rec of x.stock) {
        let p = find(rec.key, rec.name);
        if (!p) { p = add({ sku: rec.sku || rec.key, name: rec.name, stock_qty: rec.stock || 0, stock_known: rec.stock !== null, source: a.platform }); created.push(p); }
        else updated.add(p.id);
        if (rec.stock !== null) { p.stock_qty = rec.stock; p.stock_known = true; p.counted_at = now; }
        if (rec.price !== null) p.sell_price = rec.price;
        if (rec.cost !== null) p.cost_price = rec.cost;
        if (rec.category) p.category = rec.category;
        if (rec.supplier) p.supplier = rec.supplier;
        if (rec.lead_time_days !== null) p.lead_time_days = rec.lead_time_days;
        if (rec.name && p.name === p.sku) p.name = rec.name;
      }
    }
    for (const { a, x } of sheets.filter((s) => s.a.kind === 'orders')) {
      cancelled += x.skipped_cancelled;
      const prices = {};
      for (const o of x.orders) if (o.unit_price !== null) (prices[o.key] = prices[o.key] || []).push(o.unit_price);
      const median = (arr) => { const s = [...arr].sort((p, q) => p - q), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
      for (const o of x.orders) {
        if (store.keys.has(o.import_key)) { dupes++; continue; }
        let p = find(o.key, o.name);
        if (!p) {
          p = add({ sku: o.sku || o.key, name: o.name || o.key, sell_price: prices[o.key] ? Math.round(median(prices[o.key]) * 100) / 100 : 0, stock_known: false, source: a.platform });
          created.push(p);
        } else if (p.sell_price === 0 && prices[o.key]) p.sell_price = Math.round(median(prices[o.key]) * 100) / 100;
        const sale = { pid: p.id, qty: o.quantity, price: o.unit_price !== null ? o.unit_price : p.sell_price, when: o.when, channel: o.channel, order: o.order_ref };
        store.sales.push(sale);
        store.keys.add(o.import_key);
        added++; units += o.quantity;
        if (p.stock_known && p.fulfilment !== 'dropship' && p.counted_at && o.when > p.counted_at) {
          const take = Math.min(o.quantity, Math.max(0, p.stock_qty));
          p.stock_qty -= take; taken += take;
          if (take) sale.took = take;
        }
      }
    }
    // Details from a sales sheet only fill what's still empty; they never overwrite what the seller typed.
    for (const { x } of sheets.filter((s) => s.a.kind === 'orders')) for (const d of x.details.values()) {
      const p = find(d.key, d.name);
      if (!p) continue;
      if (d.cost !== null && p.cost_price <= 0) p.cost_price = d.cost;
      if (d.category && !p.category) p.category = d.category;
      if (d.supplier && !p.supplier) p.supplier = d.supplier;
    }
    const active = store.products.filter((p) => p.stage === 'active');
    const lines = [];
    if (added) lines.push(`Added ${plural(added, 'sale')} (${plural(units, 'item')} sold).`);
    if (dupes) lines.push(`Skipped ${plural(dupes, 'sale')} you had already uploaded.`);
    if (created.length) lines.push(`Created ${plural(created.length, 'new product')}.`);
    if (updated.size) lines.push(`Updated ${plural(updated.size, 'product')}.`);
    if (taken) lines.push(`Took ${plural(taken, 'sold item')} off your stock counts.`);
    if (cancelled) lines.push(`Left out ${plural(cancelled, 'cancelled or refunded order')}.`);
    return {
      sales_added: added, duplicates_skipped: dupes, products_created: created.length, products_updated: updated.size,
      summary: lines.length ? lines : ['Nothing was added: no row had a date, product and quantity we could read.'],
      needs_stock: active.filter((p) => !p.stock_known), needs_cost: active.filter((p) => p.cost_price <= 0),
    };
  }

  // ------------------------------------------------------------------ forecasting
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const pstdev = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
  const clip = (a) => a.map((v) => Math.max(0, v));

  function weeklyBuckets(points, end, weeks) {
    const b = new Array(weeks).fill(0), start = end - 7 * weeks * DAY;
    for (const [t, q] of points) {
      if (t < start || t >= end) continue;
      b[Math.min(Math.floor((t - start) / (7 * DAY)), weeks - 1)] += q;
    }
    return b;
  }
  const trimLeading = (y) => { const i = y.findIndex((v) => v > 0); return i < 0 ? [] : y.slice(i); };

  function sesFit(y) {
    let best = [Infinity, 0.3, y[y.length - 1]];
    for (const alpha of [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      let level = y[0], sse = 0;
      for (const v of y.slice(1)) { sse += (v - level) ** 2; level += alpha * (v - level); }
      if (sse < best[0]) best = [sse, alpha, level];
    }
    return [best[1], best[2]];
  }
  const mMean4 = (y, h) => new Array(h).fill(mean(y.slice(-4)));
  const mSes = (y, h) => new Array(h).fill(sesFit(y)[1]);
  function mHolt(y, h) {
    let best = null;
    const init = y.length >= 4 ? (mean(y.slice(2, 4)) - mean(y.slice(0, 2))) / 2 : y[1] - y[0];
    for (const alpha of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]) for (const beta of [0.05, 0.1, 0.2, 0.3]) for (const phi of [0.8, 0.9, 0.98]) {
      let level = y[0], trend = init, sse = 0;
      for (const v of y.slice(1)) {
        const fc = level + phi * trend; sse += (v - fc) ** 2;
        const nl = alpha * v + (1 - alpha) * fc; trend = beta * (nl - level) + (1 - beta) * phi * trend; level = nl;
      }
      if (best === null || sse < best[0]) {
        const out = []; let damp = 0;
        for (let k = 1; k <= h; k++) { damp += phi ** k; out.push(level + damp * trend); }
        best = [sse, out];
      }
    }
    return best[1];
  }
  function mTheta(y, h) {
    const n = y.length, [alpha, level] = sesFit(y), tm = (n - 1) / 2, ym = mean(y);
    let den = 0, num = 0;
    for (let t = 0; t < n; t++) { den += (t - tm) ** 2; num += (t - tm) * (y[t] - ym); }
    const slope = num / (den || 1), a = Math.max(alpha, 0.05), out = [];
    for (let k = 1; k <= h; k++) out.push(level + (slope / 2) * (k - 1 + 1 / a - (1 - a) ** n / a));
    return out;
  }
  function mSeasonal(y, h) {
    const n = y.length, now = mean(y.slice(-8)), then = mean(y.slice(n - 52 - 8, n - 52));
    let scale = then > 0 ? now / then : 1; scale = Math.min(Math.max(scale, 0.25), 4);
    const out = [];
    for (let k = 1; k <= h; k++) { const i = n - 52 + k - 1; out.push(mean(y.slice(Math.max(0, i - 1), i + 2)) * scale); }
    return out;
  }
  function mCroston(y, h, alpha = 0.15) {
    const d = []; y.forEach((v, i) => { if (v > 0) d.push([i, v]); });
    if (!d.length) return new Array(h).fill(0);
    let z = d[0][1], p = d[0][0] + 1, last = d[0][0];
    for (const [i, v] of d.slice(1)) { z += alpha * (v - z); p += alpha * ((i - last) - p); last = i; }
    return new Array(h).fill(((1 - alpha / 2) * z) / p);
  }
  function mTsb(y, h, alpha = 0.15, beta = 0.1) {
    const first = y.find((v) => v > 0) || 0;
    let prob = y.filter((v) => v > 0).length / y.length, size = first;
    for (const v of y) { if (v > 0) { prob += beta * (1 - prob); size += alpha * (v - size); } else prob += beta * (0 - prob); }
    return new Array(h).fill(prob * size);
  }
  const CONTINUOUS = { mean4: mMean4, ses: mSes, damped_trend: mHolt, theta: mTheta };
  const INTERMITTENT = { croston_sba: mCroston, tsb: mTsb, mean4: mMean4, ses: mSes };
  const MODEL_LABELS = CFG.model_labels;

  function quantile(vals, q) {
    const s = [...vals].sort((a, b) => a - b); if (!s.length) return 0;
    const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  }

  function forecastWeekly(raw, horizon = 4) {
    const y = trimLeading(raw);
    if (!y.length) { const z = new Array(horizon).fill(0); return { method: 'none', history: [], weeks: z, lower: z, upper: z, trend: 'no_sales', trend_pct: 0, confidence: 'low', residual_std: 0, accuracy: null, tested_weeks: 0, models: [], seasonal: false, intermittent: false, next_week: 0 }; }
    if (y.length < 4) {
      const w = y.map((_, i) => i + 1), rate = y.reduce((s, v, i) => s + v * w[i], 0) / w.reduce((s, v) => s + v, 0);
      const std = y.length > 1 ? pstdev(y) : rate * 0.5;
      const lower = [], upper = [];
      for (let k = 1; k <= horizon; k++) { lower.push(Math.max(0, rate - 1.2816 * std * Math.sqrt(k))); upper.push(rate + 1.2816 * std * Math.sqrt(k)); }
      return { method: 'recent_mean', history: y, weeks: new Array(horizon).fill(rate), lower, upper, trend: 'new', trend_pct: 0, confidence: 'low', residual_std: std, accuracy: null, tested_weeks: 0, models: [], seasonal: false, intermittent: false, next_week: rate };
    }
    const n = y.length, zeroShare = y.filter((v) => v === 0).length / n, intermittent = zeroShare >= 0.3;
    const methods = Object.assign({}, intermittent ? INTERMITTENT : CONTINUOUS);
    if (!intermittent && n >= 60) methods.seasonal = mSeasonal;
    const nOrig = Math.min(8, n - 6), origins = [];
    for (let o = n - nOrig; o < n && nOrig > 0; o++) origins.push(o);
    const backtest = {}, scores = {};
    for (const [name, fn] of Object.entries(methods)) {
      const usable = name === 'seasonal' ? origins.filter((o) => o >= 60) : origins, rows = [];
      for (const o of usable) { const steps = Math.min(horizon, n - o), fc = clip(fn(y.slice(0, o), steps)); for (let k = 0; k < steps; k++) rows.push([o, k, fc[k]]); }
      if (!rows.length) continue;
      let err = 0, act = 0;
      for (const [o, k, f] of rows) { err += Math.abs(y[o + k] - f); act += y[o + k]; }
      backtest[name] = rows; scores[name] = err / (act || 1);
    }
    let weights = {};
    const names = Object.keys(scores);
    if (names.length) {
      const ranked = names.sort((a, b) => scores[a] - scores[b]).slice(0, 3);
      const inv = Object.fromEntries(ranked.map((m) => [m, 1 / Math.max(scores[m], 0.02)])), tot = Object.values(inv).reduce((s, v) => s + v, 0);
      for (const m of ranked) weights[m] = inv[m] / tot;
    } else {
      const nm = intermittent ? ['mean4', 'ses'] : ['mean4', 'ses', 'damped_trend'];
      for (const m of nm) weights[m] = 1 / nm.length;
    }
    const point = new Array(horizon).fill(0);
    for (const [m, w] of Object.entries(weights)) clip(methods[m](y, horizon)).forEach((v, k) => { point[k] += w * v; });
    const blend = new Map();
    for (const [m, w] of Object.entries(weights)) for (const [o, k, f] of backtest[m] || []) { const key = o + ':' + k; blend.set(key, (blend.get(key) || 0) + w * f); }
    let common = new Set(blend.keys());
    for (const m of Object.keys(weights)) { const s = new Set((backtest[m] || []).map(([o, k]) => o + ':' + k)); common = new Set([...common].filter((key) => s.has(key))); }
    const misses = {};
    for (const key of common) { const [o, k] = key.split(':').map(Number); (misses[k] = misses[k] || []).push(y[o + k] - blend.get(key)); }
    let accuracy = null;
    const tested = (misses[0] || []).length;
    if (tested >= 4) {
      let err = 0, act = 0;
      for (const key of common) { const [o, k] = key.split(':').map(Number); if (k === 0) { err += Math.abs(y[o] - blend.get(key)); act += y[o]; } }
      accuracy = Math.max(0, 1 - err / (act || 1));
    }
    const pooled = Object.values(misses).flat();
    const residStd = pooled.length >= 8 ? Math.sqrt(mean((misses[0] || pooled).map((e) => e * e))) : y.length > 2 ? pstdev(y.slice(-12)) : point[0] * 0.5;
    const lower = [], upper = [];
    for (let k = 0; k < horizon; k++) {
      const spread = 1.5 * Math.sqrt(Math.max(residStd ** 2, point[k]) * (1 + 0.15 * k));
      let lo = -spread, hi = spread;
      const errs = misses[k] || [];
      if (errs.length >= 6) { lo = Math.min(lo, quantile(errs, 0.1)); hi = Math.max(hi, quantile(errs, 0.9)); }
      lower.push(Math.max(0, Math.min(point[k], point[k] + lo)));
      upper.push(Math.max(point[k], point[k] + hi));
    }
    const recent = mean(y.slice(-4));
    let trendPct;
    if (n >= 8 && mean(y.slice(-8, -4)) > 0) trendPct = (recent - mean(y.slice(-8, -4))) / mean(y.slice(-8, -4));
    else trendPct = recent > 0 ? (point[0] - recent) / recent : 0;
    const trend = trendPct >= 0.15 ? 'rising' : trendPct <= -0.15 ? 'declining' : 'stable';
    const confidence = accuracy === null ? 'low' : accuracy >= 0.75 && n >= 12 ? 'high' : accuracy >= 0.55 ? 'medium' : 'low';
    const models = Object.keys(weights).sort((a, b) => weights[b] - weights[a]).map((m) => ({ name: m, label: MODEL_LABELS[m], weight: weights[m], wape: scores[m] ?? null }));
    return { method: 'ensemble', history: y, weeks: point, lower, upper, trend, trend_pct: trendPct, confidence, residual_std: residStd, accuracy, tested_weeks: tested, models, seasonal: 'seasonal' in weights, intermittent, next_week: point[0] };
  }

  function planStock(fc, stock, incoming, lead, today, coverWeeks = 2, fulfilment = 'own_stock', stockKnown = true, bufferDays = 0) {
    // Spare days the seller asked for: plan as if deliveries took that much longer.
    const supplier = lead;
    lead += bufferDays;
    const weekly = fc.next_week, horizonWeeks = Math.max(0, lead) / 7 + coverWeeks;
    const safety = weekly > 0 ? Math.ceil(1.2816 * fc.residual_std * Math.sqrt(Math.max(horizonWeeks, 1))) : 0;
    let demand = 0, remaining = horizonWeeks, i = 0;
    while (remaining > 0) { demand += (fc.weeks.length ? fc.weeks[Math.min(i, fc.weeks.length - 1)] : 0) * Math.min(1, remaining); remaining -= 1; i++; }
    const target = weekly > 0 ? Math.ceil(demand + safety) : 0;
    const notes = [];
    const plan = (status, cover, days, date, reorder, reason) => ({ status, weeks_of_cover: cover, stockout_in_days: days, stockout_date: date, reorder_qty: reorder, safety_stock: safety, target_stock: target, reason, notes, order_by: null });
    if (!stockKnown) {
      if (weekly <= 0.05) return Object.assign(plan('no_demand', null, null, null, 0, 'No recent sales.'), { safety_stock: 0, target_stock: 0 });
      return plan('stock_unknown', null, null, null, 0, `Add your stock count to get reorder advice. You need about ${target} units available to cover the next ${Math.round(horizonWeeks)} weeks.`);
    }
    let days = null;
    if (weekly > 0) { let left = stock; for (let d = 0; d < 7 * 26; d++) { const rate = fc.weeks[Math.min(Math.floor(d / 7), fc.weeks.length - 1)] / 7; if (left <= 1e-6) { days = d; break; } left -= rate; } }
    const cover = weekly > 0 ? stock / weekly : null;
    let reorder = weekly > 0 ? Math.max(0, Math.ceil(demand + safety - stock - incoming)) : 0, status, reason;
    if (weekly <= 0.05) { status = stock > 0 ? 'dead_stock' : 'no_demand'; reason = stock > 0 ? 'Stock on hand but almost no recent sales.' : 'No recent sales.'; reorder = 0; }
    else if (stock <= 0) { status = 'out_of_stock'; reason = 'Out of stock while customers are still buying.'; }
    else if (days !== null && days <= lead + 3) { status = 'reorder_now'; reason = `Runs out in about ${days} days, but the supplier needs about ${supplier} days${bufferDays ? ` and you keep ${bufferDays} spare` : ''}.`; }
    else if (days !== null && days <= lead + 14) { status = 'low'; reason = `About ${days} days of stock left.`; }
    else if (cover !== null && cover > 12) { status = 'overstock'; reason = `${Math.round(cover)} weeks of stock at the current sales rate.`; reorder = 0; }
    else { status = 'healthy'; reason = 'Stock covers expected sales.'; reorder = 0; }
    // An order already placed covers (nearly all of) the need: nothing to do but wait for it.
    if ((status === 'out_of_stock' || status === 'reorder_now' || status === 'low') && incoming > 0 && stock + incoming >= 0.75 * target) {
      reason = stock <= 0 ? `Sold out, but ${incoming} are on the way.` : `${incoming} on the way. What you have lasts about ${days} days.`;
      status = 'on_the_way'; reorder = 0;
    }
    if (fulfilment === 'dropship') { notes.push("Dropship item: the stock figure is your supplier's. Check they can cover this amount."); if (status === 'reorder_now' || status === 'out_of_stock') notes.push("Line up a backup supplier so your listing doesn't go out of stock."); }
    if (incoming && reorder) notes.push(`The ${incoming} units already on order are taken off the suggested order.`);
    const date = days !== null ? new Date(today + days * DAY).toISOString().slice(0, 10) : null;
    const iso = (t) => new Date(t).toISOString().slice(0, 10);
    const orderBy = status === 'out_of_stock' ? iso(today) : (status === 'reorder_now' || status === 'low') && days !== null ? iso(today + Math.max(0, days - lead) * DAY) : null;
    return Object.assign(plan(status, cover, days, date, reorder, reason), { order_by: orderBy });
  }

  // ------------------------------------------------------------------ calendar
  function easter(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return Date.UTC(year, month - 1, day);
  }
  function nthWeekday(year, month, weekday, n) { // weekday: 0=Mon..6=Sun (Python convention)
    let t = Date.UTC(year, month - 1, 1); const py = (new Date(t).getUTCDay() + 6) % 7;
    t += ((weekday - py + 7) % 7) * DAY; return t + (n - 1) * 7 * DAY;
  }
  function shoppingEvents(year) {
    const bf = nthWeekday(year, 11, 3, 4) + DAY, ea = easter(year);
    return [
      [Date.UTC(year, 1, 14), "Valentine's Day", 'all'], [ea - 21 * DAY, "Mother's Day (UK)", 'UK'], [ea, 'Easter', 'all'],
      [nthWeekday(year, 5, 6, 2), "Mother's Day (US)", 'US'], [nthWeekday(year, 6, 6, 3), "Father's Day (US & UK)", 'US, UK'],
      [Date.UTC(year, 9, 31), 'Halloween', 'all'], [Date.UTC(year, 10, 11), "Singles' Day (11.11)", 'all'],
      [bf, 'Black Friday', 'all'], [bf + 3 * DAY, 'Cyber Monday', 'all'], [Date.UTC(year, 11, 25), 'Christmas', 'all'], [Date.UTC(year, 11, 26), 'Boxing Day', 'UK, AU, CA'],
    ];
  }
  function upcomingEvents(nowMs, weeks = 6) {
    const today = Math.floor(nowMs / DAY) * DAY, end = today + weeks * 7 * DAY, y = new Date(today).getUTCFullYear(), out = [];
    for (const yr of [y, y + 1]) for (const [d, name, markets] of shoppingEvents(yr)) if (d >= today && d <= end) out.push({ date: new Date(d).toISOString().slice(0, 10), name, markets, in_days: Math.round((d - today) / DAY) });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  // ------------------------------------------------------------------ fees + services
  const ALIASES = [['ebay', 'ebay'], ['amazon', 'amazon'], ['etsy', 'etsy'], ['tiktok', 'tiktok'], ['shopify', 'shopify'], ['web', 'shopify'], ['shop_app', 'shopify'], ['instagram', 'shopify'], ['online store', 'shopify']];
  const channelKey = (c) => { c = (c || '').toLowerCase(); for (const [n, k] of ALIASES) if (c.includes(n)) return k; return 'other'; };
  function feeTable(userFees) {
    const t = JSON.parse(JSON.stringify(CFG.default_fees));
    for (const [k, v] of Object.entries(userFees || {})) if (t[k]) for (const f of ['pct', 'fixed']) if (typeof v[f] === 'number' && v[f] >= 0) t[k][f] = v[f];
    return t;
  }
  const saleFee = (t, ch, rev) => { const f = t[channelKey(ch)]; return (rev * f.pct) / 100 + f.fixed; };

  function productStats(store, products, now) {
    const t = feeTable(store.user.fees), d7 = now - 7 * DAY, d30 = now - 30 * DAY, st = {};
    for (const p of products) st[p.id] = { units_7d: 0, units_30d: 0, revenue_30d: 0, fees_30d: 0, last_sold_at: null };
    for (const s of store.sales) {
      const x = st[s.pid]; if (!x || s.when >= now) continue;
      if (s.when >= d30) { x.units_30d += s.qty; x.revenue_30d += s.qty * s.price; x.fees_30d += saleFee(t, s.channel, s.qty * s.price); }
      if (s.when >= d7) x.units_7d += s.qty;
      if (x.last_sold_at === null || s.when > x.last_sold_at) x.last_sold_at = s.when;
    }
    for (const p of products) {
      const x = st[p.id], daily = x.units_30d / 30;
      x.days_of_stock = daily > 0 && p.stock_known ? Math.round((p.stock_qty / daily) * 10) / 10 : null;
      x.profit_30d = x.revenue_30d - x.fees_30d - x.units_30d * p.cost_price;
      x.fee_per_unit = x.units_30d ? x.fees_30d / x.units_30d : null;
      x.margin_pct = p.sell_price > 0 ? (p.sell_price - p.cost_price) / p.sell_price : null;
    }
    return st;
  }

  const activeProducts = (store) => store.products.filter((p) => p.stage === 'active').sort((a, b) => a.name.localeCompare(b.name));

  function dashboard(store, now) {
    const products = activeProducts(store), t = feeTable(store.user.fees);
    // Money that came in still counts after a product is archived.
    const byId = new Map(store.products.filter((p) => p.stage !== 'idea').map((p) => [p.id, p]));
    const pct = (c, p) => (p === 0 ? null : (c - p) / p);
    const win = (a, b) => {
      const rows = store.sales.filter((s) => s.when >= a && s.when < b && byId.has(s.pid));
      const revenue = rows.reduce((x, s) => x + s.qty * s.price, 0), cost = rows.reduce((x, s) => x + s.qty * byId.get(s.pid).cost_price, 0);
      const fee = rows.reduce((x, s) => x + saleFee(t, s.channel, s.qty * s.price), 0), orders = new Set(rows.map((s, i) => s.order || 'r' + i)).size;
      return { revenue, fees: fee, profit: revenue - cost - fee, units: rows.reduce((x, s) => x + s.qty, 0), orders, avg_order_value: orders ? revenue / orders : 0 };
    };
    const kpis = {};
    for (const [label, days] of [['7d', 7], ['30d', 30]]) {
      const cur = win(now - days * DAY, now), prev = win(now - 2 * days * DAY, now - days * DAY);
      cur.change = Object.fromEntries(['revenue', 'profit', 'units', 'orders'].map((k) => [k, pct(cur[k], prev[k])]));
      kpis[label] = cur;
    }
    const day0 = Math.floor((now - 29 * DAY) / DAY) * DAY, daily = [];
    for (let i = 0; i < 30; i++) daily.push({ date: new Date(day0 + i * DAY).toISOString().slice(0, 10), revenue: 0, units: 0 });
    const channels = {};
    for (const s of store.sales) {
      if (!byId.has(s.pid) || s.when < day0 || s.when >= now) continue;
      const i = Math.floor((s.when - day0) / DAY); if (i >= 0 && i < 30) { daily[i].revenue += s.qty * s.price; daily[i].units += s.qty; }
      const c = s.channel || 'direct'; channels[c] = (channels[c] || 0) + s.qty * s.price;
    }
    const st = productStats(store, products, now);
    const top = [...products].sort((a, b) => st[b.id].revenue_30d - st[a.id].revenue_30d).slice(0, 5);
    const low = products.filter((p) => p.stock_known && p.stock_qty > 0 && st[p.id].days_of_stock !== null && st[p.id].days_of_stock <= Math.max(14, p.lead_time_days + 7 + ((store.user.settings || {}).bufferDays || 0))).sort((a, b) => st[a.id].days_of_stock - st[b.id].days_of_stock);
    const out = products.filter((p) => p.stock_known && p.stock_qty <= 0 && st[p.id].units_30d > 0);
    const dead = products.filter((p) => p.stock_qty > 0 && st[p.id].units_30d === 0 && !justAdded(p, st[p.id].last_sold_at !== null, now));
    const unknown = products.filter((p) => !p.stock_known), costMissing = products.filter((p) => p.cost_price <= 0 && st[p.id].units_30d > 0);
    const todo = [];
    if (unknown.length) todo.push({ key: 'stock', count: unknown.length, text: `Add stock counts for ${plural(unknown.length, 'product')} to get reorder advice.` });
    if (costMissing.length) todo.push({ key: 'cost', count: costMissing.length, text: `Add what you pay per item for ${plural(costMissing.length, 'product')} so profit is correct.` });
    const pos = (p) => Math.max(0, p.stock_qty);
    return {
      kpis, daily, stats: st, todo,
      channels: Object.entries(channels).sort((a, b) => b[1] - a[1]).map(([channel, revenue]) => ({ channel, revenue })),
      inventory: { skus: products.length, units_on_hand: products.reduce((x, p) => x + (p.stock_known ? pos(p) : 0), 0), stock_value_cost: products.reduce((x, p) => x + pos(p) * p.cost_price, 0), stock_value_retail: products.reduce((x, p) => x + pos(p) * p.sell_price, 0), out_of_stock: out.length, low_stock: low.length, dead_stock: dead.length, stock_unknown: unknown.length, cost_missing: costMissing.length },
      top_sellers: top, low_stock: low.slice(0, 10), dead_stock: dead.slice(0, 10),
    };
  }

  function uncensor(h, stock, known) { return known && stock <= 0 && h.length > 1 && h[h.length - 1] === 0 && h.slice(0, -1).some((v) => v) ? h.slice(0, -1) : h; }

  function rank(store, products, now) {
    const cutoff = now - 56 * DAY, rev = {};
    for (const s of store.sales) if (s.when >= cutoff && s.when < now) rev[s.pid] = (rev[s.pid] || 0) + s.qty;
    return [...products].sort((a, b) => (rev[b.id] || 0) * b.sell_price - (rev[a.id] || 0) * a.sell_price);
  }

  /** Sales points [time, qty] per product id, built in one pass over the sales. */
  function salesByProduct(store) {
    const m = new Map();
    for (const s of store.sales) {
      let a = m.get(s.pid);
      if (!a) m.set(s.pid, (a = []));
      a.push([s.when, s.qty]);
    }
    return m;
  }

  // A forecast depends only on the weekly history and the horizon, so it can be reused (cache: a Map)
  // until that product's sales change. Big stores on a phone need this.
  function cachedForecast(y, horizon, cache) {
    if (!cache) return forecastWeekly(y, horizon);
    const key = horizon + ':' + y.join(',');
    let fc = cache.get(key);
    if (!fc) { fc = forecastWeekly(y, horizon); cache.set(key, fc); }
    return fc;
  }

  /** Typed in by hand in the last 30 days and not sold yet: new, not "not selling". */
  const justAdded = (p, sold, now) => !sold && !p.source && p.created_at > now - 30 * DAY;
  const planFor = (store, p, fc, sold, now) => {
    const { coverWeeks = 2, bufferDays = 0 } = store.user.settings || {}; // the app's Settings; the same defaults as the server
    const plan = planStock(fc, p.stock_qty, p.incoming_qty, p.lead_time_days, now, coverWeeks, p.fulfilment, p.stock_known, bufferDays);
    return plan.status === 'dead_stock' && justAdded(p, sold, now) ? { ...plan, status: 'no_demand', reason: 'Just added. Record or import its sales, and we forecast it.' } : plan;
  };

  /** histEnd: where the weekly buckets end (defaults to now; the app uses the end of today so forecasts stay cached all day). */
  function productForecast(store, p, now, horizon = 4, cache = null, pts = null, histEnd = now) {
    pts = pts || store.sales.filter((s) => s.pid === p.id).map((s) => [s.when, s.qty]);
    const history = weeklyBuckets(pts, histEnd, 104);
    const fc = cachedForecast(uncensor(history, p.stock_qty, p.stock_known), horizon, cache);
    return { history, fc, plan: planFor(store, p, fc, pts.length, now) };
  }

  function forecasts(store, now, maxProducts = null, horizon = 4, cache = null, histEnd = now) {
    const products = activeProducts(store), st = productStats(store, products, now), bySale = salesByProduct(store);
    const revenue = Object.values(st).reduce((x, s) => x + s.revenue_30d, 0), fee = Object.values(st).reduce((x, s) => x + s.fees_30d, 0);
    const feeRate = revenue ? fee / revenue : 0;
    const ranked = rank(store, products, now), unlocked = new Set((maxProducts === null ? ranked : ranked.slice(0, maxProducts)).map((p) => p.id));
    const items = [], histTotal = new Array(104).fill(0), units = new Array(horizon).fill(0), rev = new Array(horizon).fill(0), prof = new Array(horizon).fill(0);
    let now$ = 0, soon$ = 0;
    for (const p of ranked) {
      const history = weeklyBuckets(bySale.get(p.id) || [], histEnd, 104);
      if (!unlocked.has(p.id)) { items.push({ product: p, locked: true }); continue; } // locked: no forecast needed
      history.forEach((v, i) => { histTotal[i] += v * p.sell_price; }); // the same products as the forecast, so past and future compare
      const fc = cachedForecast(uncensor(history, p.stock_qty, p.stock_known), horizon, cache);
      const plan = planFor(store, p, fc, bySale.has(p.id), now);
      const feeUnit = st[p.id].fee_per_unit ?? p.sell_price * feeRate, unitProfit = p.sell_price - p.cost_price - feeUnit;
      for (let k = 0; k < horizon; k++) { units[k] += fc.weeks[k]; rev[k] += fc.weeks[k] * p.sell_price; prof[k] += fc.weeks[k] * unitProfit; }
      if (p.fulfilment === 'dropship') { /* the supplier holds the stock: nothing to pay up front */ }
      else if (plan.status === 'out_of_stock' || plan.status === 'reorder_now') now$ += plan.reorder_qty * p.cost_price;
      else if (plan.status === 'low') soon$ += plan.reorder_qty * p.cost_price;
      items.push({ product: p, stats: st[p.id], locked: false, forecast: fc, stock_plan: plan, next_week_revenue: fc.next_week * p.sell_price, next_week_profit: fc.next_week * unitProfit });
    }
    const first = histTotal.findIndex((v) => v > 0), storeHist = first < 0 ? [] : histTotal.slice(first);
    const sfc = storeHist.length ? cachedForecast(storeHist, horizon, cache) : null;
    const rankS = { out_of_stock: 0, reorder_now: 1, low: 2, stock_unknown: 3, on_the_way: 4, dead_stock: 5, overstock: 6, healthy: 7, no_demand: 8 };
    items.sort((a, b) => (a.locked - b.locked) || ((rankS[a.stock_plan?.status] ?? 9) - (rankS[b.stock_plan?.status] ?? 9)) || ((b.next_week_revenue || 0) - (a.next_week_revenue || 0)));
    return {
      store: { weekly_revenue_history: storeHist, next_weeks_units: units, next_weeks_revenue: rev, next_weeks_profit: prof, revenue_band: sfc ? { lower: sfc.lower, upper: sfc.upper } : null, trend: sfc ? sfc.trend : 'no_sales', accuracy: sfc ? sfc.accuracy : null, restock_budget: { now: now$, next_two_weeks: soon$ } },
      events: upcomingEvents(now, horizon + 2), items, locked_count: items.filter((i) => i.locked).length,
    };
  }


  // ------------------------------------------------------------------ insights (mirrors backend app/insights.py)
  const SYMBOLS = { USD: '$', GBP: '£', EUR: '€', AUD: 'A$', CAD: 'C$' };
  const BIG_EVENTS = new Set(['Black Friday', 'Cyber Monday', 'Christmas', 'Boxing Day', "Singles' Day (11.11)", "Valentine's Day", "Mother's Day (UK)", "Mother's Day (US)", "Father's Day (US & UK)"]);
  const r2 = (v) => Math.round(v * 100) / 100;
  function money(v, currency) {
    const a = Math.abs(v), s = a >= 100 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : a.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const sym = SYMBOLS[currency];
    return (v < 0 ? '-' : '') + (sym ? sym + s : `${s} ${currency}`);
  }

  /** 80/20: A = the few products making ~80% of profit, B = next 15%, C = the tail, plus losing ones. */
  function focusList(store, products, now, days = 90) {
    const since = now - days * DAY, t = feeTable(store.user.fees), agg = new Map(products.map((p) => [p.id, { units: 0, revenue: 0, fees: 0 }]));
    for (const s of store.sales) {
      const a = agg.get(s.pid); if (!a || s.when < since || s.when >= now) continue;
      a.units += s.qty; a.revenue += s.qty * s.price; a.fees += saleFee(t, s.channel, s.qty * s.price);
    }
    const rows = products.map((p) => { const a = agg.get(p.id); return { id: p.id, sku: p.sku, name: p.name, units: a.units, revenue: r2(a.revenue), profit: r2(a.revenue - a.fees - a.units * p.cost_price), cost_known: p.cost_price > 0 }; });
    rows.sort((a, b) => b.profit - a.profit);
    const positive = rows.reduce((x, r) => x + (r.profit > 0 ? r.profit : 0), 0);
    let cum = 0;
    for (const r of rows) {
      if (r.profit < 0) { r.group = 'losing'; r.share = 0; continue; }
      const share = positive ? r.profit / positive : 0, before = cum; cum += share;
      r.share = Math.round(share * 1e4) / 1e4; r.group = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C';
    }
    const aCount = rows.filter((r) => r.group === 'A').length, sold = rows.filter((r) => r.units > 0);
    const summary = !positive || !sold.length ? 'Not enough sales yet to see where your profit comes from.'
      : aCount / sold.length > 0.6 ? 'Your profit is spread across most of your products, so no single one carries the store.'
      : `${aCount} of your ${sold.length} selling products make about 80% of your profit. Never let them run out.`;
    return { days, total_profit: r2(rows.reduce((x, r) => x + r.profit, 0)), summary, missing_cost: sold.filter((r) => !r.cost_known).length, items: rows };
  }

  /** Pairs of products often in the same order, with lift (how much more often than chance). */
  function bundles(store, products, now, days = 180, minTogether = 3) {
    const since = now - days * DAY, names = new Map(products.map((p) => [p.id, p.name])), orders = new Map();
    for (const s of store.sales) {
      if (!s.order || !names.has(s.pid) || s.when < since || s.when >= now || s.order.startsWith('manual')) continue;
      if (!orders.has(s.order)) orders.set(s.order, new Set());
      orders.get(s.order).add(s.pid);
    }
    const single = new Map(), pairs = new Map();
    for (const items of orders.values()) {
      for (const i of items) single.set(i, (single.get(i) || 0) + 1);
      if (items.size > 1) {
        const ids = [...items].sort((a, b) => a - b);
        for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const k = ids[i] + ':' + ids[j]; pairs.set(k, (pairs.get(k) || 0) + 1); }
      }
    }
    const out = [];
    for (const [k, together] of [...pairs.entries()].sort((a, b) => b[1] - a[1])) {
      if (together < minTogether) break;
      const [a, b] = k.split(':').map(Number), lift = single.get(a) && single.get(b) ? (together * orders.size) / (single.get(a) * single.get(b)) : 0;
      if (lift <= 1) continue;
      out.push({ a: { id: a, name: names.get(a) }, b: { id: b, name: names.get(b) }, orders_together: together, lift: r2(lift), tip: `Bought together in ${together} orders. Offer them as a bundle or show one on the other's page.` });
      if (out.length >= 6) break;
    }
    const multi = [...orders.values()].filter((x) => x.size > 1).length;
    const note = out.length ? '' : !orders.size ? "Your sales file has no order numbers, so we can't see which products are bought together." : multi < 10 ? 'Not enough orders with two or more different products yet.' : 'Your customers mostly buy one product at a time, so no strong pairs yet.';
    return { days, orders: orders.size, multi_item_orders: multi, pairs: out, note };
  }

  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDate = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };

  /** "3 a week", "2 a month": slow sellers read better per month. */
  function rateWords(perWeek) {
    if (perWeek >= 1.5) return `${Math.round(perWeek)} a week`;
    const month = Math.round(perWeek * 4.3);
    return month >= 1 ? `${month} a month` : 'one now and then';
  }

  /** This week's prioritised to-do list from the numbers alone. */
  function smartPlan(forecast, dash, focus, bundleData, currency, today = '', maxActions = 10) {
    const when = (iso) => (today && iso <= today ? 'today' : `by ${fmtDate(iso)}`);
    const m = (v) => money(v, currency), items = forecast.items.filter((it) => !it.locked), actions = [];
    const add = (priority, kind, title, detail, sku = '') => actions.push({ priority, kind, title, detail, sku });
    const aGroup = new Set(focus.items.filter((r) => r.group === 'A').map((r) => r.id));
    for (const it of items) {
      const p = it.product, fc = it.forecast, plan = it.stock_plan, star = aGroup.has(p.id) ? " It's one of your top earners." : '';
      if (p.fulfilment === 'dropship' && (plan.status === 'out_of_stock' || plan.status === 'reorder_now')) {
        add('high', 'dropship_check', `Ask your supplier for more ${p.name}`, `${plan.status === 'out_of_stock' ? 'They have none left' : `They could run out in about ${plan.stockout_in_days} days`}, and customers buy about ${rateWords(fc.next_week)}. Line up a backup supplier.${star}`, p.sku);
      } else if (plan.status === 'out_of_stock') add('high', 'restock_urgent', `Restock ${p.name} today: order ${plan.reorder_qty} units`, `Sold out while customers still buy about ${rateWords(fc.next_week)}.${star}`, p.sku);
      else if (plan.status === 'reorder_now') add('high', 'reorder', `Order ${plan.reorder_qty} × ${p.name} ${when(plan.order_by)}`, `${plan.reason}${star}`, p.sku);
    }
    for (const it of items) { const p = it.product, plan = it.stock_plan; if (plan.status === 'low' && plan.order_by && p.fulfilment !== 'dropship') add('medium', 'reorder', `Plan an order of ${plan.reorder_qty} × ${p.name} ${when(plan.order_by)}`, plan.reason, p.sku); }
    const unknown = items.filter((it) => it.stock_plan.status === 'stock_unknown');
    if (unknown.length) add('medium', 'setup', `Add stock counts for ${plural(unknown.length, 'product')}`, "Without them we can't tell you when to reorder. It takes a minute on the Stock & costs screen.");
    if (dash.inventory.cost_missing) add('medium', 'setup', `Add your cost per item for ${plural(dash.inventory.cost_missing, 'product')}`, 'Profit and the restock budget need what you pay per item.');
    const rising = items.filter((it) => it.forecast.trend === 'rising' && (it.forecast.accuracy || 0) >= 0.55).sort((a, b) => b.next_week_revenue - a.next_week_revenue).slice(0, 2);
    for (const it of rising) { const pc = Math.round(it.forecast.trend_pct * 100); add('medium', 'promote', `Push ${it.product.name}: sales up ${pc}%`, `Sales rose ${pc}% over the last 4 weeks. A short video or a featured spot could add to it.`, it.product.sku); }
    const top = [...items].sort((a, b) => b.next_week_revenue - a.next_week_revenue).slice(0, 3);
    const window = Math.max(21, ...top.map((it) => it.product.lead_time_days + 10));
    const ev = (forecast.events || []).find((e) => BIG_EVENTS.has(e.name) && e.in_days <= window);
    if (ev) add('medium', 'marketing', `Get ready for ${ev.name} in ${ev.in_days} days`, `Check stock on your best sellers. Units to have available: ${top.map((it) => `${it.product.name} (${it.stock_plan.target_stock})`).join(', ')}.`);
    const pairFor = new Map();
    for (const pr of bundleData.pairs || []) { if (!pairFor.has(pr.a.id)) pairFor.set(pr.a.id, pr.b.name); if (!pairFor.has(pr.b.id)) pairFor.set(pr.b.id, pr.a.name); }
    const best = items.reduce((b, it) => (!b || it.next_week_revenue > b.next_week_revenue ? it : b), null);
    const dead = items.filter((it) => it.stock_plan.status === 'dead_stock').sort((a, b) => b.product.stock_qty * b.product.cost_price - a.product.stock_qty * a.product.cost_price).slice(0, 2);
    const k30 = dash.kpis['30d'], feeRate = k30.revenue ? k30.fees / k30.revenue : 0;
    for (const it of dead) {
      const p = it.product, partner = pairFor.get(p.id) || (best && best !== it ? best.product.name : null);
      // Lowest price at which a sale still covers what the item cost plus the platform's cut.
      const floor = p.cost_price > 0 && feeRate < 1 ? p.cost_price / (1 - feeRate) : 0;
      add('low', 'clear_stock', `Clear ${p.name}: ${m(p.stock_qty * p.cost_price)} tied up`, `${p.stock_qty} in stock and no sales in 30 days. ${partner ? `Bundle it with ${partner}` : 'Try a bundle'}, or a 15–20% discount.${floor ? ` Don't go below ${m(floor)}: under that, each sale loses money.` : ''}`, p.sku);
    }
    for (const it of items) if (it.stock_plan.status === 'overstock') add('low', 'pause', `Pause reordering ${it.product.name}`, it.stock_plan.reason, it.product.sku);
    const k7 = dash.kpis['7d'], st = forecast.store, change = k7.change.revenue;
    const trendWord = change == null ? '' : `, ${change >= 0 ? 'up' : 'down'} ${Math.round(Math.abs(change) * 100)}% on the week before`;
    const firstHigh = actions.find((a) => a.priority === 'high'), budget = st.restock_budget.now;
    return {
      headline: firstHigh ? firstHigh.title : 'Nothing urgent this week. Use the time to grow your best sellers.',
      summary: `Last 7 days: ${m(k7.revenue)} revenue and ${m(k7.profit)} profit after fees${trendWord}. ${focus.summary}`,
      next_week_outlook: `Expect about ${Math.round(st.next_weeks_units[0])} units, ${m(st.next_weeks_revenue[0])} revenue and ${m(st.next_weeks_profit[0])} profit next week.` + (budget > 0 ? ` Orders to place now cost about ${m(budget)}.` : ''),
      actions: actions.slice(0, maxActions), made_by: 'numbers',
    };
  }

  function priceForMargin(cost, shipping, feePct, feeFixed, ad, margin) { const keep = 1 - feePct / 100 - margin; return keep > 0 ? r2((cost + shipping + feeFixed + ad) / keep) : null; }
  /** What one sale really earns, and how much advertising it can afford. */
  function profitCalc(price, cost, shipping, feePct, feeFixed, ad = 0) {
    const fee = (price * feePct) / 100 + feeFixed, before = price - cost - shipping - fee, profit = before - ad;
    return { price_for_30pct_margin: priceForMargin(cost, shipping, feePct, feeFixed, ad, 0.3), fees: r2(fee), profit_before_ads: r2(before), profit: r2(profit), margin_pct: price ? Math.round((profit / price) * 1000) / 10 : 0, max_ad_cost_per_sale: r2(Math.max(0, before)), break_even_roas: before > 0 ? r2(price / before) : null };
  }

  root.Engine = { ImportProblem, readTables, analyse, extract, summary, describe, missingFor, requiredRoles, parseDate, parseNumber, newStore, applyImport, addProduct, findProduct, weeklyBuckets, forecastWeekly, planStock, upcomingEvents, feeTable, channelKey, productStats, activeProducts, dashboard, forecasts, productForecast, justAdded, salesByProduct, rank, focusList, bundles, smartPlan, profitCalc, money, fmtDate, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
