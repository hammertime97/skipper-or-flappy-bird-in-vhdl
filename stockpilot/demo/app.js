import { parseCsv, readSales } from './src/csv.js';
import { forecast } from './src/forecast.js';
import { COVER_DAYS, plan, weeklySales } from './src/stock.js';

const DAY = 86_400_000, WEEK = 7 * DAY, DEFAULT_DELIVERY = 14, ORDER = ['out', 'order', 'soon', 'unknown', 'fine', 'quiet'];
const $ = (id) => document.getElementById(id);
const number = (n) => Math.round(n).toLocaleString('en-US');
const money = (n) => `$${number(n)}`;
const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const percent = (n) => `${Math.round(n * 100)}%`;

/** Builds an element. Text is always set as text, so nothing in a file can run as HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.filter((c) => c !== null && c !== undefined));
  return el;
}

let shop = null; // { sales, products, end, stock: Map(name -> {count, delivery}) }
let selected = null;

function open(sales, stock) {
  const { end, products } = weeklySales(sales);
  for (const p of products) p.forecast = forecast(p.history);
  shop = { sales, end, products, stock };
  update(products);
  selected = products[0].name;
  render();
}

/** Plans only what changed; the forecasts stay as they are. */
function update(products) {
  for (const p of products) {
    const s = shop.stock.get(p.name);
    p.stock = s?.count ?? null;
    p.delivery = s?.delivery ?? DEFAULT_DELIVERY;
    p.plan = p.stock === null ? { status: 'unknown', daysLeft: null, orderBy: null, quantity: 0 } : plan(p.forecast, p.stock, p.delivery, shop.end);
  }
  shop.products.sort((a, b) => ORDER.indexOf(a.plan.status) - ORDER.indexOf(b.plan.status) || b.revenue - a.revenue);
}

function todo({ status, orderBy, quantity }) {
  return {
    out: [`Order ${number(quantity)} today`, 'Sold out'],
    order: [`Order ${number(quantity)} now`, orderBy >= shop.end + DAY ? `By ${day(orderBy)}` : 'Today at the latest'],
    soon: [`Order ${number(quantity)} soon`, `By ${orderBy && day(orderBy)}`],
    fine: ['Nothing to do', 'Enough in stock'],
    quiet: ['Nothing to do', 'Hardly selling'],
    unknown: ['Add your stock', 'To get an order date'],
  }[status];
}

function render() {
  renderTiles();
  renderTable();
  renderDetail();
}

function renderTiles() {
  const between = (from, to) => shop.sales.filter((s) => s.date >= from && s.date < to).reduce((t, s) => t + s.quantity * s.price, 0);
  const now = between(shop.end - 28 * DAY, shop.end), before = between(shop.end - 56 * DAY, shop.end - 28 * DAY), change = before ? now / before - 1 : null;
  const next = shop.products.reduce((t, p) => t + (p.forecast.weeks[0] * p.revenue) / p.units, 0);
  const urgent = shop.products.filter((p) => ['out', 'order'].includes(p.plan.status));
  const tiles = [
    ['Sales, last 4 weeks', money(now), change === null ? '' : `${change < 0 ? '▼' : '▲'} ${percent(Math.abs(change))} on the 4 weeks before`],
    ['Expected next week', money(next), 'From the forecasts below'],
    ['Order now', String(urgent.length), urgent.length === 1 ? 'product' : 'products'],
    ['Products', String(shop.products.length), `${number(shop.sales.length)} sales read`],
  ];
  $('tiles').replaceChildren(...tiles.map(([label, value, note]) => h('div', { class: 'tile' }, h('span', {}, label), h('b', {}, value), h('small', {}, note))));
}

