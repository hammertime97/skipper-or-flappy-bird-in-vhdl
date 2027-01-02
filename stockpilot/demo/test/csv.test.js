import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseCsv, parseDate, parseNumber, readSales } from '../src/csv.js';

const TODAY = Date.UTC(2026, 11, 31);
const iso = (t) => t === null ? null : new Date(t).toISOString().slice(0, 10);

test('quoted cells keep separators, line breaks and quotes', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","say ""hi""\nthere"\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']]);
});

test('numbers in the ways shops write them', () => {
  for (const [text, comma, want] of [['$1,234.50', false, 1234.5], ['1.234,50 €', true, 1234.5], ['12,5', false, 12.5], ['1,200', false, 1200], ['(5)', false, -5], ['free', false, null], ['', false, null]]) {
    assert.equal(parseNumber(text, comma), want, text);
  }
});

test('dates in the ways shops write them; impossible ones are refused', () => {
  assert.equal(iso(parseDate('2026-10-03T14:22:05+02:00')), '2026-10-03');
  assert.equal(iso(parseDate('03/10/2026', true)), '2026-10-03');
  assert.equal(iso(parseDate('10/03/2026')), '2026-10-03');
  assert.equal(iso(parseDate('3-Oct-26')), '2026-10-03');
  assert.equal(iso(parseDate('Oct 3, 2026')), '2026-10-03');
  assert.equal(iso(parseDate('Oct-03-26')), '2026-10-03');
  assert.equal(parseDate('2026-02-31'), null);
  assert.equal(parseDate('soon'), null);
});

test('a European file: semicolons, decimal commas, day first, other headings', () => {
  const { sales } = readSales('Datum;Produkt;Menge;Preis\n13/10/2026;Tasse;2;12,50\n02/11/2026;Kerze;1;4,00\n', TODAY);
  assert.deepEqual(sales.map((s) => [iso(s.date), s.product, s.quantity, s.price]), [['2026-10-13', 'Tasse', 2, 12.5], ['2026-11-02', 'Kerze', 1, 4]]);
});

test('title lines above the headings, cancelled orders and bad rows', () => {
  const file = 'My shop export\n\nOrder ID,Sale date,Item title,Quantity,Sold for,Order status\n1,2026-10-01,Mug,1,9.99,Paid\n2,2026-10-02,Mug,1,9.99,Cancelled\n3,not a date,Mug,1,9.99,Paid\n4,2031-01-01,Mug,1,9.99,Paid\n';
  const { sales, skipped, columns } = readSales(file, TODAY);
  assert.equal(sales.length, 1);
  assert.deepEqual(skipped, { cancelled: 1, unreadable: 2 });
  assert.equal(columns.product, 'Item title');
});

test('an order’s second line takes the date and status of the first', () => {
  const { sales, skipped } = readSales('Name,Created at,Financial Status,Lineitem name,Lineitem quantity,Lineitem price\n#1,2026-10-01,paid,Mug,1,5\n#1,,,Bowl,2,7\n#2,2026-10-02,refunded,Mug,1,5\n#2,,,Bowl,1,7\n', TODAY);
  assert.deepEqual(sales.map((s) => [s.product, iso(s.date)]), [['Mug', '2026-10-01'], ['Bowl', '2026-10-01']]);
  assert.equal(skipped.cancelled, 2);
});

test('a file without sales says so in plain words', () => {
  assert.throws(() => readSales('hello,world\n1,2\n'), /date column and a product column/);
  assert.throws(() => readSales('Date,Product\n'), /No sales/);
});
