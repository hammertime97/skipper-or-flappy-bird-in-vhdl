/** Files the way real sellers have them. Each: name, bytes, and what must come out: [units, products, revenue, first day, last day]. */
const XLSX = require('xlsx');
const bytes = (s, enc = 'utf8') => Uint8Array.from(Buffer.from(s, enc)).buffer;
const D = 86400000, today = Math.floor(Date.now() / D) * D;
const day = (n) => new Date(today - n * D);
const iso = (d) => d.toISOString().slice(0, 10), p2 = (n) => String(n).padStart(2, '0');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dm = (d, sep = '/') => [p2(d.getUTCDate()), p2(d.getUTCMonth() + 1), d.getUTCFullYear()].join(sep);
const md = (d) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
// 40 sales over 80 days: 2 products, quantities 1-3, prices 12.50 and 1,249.99.
const SALES = Array.from({ length: 40 }, (_, i) => ({ d: day(2 + i * 2), n: 1001 + i, name: i % 2 ? 'Blue Mug, large' : 'Desk "Pro" Lamp', sku: i % 2 ? 'MUG-1' : 'LAMP-9', q: 1 + (i % 3), p: i % 2 ? 12.5 : 1249.99 }));
const want = (rows = SALES) => ({ units: rows.reduce((s, r) => s + r.q, 0), products: new Set(rows.map((r) => r.name)).size, revenue: Math.round(rows.reduce((s, r) => s + r.q * r.p, 0) * 100) / 100, first: iso(rows[rows.length - 1].d), last: iso(rows[0].d) });
const q = (v) => (/[",;\t\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = (head, rows, sep = ',') => [head, ...rows].map((r) => r.map(q).join(sep)).join('\r\n');
const std = (date) => [['Date', 'Order number', 'Product', 'SKU', 'Quantity', 'Price'], SALES.map((r) => [date(r.d), r.n, r.name, r.sku, r.q, r.p])];
const eu = (v) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, useGrouping: true });
const book = (rows, type, opts = {}) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows, { cellDates: true }), opts.sheet || 'Sales'); if (opts.extra) for (const [n, r] of opts.extra) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r), n); const b = XLSX.write(wb, { bookType: type, type: 'buffer', ...(opts.write || {}) }); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const excel = () => { const [h, r] = std((d) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12)); return [h, ...r]; };
const zip = (files) => { const c = XLSX.CFB.utils.cfb_new(); for (const [n, b] of files) XLSX.CFB.utils.cfb_add(c, '/' + n, Buffer.from(b)); const o = XLSX.CFB.write(c, { fileType: 'zip', type: 'buffer' }); return Uint8Array.from(o).buffer; };
const cases = [];
const add = (name, file, data, w = want(), more = {}) => cases.push({ name, file, data, want: w, ...more });

// Dates
const dates = {
  'ISO': iso, 'ISO with time and zone': (d) => `${iso(d)}T14:22:05+02:00`, 'ISO with milliseconds': (d) => `${iso(d)}T14:22:05.123Z`, 'day first': (d) => dm(d), 'day first, dots': (d) => dm(d, '.'), 'month first': md,
  'month first with time': (d) => `${md(d)}, 2:22 PM`, 'month first with seconds': (d) => `${md(d)} 2:22:05 PM`, 'Oct 3, 2026': (d) => `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`, 'Oct 3, 2026 2:22 PM': (d) => `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()} 2:22 PM`,
  '3 October 2026 14:22': (d) => `${d.getUTCDate()} ${LONG[d.getUTCMonth()]} ${d.getUTCFullYear()} 14:22`, 'Sat, 3 Oct 2026': (d) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]}, ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
  'Saturday, October 3, 2026': (d) => `${d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}, ${LONG[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`,
  '03-Oct-26': (d) => `${p2(d.getUTCDate())}-${MON[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`, '2026.10.03': (d) => iso(d).replace(/-/g, '.'), '20261003': (d) => iso(d).replace(/-/g, ''), '2026/10/03 14:22': (d) => `${iso(d).replace(/-/g, '/')} 14:22`,
  'Excel serial': (d) => (d.getTime() - Date.UTC(1899, 11, 30)) / D, '3rd October 2026': (d) => `${d.getUTCDate()}${['th', 'st', 'nd', 'rd'][d.getUTCDate() % 10 < 4 && ![11, 12, 13].includes(d.getUTCDate()) ? d.getUTCDate() % 10 : 0]} ${LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
  'JavaScript text': (d) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${p2(d.getUTCDate())} ${d.getUTCFullYear()} 14:22:05 GMT+0200 (CEST)`, 'Unix seconds': (d) => d.getTime() / 1000 + 3600,
};
for (const [n, f] of Object.entries(dates)) add(`Dates: ${n}`, 'sales.csv', bytes(csv(...std(f))));