function renderTable() {
  const rows = shop.products.slice(0, 200).map((p) => {
    const [what, why] = todo(p.plan);
    const choose = () => {
      selected = p.name;
      renderTable();
      renderDetail();
      // On a phone the details sit below the table.
      if (matchMedia('(max-width: 860px)').matches) $('detail').scrollIntoView({ behavior: 'smooth' });
    };
    return h('tr', { 'data-on': p.name === selected, onclick: choose },
      h('td', {}, h('button', { type: 'button', 'aria-pressed': String(p.name === selected) }, p.name)),
      h('td', { class: 'n' }, number(p.forecast.weeks[0])),
      h('td', { class: 'n' }, p.stock === null ? '–' : number(p.stock)),
      h('td', { class: 'n' }, p.plan.daysLeft === null ? '–' : p.plan.daysLeft >= 180 ? '180+ days' : `${p.plan.daysLeft} days`),
      h('td', { class: `todo ${p.plan.status}` }, what, h('small', {}, why)));
  });
  document.querySelector('#products tbody').replaceChildren(...rows);
}

function renderDetail() {
  const p = shop.products.find((x) => x.name === selected), f = p.forecast;
  const edit = (key) => (e) => {
    const value = e.target.value.trim(), n = Math.round(Number(value));
    if (value !== '' && !(n >= 0 && n < 1e6)) return;
    shop.stock.set(p.name, { count: p.stock, delivery: p.delivery, [key]: value === '' ? (key === 'count' ? null : DEFAULT_DELIVERY) : n });
    update([p]);
    renderTiles();
    renderTable();
  };
  const field = (label, value, key) => h('label', {}, label, h('input', { type: 'number', min: 0, max: 999999, inputmode: 'numeric', value: value ?? '', oninput: edit(key) }));
  const worst = Math.max(...f.methods.map((m) => m.error), 0.01);
  $('detail').replaceChildren(
    h('h2', {}, p.name),
    h('p', {}, `About ${number(f.weeks[0])} next week, likely between ${number(f.low[0])} and ${number(f.high[0])}.`),
    chart(p),
    h('div', { class: 'fields' }, field('In stock now', p.stock, 'count'), field('Delivery takes (days)', p.delivery, 'delivery')),
    h('h3', {}, 'How this forecast was made'),
    f.methods.length
      ? h('div', {},
          h('p', {}, `Each method had to predict this product’s last weeks without seeing them. The best three are blended: off by ${percent(f.error)} of sales on average.`),
          h('table', { class: 'methods' },
            h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Method'), h('th', { scope: 'col' }, 'How far off'), h('th', { scope: 'col', class: 'n' }, 'Share'))),
            h('tbody', {}, ...f.methods.map((m) => h('tr', { class: m.weight ? 'used' : '' },
              h('td', {}, m.name),
              h('td', {}, h('span', { class: 'bar', style: `width:${(m.error / worst) * 80}px` }), ` ${percent(m.error)}`),
              h('td', { class: 'n' }, m.weight ? percent(m.weight) : '–'))))))
      : h('p', {}, 'This product is too new to test the methods on, so this is its average so far, with a wide range.'),
    h('p', {}, `An order is sized to cover the delivery time plus ${COVER_DAYS} days, with spare stock for busier weeks.`));
}

