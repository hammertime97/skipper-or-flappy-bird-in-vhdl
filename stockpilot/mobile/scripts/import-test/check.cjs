/** Runs every file in files.cjs through the import engine and compares what it read with what is in the file. */
const path = require('path');
globalThis.ENGINE_CONFIG = require('../../src/local/generated/engine-config.json');
globalThis.XLSX = require('xlsx');
require('../../src/local/generated/engine.js');
const E = globalThis.Engine, { cases } = require('./files.cjs');
let bad = 0;
for (const c of cases) {
  let got;
  try {
    const store = E.newStore();
    const sheets = E.readTables(c.file, c.data).map(({ rows }) => { const a = E.analyse(rows); return { a, x: a.missing.length ? null : E.extract(rows, a) }; });
    const missing = sheets.flatMap((s) => s.a.missing);
    E.applyImport(store, sheets.filter((s) => s.x));
    const w = store.sales.map((s) => s.when);
    got = { units: store.sales.reduce((s, x) => s + x.qty, 0), products: store.products.length, revenue: Math.round(store.sales.reduce((s, x) => s + x.qty * x.price, 0) * 100) / 100, first: w.length ? new Date(Math.min(...w)).toISOString().slice(0, 10) : null, last: w.length ? new Date(Math.max(...w)).toISOString().slice(0, 10) : null };
    if (missing.length) got.missing = missing;
  } catch (e) { got = { error: e.message }; }
  if (c.says) {
    if (!c.says.test(got.error ?? '')) { bad++; console.log(`✗ ${c.name}: ${JSON.stringify(got)}`); }
    continue;
  }
  const off = Object.keys(c.want).filter((k) => c.want[k] !== null && got[k] !== c.want[k]);
  if (off.length || got.missing || got.error) { bad++; console.log(`✗ ${c.name}: ${JSON.stringify(got)}\n    wanted ${JSON.stringify(c.want)}`); }
}
console.log(bad ? `${bad} of ${cases.length} files read wrong` : `import check: all ${cases.length} files read right`);
process.exitCode = bad ? 1 : 0;