// Kinds of file
const plain = csv(...std(iso));
add('CSV with ;', 'sales.csv', bytes(csv(...std(iso), ';')));
add('CSV with tabs, .txt', 'sales.txt', bytes(csv(...std(iso), '\t')));
add('"sep=;" first line', 'sales.csv', bytes('sep=;\r\n' + csv(...std(iso), ';')));
add('UTF-16 text', 'sales.csv', Uint8Array.from([0xff, 0xfe, ...Buffer.from(csv(...std(iso), '\t'), 'utf16le')]).buffer);
add('No file ending', 'download', bytes(plain));
for (const t of ['xlsx', 'xlsm', 'xlsb', 'biff8', 'ods', 'fods', 'numbers']) {
  try { add(`Excel kind: ${t}`, `sales.${t === 'biff8' ? 'xls' : t}`, book(excel(), t, { write: t === 'numbers' ? { numbers: XLSX.__numbers } : {} })); } catch (e) { /* this library can't write it */ }
}
add('Web page called .xls', 'sales.xls', bytes(`<html><body><table>${[std(iso)[0], ...std(iso)[1]].map((r) => `<tr>${r.map((c) => `<td>${String(c).replace(/"/g, '&quot;')}</td>`).join('')}</tr>`).join('')}</table></body></html>`));
add('Text called .xls', 'sales.xls', bytes(csv(...std(iso), '\t')));
add('Zip with one CSV', 'orders.zip', zip([['orders.csv', plain]]));
add('Zip with a CSV per month', 'orders.zip', zip([['a.csv', csv(std(iso)[0], std(iso)[1].slice(0, 20))], ['__MACOSX/a.csv', 'x'], ['b.csv', csv(std(iso)[0], std(iso)[1].slice(20))]]));
add('Excel with a notes tab', 'sales.xlsx', book(excel(), 'xlsx', { extra: [['Notes', [['Remember to call the supplier'], ['and pay rent']]]] }));