/** Units per week: what was sold, then the forecast with its likely range. */
function chart(p) {
  const NS = 'http://www.w3.org/2000/svg', W = 460, H = 210, L = 30, R = 10, T = 30, B = 24;
  const past = p.history.slice(-20), f = p.forecast, all = [...past, ...f.weeks], n = all.length;
  const peak = Math.max(...past, ...f.high, 4), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000, 10000, 50000, 100000].find((s) => peak / s <= 4) ?? peak / 4, top = Math.ceil(peak / step) * step;
  const x = (i) => L + (i * (W - L - R)) / (n - 1), y = (v) => T + (1 - v / top) * (H - T - B);
  const svg = (tag, attrs, text) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const path = (points) => points.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const last = past.length - 1, weekOf = (i) => shop.end - (past.length - i) * WEEK, ahead = f.weeks.map((v, k) => [past.length + k, v]);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Units sold per week, and the forecast for the next ${f.weeks.length} weeks: ${f.weeks.map(number).join(', ')}` });
  for (let v = 0; v <= top; v += step) root.append(svg('line', { class: 'gridline', x1: L, x2: W - R, y1: y(v), y2: y(v) }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, number(v)));
  for (const i of [0, Math.floor(last / 2), last]) if (last > 3 || i === 0) root.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : 'middle' }, day(weekOf(i))));
  const upper = [[last, past[last]], ...f.high.map((v, k) => [past.length + k, v])], lower = [[last, past[last]], ...f.low.map((v, k) => [past.length + k, v])];
  const dot = svg('circle', { class: 'dot', r: 5, visibility: 'hidden' });
  root.append(
    svg('path', { class: 'band', d: `${path(upper)}${path(lower.reverse()).replace('M', 'L')}Z` }),
    svg('line', { class: 'now', x1: x(last), x2: x(last), y1: T, y2: H - B }),
    svg('path', { class: 'line', d: path(past.map((v, i) => [i, v])) }),
    svg('path', { class: 'line next', d: path([[last, past[last]], ...ahead]) }), dot);

  const tip = h('div', { class: 'tip', hidden: true });
  const box = h('div', { class: 'chart' }, root, tip);
  box.addEventListener('pointermove', (e) => {
    const r = root.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / (n - 1)))));
    dot.setAttribute('cx', x(i));
    dot.setAttribute('cy', y(all[i]));
    dot.setAttribute('visibility', 'visible');
    const k = i - past.length;
    tip.textContent = `Week of ${day(weekOf(i))}: ${k < 0 ? `${number(all[i])} sold` : `about ${number(all[i])} (${number(f.low[k])} to ${number(f.high[k])})`}`;
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(r.width - half, (x(i) / W) * r.width))}px`;
  });
  box.addEventListener('pointerleave', () => { tip.hidden = true; dot.setAttribute('visibility', 'hidden'); });
  const key = (cls, d) => { const s = svg('svg', { viewBox: '0 0 22 10', class: 'chart' }); s.append(svg('path', { class: cls, d })); return s; };
  return h('div', {}, h('div', { class: 'legend chart' }, h('span', {}, key('line', 'M1 5H21'), 'Sold per week'), h('span', {}, key('line next', 'M2 5H21'), 'Forecast'), h('span', {}, key('band', 'M0 0H22V10H0Z'), 'Likely range')), box);
}

function say(source, note, error = false) {
  $('source').textContent = source;
  $('note').textContent = note;
  $('note').classList.toggle('error', error);
}

/** The sample's newest sale is always yesterday, so the dates make sense whenever someone looks. */
async function openSample() {
  const [salesText, stockText] = await Promise.all(['data/sales.csv', 'data/stock.csv'].map(async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.text();
  }));
  const { sales } = readSales(salesText, Infinity), newest = Math.max(...sales.map((s) => s.date));
  const shift = Math.floor(Date.now() / DAY) * DAY - DAY - newest;
  const stock = new Map(parseCsv(stockText).slice(1).map(([name, count, delivery]) => [name, { count: Number(count), delivery: Number(delivery) }]));
  open(sales.map((s) => ({ ...s, date: s.date + shift })), stock);
  say('You’re looking at a made-up sample shop', 'Tap a product to see its forecast. Change its stock to see the advice change.');
  $('sample').hidden = true;
}

async function openFile(file) {
  try {
    const { sales, columns, skipped } = readSales(await file.text());
    open(sales, new Map());
    const left = [skipped.cancelled && `${number(skipped.cancelled)} cancelled`, skipped.unreadable && `${number(skipped.unreadable)} unreadable`].filter(Boolean);
    say(`${number(sales.length)} sales read from ${file.name}`, `Columns used: ${Object.values(columns).join(', ')}.${left.length ? ` Left out: ${left.join(', ')}.` : ''} Tap a product and add its stock.`);
    $('sample').hidden = false;
  } catch (e) {
    say('We couldn’t read that file', `${e.message} A CSV export from your shop works best.`, true);
  }
}

$('file').addEventListener('change', (e) => {
  const [file] = e.target.files;
  if (file) void openFile(file);
  e.target.value = '';
});
$('sample').addEventListener('click', () => void openSample());
const drop = $('drop');
for (const type of ['dragover', 'dragleave', 'drop']) drop.addEventListener(type, (e) => {
  e.preventDefault();
  drop.classList.toggle('over', type === 'dragover');
  if (type === 'drop' && e.dataTransfer.files[0]) void openFile(e.dataTransfer.files[0]);
});
openSample().catch(() => say('The sample shop didn’t load', 'Run “npm start” and open http://localhost:8080, or choose your own file.', true));