// Layouts
add('Title and blank rows on top', 'sales.csv', bytes('My shop,,,,,\r\nSales report 2026,,,,,\r\n,,,,,\r\n' + plain));
add('Totals at the bottom', 'sales.csv', bytes(plain + `\r\n,,,,,\r\nTotal,,,,${want().units},${want().revenue}\r\n`));
add('Grand total with label in product', 'sales.csv', bytes(plain + `\r\n,,Grand Total,,${want().units},${want().revenue}\r\n`));
add('German', 'verkauf.csv', bytes(csv(['Datum', 'Bestellnummer', 'Artikelbezeichnung', 'Menge', 'Einzelpreis'], SALES.map((r) => [dm(r.d, '.'), r.n, r.name, r.q, `${eu(r.p)} €`]), ';'), 'utf8'));
add('French, Windows text', 'ventes.csv', bytes(csv(['Date de commande', 'Produit', 'Quantité', 'Prix unitaire'], SALES.map((r) => [dm(r.d), r.name, r.q, eu(r.p).replace('.', '\u00a0')]), ';'), 'latin1'));
add('Spanish', 'ventas.csv', bytes(csv(['Fecha de venta', 'Nombre del producto', 'Unidades vendidas', 'Precio de venta'], SALES.map((r) => [dm(r.d), r.name, r.q, eu(r.p)]), ';')));
add('Italian', 'vendite.csv', bytes(csv(['Data ordine', 'Nome prodotto', 'Quantità', 'Prezzo'], SALES.map((r) => [dm(r.d), r.name, r.q, eu(r.p)]), ';')));
add('Portuguese', 'vendas.csv', bytes(csv(['Data da venda', 'Nome do produto', 'Quantidade', 'Preço'], SALES.map((r) => [dm(r.d), r.name, r.q, `R$ ${eu(r.p)}`]), ';')));
add('Money with signs', 'sales.csv', bytes(csv(['Order Date', 'Item', 'Qty.', 'Price ($)'], SALES.map((r) => [md(r.d), r.name, r.q, `$${r.p.toLocaleString('en-US', { minimumFractionDigits: 2 })}`]))));
add('Totals instead of prices', 'sales.csv', bytes(csv(['Sold on', 'Product Title', 'Units', 'Total Price (USD)'], SALES.map((r) => [iso(r.d), r.name, r.q, (r.q * r.p).toFixed(2)]))));
add('No quantity column', 'sales.csv', bytes(csv(['Date', 'Product', 'Price'], SALES.map((r) => [iso(r.d), r.name, r.p]))), want(SALES.map((r) => ({ ...r, q: 1 }))));
add('No headings at all', 'sales.csv', bytes(csv(std(iso)[1][0], std(iso)[1].slice(1))));
add('Only 1st to 12th of a month, month first', 'sales.csv', bytes(csv(['Date', 'Product', 'Quantity', 'Price'], SALES.slice(0, 12).map((r, i) => { const m = new Date(Date.UTC(day(40).getUTCFullYear(), day(40).getUTCMonth(), 12 - i)); return [md(m), r.name, r.q, r.p]; }))), { ...want(SALES.slice(0, 12)), first: iso(new Date(Date.UTC(day(40).getUTCFullYear(), day(40).getUTCMonth(), 1))), last: iso(new Date(Date.UTC(day(40).getUTCFullYear(), day(40).getUTCMonth(), 12))) });
{
  // A month in each column: how many people keep their own sheet.
  const months = [4, 3, 2, 1].map((k) => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - k, 1)); });
  const rows = [['Blue Mug', 12.5, 10, 12, 0, 9], ['Lamp', 40, 3, 5, 8, 4]];
  add('A month in each column', 'sales.xlsx', book([['Product', 'Price', ...months.map((m) => `${MON[m.getUTCMonth()]} ${m.getUTCFullYear()}`)], ...rows], 'xlsx'), { units: 51, products: 2, revenue: 31 * 12.5 + 20 * 40, first: null, last: null });
}
// Refunds, returns and other things that must not count
const extra = (rows) => csv(...(([h, r]) => [h, [...r, ...rows]])(std(iso)));
add('Returns written as -1', 'sales.csv', bytes(extra([[iso(day(1)), 2001, 'Blue Mug, large', 'MUG-1', -1, 12.5]])));
add('Partly refunded orders still count', 'sales.csv', bytes(csv([...std(iso)[0], 'Status'], std(iso)[1].map((r) => [...r, 'partially_refunded']))));
add('Cancelled and refunded orders', 'sales.csv', bytes(csv([...std(iso)[0], 'Status'], [...std(iso)[1].map((r) => [...r, 'Completed']), [iso(day(1)), 9001, 'Blue Mug, large', 'MUG-1', 5, 12.5, 'Refunded'], [iso(day(1)), 9002, 'Blue Mug, large', 'MUG-1', 5, 12.5, 'Cancelled']])));
add('Thousands with dots, no cents', 'verkauf.csv', bytes(csv(['Datum', 'Artikel', 'Menge', 'Preis'], [[dm(day(9), '.'), 'Sofa', 2, '1.250'], [dm(day(5), '.'), 'Tasse', 3, '12,50'], [dm(day(3), '.'), 'Tasse', 1, '12,50']], ';')), { units: 6, products: 2, revenue: 2550, first: iso(day(9)), last: iso(day(3)) });
add('Swiss thousands', 'verkauf.csv', bytes(csv(['Datum', 'Artikel', 'Menge', 'Preis'], [[dm(day(20), '.'), 'Sofa', 1, "CHF 1'250.00"]])), { units: 1, products: 1, revenue: 1250, first: iso(day(20)), last: iso(day(20)) });
add('WooCommerce orders, several products in one cell', 'wc-orders.csv', bytes(csv(['Date', 'Order #', 'Status', 'Customer', 'Customer type', 'Product(s)', 'Items sold', 'Coupon(s)', 'N. Revenue'], [[`${iso(day(3))} 10:00:00`, 71, 'completed', 'A. Buyer', 'new', '2\u00d7 Blue Mug, 1\u00d7 Lamp, brass', 3, '', '65.00'], [`${iso(day(2))} 11:00:00`, 72, 'processing', 'B. Buyer', 'new', '1\u00d7 Blue Mug', 1, '', '12.50'], [`${iso(day(2))} 12:00:00`, 73, 'cancelled', 'B. Buyer', 'new', '4\u00d7 Blue Mug', 4, '', '50.00']])), { units: 4, products: 2, revenue: null, first: iso(day(3)), last: iso(day(2)) });
add('Square items', 'items.csv', bytes(csv(['Date', 'Time', 'Time Zone', 'Category', 'Item', 'Qty', 'Price Point Name', 'SKU', 'Gross Sales', 'Discounts', 'Net Sales', 'Tax', 'Transaction ID'], SALES.map((r, i) => [iso(r.d), '14:22:05', 'Eastern Time (US & Canada)', 'Home', r.name, r.q, 'Regular', r.sku, `$${(r.q * r.p).toFixed(2)}`, '$0.00', `$${(r.q * r.p).toFixed(2)}`, '$0.00', `tx${i}`]))));
add('Unusual headings', 'sales.csv', bytes(csv(['Sold on what date', 'Which product', 'How many units', 'Selling price each', 'Shipping price'], SALES.map((r) => [md(r.d), r.name, r.q, r.p, 4.99]))));
add('Polish headings', 'sprzedaz.csv', bytes(csv(['Dzie\u0144 sprzeda\u017cy', 'Towar', 'Ilo\u015b\u0107', 'Cena'], SALES.map((r) => [dm(r.d, '.'), r.name, r.q, eu(r.p)]), ';')));
add('Weeks in columns', 'sales.csv', bytes(csv(['Item', ...[28, 21, 14, 7].map((n) => iso(day(n)))], [['Mug', 5, 6, 7, 8], ['Lamp', 1, '', 0, 2]])), { units: 29, products: 2, revenue: null, first: iso(day(28)), last: iso(day(7)) });
add('Excel with an empty first tab', 'sales.xlsx', (() => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), 'Cover'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Shop report'], [], ...excel()], { cellDates: true }), 'Data'); const b = XLSX.write(wb, { bookType: 'xlsx', type: 'buffer' }); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); })());

// Files it can't use must say what to do, in plain words.
const no = (name, file, data, says) => cases.push({ name, file, data, says });
no('Empty file', 'a.csv', new ArrayBuffer(0), /empty/);
no('PDF', 'a.pdf', bytes('%PDF-1.7 ...'), /PDF/);
no('Photo', 'a.jpg', Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70]).buffer, /CSV, TXT or Excel/);
no('Zip without a table', 'a.zip', zip([['photo.jpg', 'x']]), /no CSV or Excel/);
no('Broken Excel', 'a.xlsx', bytes('PK\u0003\u0004 broken'), /couldn't open/);
module.exports = { cases, csv, bytes, book, zip, SALES, want, iso, day, std };
