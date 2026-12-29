/**
 * More questions sellers ask Ask StockPilot: deliveries, ad spend and what's really left, how to grow,
 * what's growing or fading, stock left, price tags, shopping days, and what the words mean.
 */
import { Engine as E, type LocalProduct } from '../engine';
import { goalProgress, moneyReport } from '../ledger';
import { settingsOf } from '../settings';
import type { Answer } from './ask';
import { change, changeWord, DAY, dayLabel, Facts, fmtMoney, fmtNum, fmtPct, inDays, plural, type FcItem } from './facts';
import { findLeaks } from './leaks';
import { inP, previousPeriod, type Period, type Target } from './nlu';

export type MoreIntent =
  | 'incoming' | 'ads_max' | 'net' | 'improve' | 'growing' | 'fading' | 'growth' | 'count' | 'have' | 'priciest' | 'fact' | 'event'
  | 'accuracy' | 'months' | 'margin_list' | 'supplier_speed' | 'define' | 'tax' | 'goal';

/** Checked before the general rules, in this order. */
export const MORE_RULES: [MoreIntent, RegExp][] = [
  ['define', /\b(good|normal|healthy|average) (profit )?margin\b|^(what (is|are|does|do you mean by)|explain|define|meaning of) (an? )?(roas|overstock(ed)?|dead stock|safety stock|break[- ]?even( roas| price)?|(profit )?margin|aov|average order value|drop ?ship(ping)?|lead time|sku|profit leaks?)( mean)?\??$/],
  ['goal', /\b(my|the|monthly|profit|sales|this month'?s?) (goal|target)\b(?! (market|audience|customer))|\bon track\b|\b(reach|hit|meet|make) (my |the )?(goal|target)\b/],
  ['tax', /\btax(es)?\b|\bvat\b|\bself[- ]assessment/],
  ['incoming', /\bon (the|its|their) way\b|\b(deliver(y|ies)|shipments?)\b.*\b(arriv|due|coming|late|here)|\b(has|have|did|when|is|are)\b.*\b(orders?|deliver(y|ies)|shipments?)\b.*\b(arriv|coming|due|late|here)|\bincoming\b|\bwhat (did|have) i order(ed)?\b(?! from me)|\bopen orders\b|\bwhere('s| is| are) my (orders?|deliver|shipments?)/],
  ['ads_max', /\b(can|could|should) i (spend|pay)\b.*\b(ads?|advertis\w*|marketing)\b|\b(run|try|start|buy)(ning)? (an? |some |more )?(ads?|advertis\w*)\b|\b(max(imum)?|most) (ad|cpa|cost per)/],
  ['net', /\b(ads?|advertising|marketing|expenses)\b.*\b(cost|spen[dt]|last|this|in)\b|\bspen[dt](ing)? on (ads?|advertising|marketing)|\bad spend\b|\b(after|minus|including|with) (ads?|advertising|all (my )?costs?|everything|expenses)\b|\bnet (profit|income)\b|\bbottom line\b|\bexpenses\b|\bwhat('s| is) (really )?left\b/],
  ['improve', /\b(how (can|do|could|to|should)|ways? to|tips?|ideas? (to|for)|help me|advice)\b.*\b(increas\w*|grow|boost|improve|scale|more (money|sales|orders|customers|buyers|profit|revenue)|make more|sell more|earn more|do better)\b|\bmake more (money|sales|profit)\b|\bwhat (should|can|could) i improve\b|\b(can|could) (i|we) sell more\b|\b(reduce|cut|lower|save on) (my |the )?(costs?|expenses|spending)\b/],
  ['growth', /\b(am i|are we|is (my|the|our) (business|store|shop|company)) (doing better|growing|getting (bigger|better)|shrinking)|\b(than|vs|versus|against|on|from) (the same (time|month|period) )?last year\b|\byear (over|on) year\b|\byoy\b|\bare (my |our )?sales (growing|going up|increasing|falling|dropping|going down)\b/],
  ['growing', /\b(growing|rising|taking off|gaining|picking up|going up|on the rise|heating up)\b/],
  ['fading', /\b(dying|declining|fading|falling|slowing( down)?|going down|losing steam|cooling|dropping)\b/],
  ['months', /\b(best|worst|strongest|weakest|highest|lowest|record|top) months?\b|\b(which|what) month\b|\bmonth[- ]by[- ]month\b|\b(by|per|each|every) month\b|\bmonthly (sales|revenue|profit|numbers|breakdown|report)\b/],
  ['margin_list', /\b(under|below|less than|lower than|over|above|more than|higher than)\s+\d+\s*(%|percent)|\b\d+\s*(%|percent) (or less|or more|margin)/],
  ['supplier_speed', /\bsuppliers?\b.*\b(slow\w*|fast\w*|quick\w*|late|lead time|deliver\w*|how long)|\b(slow|fast|quick)(est)? (suppliers?|deliver)|\bdelivery times?\b|\blead times?\b/],
  ['priciest', /\b(cheapest|(most|least) expensive|priciest|(highest|lowest)[- ](price|priced))\b/],
  ['count', /\bhow many (different |active )?(products?|skus?|listings?)\b(?!.*\b(sold|sell|selling|orders?|out|low|less|fewer|under|left)\b)/],
  ['have', /\b(less|fewer|under|below) than \d+ (left|in stock|units|items|pieces)|\b(with|have|has) (less|fewer) than \d+\b|\bhow many\b.*\b(left|in stock|on hand|do (i|we) (still |currently )?have|have (i|we) got)\b|\b(do|have) (i|we) (still )?(have|got) (any|enough)\b|\bstock (level|count) (of|for)\b|\bhow much\b.*\bleft\b/],
  ['event', /\b(black friday|cyber monday|christmas|xmas|valentine\w*|mother'?s day|father'?s day|halloween|easter|singles'? day|boxing day|holidays?( season)?)\b/],
  ['accuracy', /\bhow (accurate|good|reliable|right|sure)\b.*\b(forecasts?|predictions?|you|numbers)\b|\baccura(te|cy)\b|\b(can i )?trust (the|your|these)\b/],
  ['fact', /^(what('?s| is| are| was)? )?(the |my |current )?(price|cost|sku|supplier|lead time)s? (of|for)\b|\bhow much (does|do|did|is|are)\b.*\b(cost|sell for|go for)\b|\bwhat do i pay for\b|\bhow much do i (pay|sell)\b.*\bfor\b|\bwho (supplies|makes|sells me)\b|\bwhere do i (buy|get|order)\b/],
];

export interface Kit {
  t: string;
  f: Facts;
  target: Target | null;
  single: LocalProduct | null;
  tracked: FcItem[];
  period: Period | null;
  channel: string | null;
  scope: string;
  A: (text: string, how?: string, suggestions?: string[], links?: Answer['links']) => Answer;
}

const list = (rows: string[]) => rows.map((r) => `• ${r}`).join('\n');
const andMore = (n: number, shown: number) => (n > shown ? `\n…and ${fmtNum(n - shown)} more` : '');
const ORDERS = { label: 'Supplier orders', href: '/orders' };
const LEAKS = { label: 'Profit leaks', href: '/leaks' };
const MONEY = { label: 'Money report', href: '/money' };

/** Answers one of the questions above, or null when it lacks what it needs (the general rules then try). */
export function answerMore(intent: MoreIntent, k: Kit): Answer | null {
  const { t, f, target, single, tracked, A } = k, now = f.now, m = (v: number) => fmtMoney(v, f.cur);
  const ids = target?.ids ?? null, inScope = f.products.filter((p) => !ids || ids.has(p.id));
  const about = k.scope ? ` for ${k.scope}` : '';

  switch (intent) {
    case 'define': {
      const what = DEFINITIONS.find(([re]) => re.test(t));
      return what ? A(what[1], undefined, what[2] ?? ['Where am I losing money?', 'What should I reorder?'], what[3] ? [what[3]] : []) : null;
    }

    case 'goal': {
      const g = goalProgress(f.store, now);
      const set = { label: g ? 'Change my goal' : 'Set a goal', href: '/settings/money' };
      if (!g) return A('You haven’t set a goal yet. Pick what you want to have left each month, and I’ll track it here and on Home.', undefined, ['How much profit did I make last month?', 'How can I make more money?'], [set]);
      const left = `${m(g.net)} of ${m(g.goal)} so far this month, after fees, products and your costs.`;
      if (g.net >= g.goal) return A(`Goal reached: ${left}`, undefined, ['Best month?', 'How can I make more money?'], [MONEY, set]);
      const need = `You need ${m(g.per_day)} a day for the ${plural(g.days_left, 'day')} left.`;
      return A(
        g.pace === null ? `${left} ${need}` : g.pace >= g.goal ? `Yes, you’re on track. ${left} At this pace the month ends near ${m(g.pace)}.` : `Not yet. ${left} At this pace the month ends near ${m(g.pace)}. ${need}`,
        g.pace === null ? undefined : 'The pace is your average day this month, carried on to the end of it.', ['How can I make more money?', 'Where am I losing money?'], [MONEY, set],
      );
    }

    case 'tax': {
      const { taxPct } = settingsOf(f.store), r = moneyReport(f.store, now).filter((x) => !x.so_far && x.revenue > 0)[0];
      if (taxPct && r) {
        const month = new Date(`${r.month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
        return A(`At your ${fmtNum(taxPct, 1)}%, put aside ${m(Math.max(0, (r.net * taxPct) / 100))} for ${month}: ${m(r.net)} was left. What you really owe depends on your country and your books, so check with an accountant.`, undefined, ['How much profit did I make last month?', 'What are my biggest costs?'], [MONEY, { label: 'Change the rate', href: '/settings/money' }]);
      }
      return A('I can’t work out taxes: they depend on your country and your books. The Money report shows sales, fees and costs by month, which is what an accountant will ask for.', undefined, ['How much profit did I make last month?', 'How is my store doing?'], [MONEY, { label: 'Put money aside for tax', href: '/settings/money' }]);
    }

    case 'incoming': {
      const open = (f.store.orders ?? []).filter((o) => o.status === 'open').sort((a, b) => a.due_at - b.due_at);
      const mine = ids ? open.filter((o) => o.items.some((it) => ids.has(it.pid))) : open;
      if (!mine.length) {
        const typed = inScope.filter((p) => (p.incoming_qty ?? 0) > 0);
        if (typed.length) return A(`${plural(typed.length, 'product')} on the way:\n` + list(typed.slice(0, 6).map((p) => `${fmtNum(p.incoming_qty)} × ${p.name}`)) + andMore(typed.length, 6), undefined, ['What should I reorder?'], [ORDERS]);
        return A(`No orders on the way${about}. When you place one, tap “I’ve ordered this” in Supplier orders. I track it, remind you when it’s due, and add it to your stock when it arrives.`, undefined, ['What should I reorder?', 'How much cash do I need to restock?'], [ORDERS]);
      }
      return A(
        `${plural(mine.length, 'order')} on the way${about}:\n` +
          list(mine.slice(0, 6).map((o) => {
            const days = Math.ceil((o.due_at - now) / DAY), n = o.items.reduce((x, it) => x + it.qty, 0);
            return `${o.supplier}: ${plural(n, 'item')}, ${days < 0 ? `${plural(-days, 'day')} late` : `due ${inDays(days)} (${dayLabel(o.due_at)})`}`;
          })) + andMore(mine.length, 6),
        'The due date is the day you ordered plus the supplier’s usual delivery time.', ['What else should I reorder?', 'What needs my attention?'], [ORDERS],
      );
    }

    case 'ads_max': {
      const p = { from: now - 90 * DAY, to: now }, a = f.agg(p.from, p.to, ids);
      if (!a.units) return A(`Nothing${about} sold in the last 90 days, so I can’t say what ads it could carry. The calculator can, from your price and cost.`, undefined, ['What are my best sellers?'], [{ label: 'Profit calculator', href: '/calculator' }]);
      const per = a.profit / a.units, price = a.revenue / a.units;
      if (per <= 0) return A(`Don’t advertise${about}: each sale already loses ${m(-per)} before ads. Fix the price first.`, undefined, ['Where am I losing money?'], [LEAKS]);
      const best = !ids ? [...f.aggBy(p.from, p.to, (s) => s.pid).entries()].filter(([id, x]) => f.active(id) && x.units >= 6 && !x.costMissingUnits).sort((x, y) => y[1].profit / y[1].units - x[1].profit / x[1].units).slice(0, 3) : [];
      return A(
        `${single ? single.name : ids ? `A sale from ${k.scope}` : 'On average, a sale'} leaves ${m(per)} after cost and fees. That’s the most you can pay in ads per sale before you lose money; aim for half (${m(per / 2)}).` +
          `\nIn an ad manager: break even at a ROAS of ${(price / per).toFixed(1)}, a good target is ${((price / per) * 2).toFixed(1)}.` +
          (best.length ? `\nProducts that can carry ads best:\n${list(best.map(([id, x]) => `${f.byId.get(id)!.name}: ${m(x.profit / x.units)} left per sale`))}` : ''),
        'ROAS is sales divided by ad spend. Based on what you really sold it for in the last 90 days.', ['What are my top 5 products by profit?', 'What’s left after ads this month?'], [{ label: 'Profit calculator', href: '/calculator' }],
      );
    }

    case 'net': {
      const rows = moneyReport(f.store, now), wanted = k.period;
      // Ads are kept by month: use the month the question is about (this month when none is named).
      const key = new Date(wanted ? wanted.from : now).toISOString().slice(0, 7), r = rows.find((x) => x.month === key);
      const span = wanted ? wanted.to - wanted.from : 0;
      if (ids || !r || (wanted && (span > 32 * DAY || new Date(wanted.from).getUTCDate() !== 1))) {
        if (wanted && !ids && span > 32 * DAY) {
          const some = rows.filter((x) => Date.parse(`${x.month}-01T00:00:00Z`) >= wanted.from - 15 * DAY && Date.parse(`${x.month}-01T00:00:00Z`) < wanted.to);
          const sum = (g: (x: (typeof rows)[number]) => number) => some.reduce((n, x) => n + g(x), 0);
          return A(`Over ${plural(some.length, 'month')}, ${m(sum((x) => x.net))} was left: ${m(sum((x) => x.revenue))} sales, minus ${m(sum((x) => x.fees))} fees, ${m(sum((x) => x.product_cost))} for products, ${m(sum((x) => x.ads))} ads and ${m(sum((x) => x.shipping + x.other))} other costs.`, 'Uses the costs you typed in the Money report.', ['Best month?'], [MONEY]);
        }
        return null;
      }
      const label = new Date(`${r.month}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }) + (r.so_far ? ' so far' : ''), own = r.ads + r.shipping + r.other;
      if (!own) {
        return A(`${m(r.gross)} was left in ${label} after fees and products, on ${m(r.revenue)} of sales. You haven’t added ads or other costs for that month yet. Add them in the Money report and I’ll take them off.`, undefined, ['How is my store doing?', 'Where am I losing money?'], [{ label: 'Add my costs', href: '/money' }]);
      }
      return A(
        (/\bspen[dt]/.test(t) && /\b(ads?|advertis|marketing)/.test(t) ? `You spent ${m(r.ads)} on ads in ${label}. After everything, ${m(r.net)} was left:\n` : `In ${label}, ${m(r.net)} was left after everything:\n`) +
          list([`Sales ${m(r.revenue)}`, `Platform fees -${m(r.fees)}`, `Products -${m(r.product_cost)}`, ...(r.ads ? [`Ads -${m(r.ads)} (${m(r.revenue / r.ads)} of sales per ${m(1).replace('.00', '')} of ads)`] : []), ...(r.shipping ? [`Shipping -${m(r.shipping)}`] : []), ...(r.other ? [`Other -${m(r.other)}`] : [])]),
        'Sales files don’t include ads, so this uses the costs you typed in the Money report.', ['And the month before?', 'Best month?', 'Where am I losing money?'], [MONEY],
      );
    }

    case 'improve': {
      const steps: string[] = [], L = findLeaks(f, null);
      const out = tracked.filter((it) => it.product.fulfilment !== 'dropship' && it.stock_plan!.status === 'out_of_stock');
      if (out.length) steps.push(`Restock what’s sold out: ${out.slice(0, 2).map((it) => it.product.name).join(' and ')}${out.length > 2 ? ` and ${out.length - 2} more` : ''}. Customers still want ${out.length === 1 ? 'it' : 'them'}.`);
      const price = L.items.filter((l) => (l.kind === 'loss' || l.kind === 'thin_margin' || l.kind === 'price_slip') && l.product_name && l.monthly > 0).sort((a, b) => b.monthly - a.monthly);
      if (price.length) steps.push(`Fix the price of ${price[0].product_name}: ${price[0].short.charAt(0).toLowerCase()}${price[0].short.slice(1)}. About ${m(price[0].monthly)} a month${price.length > 1 ? `, and ${plural(price.length - 1, 'more product')} like it` : ''}.`);
      const a90 = [...f.aggBy(now - 30 * DAY, now, (s) => s.pid).entries()].filter(([id, x]) => f.active(id) && x.units >= 8 && x.profit > 0 && (f.byId.get(id)!.stock_qty > x.units || f.byId.get(id)!.fulfilment === 'dropship')).sort((x, y) => y[1].profit / y[1].units - x[1].profit / x[1].units);
      if (a90.length) steps.push(`Push ${f.byId.get(a90[0][0])!.name}: it leaves ${m(a90[0][1].profit / a90[0][1].units)} a sale and it’s in stock. A short video or an ad under ${m(a90[0][1].profit / a90[0][1].units / 2)} per sale pays off.`);
      const pairs = (E.bundles(f.store, f.products, now).pairs ?? []) as { a: { name: string }; b: { name: string } }[];
      if (pairs.length) steps.push(`Bundle ${pairs[0].a.name} with ${pairs[0].b.name}: customers already buy them together.`);
      if (L.cash_total >= 100) steps.push(`Clear slow stock: ${m(L.cash_total)} is sitting on the shelf. Put it into what sells.`);
      if (!steps.length) return A('Your prices, stock and margins look healthy, so growth comes from more products or more visitors. Look at what’s trending in your niche, and test one new product a week.', undefined, ['What’s trending?', 'What are my top 5 products by profit?'], [{ label: 'Trends', href: '/trends' }]);
      return A('Here’s where your numbers say the money is:\n' + steps.slice(0, 5).map((s, i) => `${i + 1}. ${s}`).join('\n'), 'Picked from your own sales, stock, prices and fees; the biggest wins first.', ['Where am I losing money?', 'What should I reorder?', 'What’s trending?'], [LEAKS]);
    }

    case 'growth': {
      const first = f.firstSale ?? now, year = previousYear(k.period ?? { from: now - 30 * DAY, to: now, label: 'the last 30 days' });
      const a = f.agg(now - 30 * DAY, now, ids), b = f.agg(now - 60 * DAY, now - 30 * DAY, ids), c = change(a.revenue, b.revenue);
      if (!a.revenue && !b.revenue) return A(`No sales${about} in the last 60 days to compare.`);
      let text = c == null ? `${m(a.revenue)} in the last 30 days, with nothing in the 30 days before.` : `${Math.abs(c) < 0.03 ? 'Steady' : c > 0 ? 'Growing' : 'Shrinking'}${about}: ${m(a.revenue)} sales in the last 30 days, ${changeWord(c)} on the 30 days before. Profit ${m(a.profit)}, was ${m(b.profit)}.`;
      if (first <= now - 180 * DAY) {
        const q = f.agg(now - 90 * DAY, now, ids), pq = f.agg(now - 180 * DAY, now - 90 * DAY, ids);
        if (pq.revenue) text += `\nOver 3 months: ${m(q.revenue)}, ${changeWord(change(q.revenue, pq.revenue))} on the 3 months before.`;
      }
      if (first <= year.from + DAY) {
        const p = k.period ?? { from: now - 30 * DAY, to: now, label: 'the last 30 days' }, x = f.agg(p.from, p.to, ids), y = f.agg(year.from, year.to, ids);
        text += y.revenue ? `\nAgainst last year: ${m(x.revenue)} ${inP(p)}, ${changeWord(change(x.revenue, y.revenue))} on the same days a year ago.` : '';
      } else if (/year|yoy/.test(t)) text += `\nI can’t compare with last year yet: your sales here start on ${dayLabel(first)}. Import an older file and I will.`;
      return A(text, undefined, ['Which products are growing?', 'Which products are falling?', 'What will I sell next month?']);
    }

    case 'growing':
    case 'fading': {
      const up = intent === 'growing', cur = f.aggBy(now - 28 * DAY, now, (s) => s.pid, ids), old = f.aggBy(now - 56 * DAY, now - 28 * DAY, (s) => s.pid, ids);
      const rows = [...new Set([...cur.keys(), ...old.keys()])]
        .filter(f.active)
        .map((id) => ({ p: f.byId.get(id)!, a: cur.get(id)?.units ?? 0, b: old.get(id)?.units ?? 0 }))
        .filter((r) => (up ? r.a >= 6 && r.a >= r.b * 1.25 : r.b >= 6 && r.a <= r.b * 0.75))
        .sort((x, y) => (up ? y.a - y.b - (x.a - x.b) : y.b - y.a - (x.b - x.a)));
      if (!rows.length) return A(`No product${about} is clearly ${up ? 'growing' : 'falling'}: sales are steady against the 4 weeks before.`, undefined, ['What are my best sellers?', 'What’s not selling?']);
      return A(
        `${plural(rows.length, 'product')} clearly ${up ? 'growing' : 'falling'}${about}, last 4 weeks against the 4 before:\n` +
          list(rows.slice(0, 6).map((r) => `${r.p.name}: ${fmtNum(r.a)} sold, was ${fmtNum(r.b)}${!up && r.p.stock_known && r.p.stock_qty <= 0 ? ' (sold out)' : ''}`)) + andMore(rows.length, 6) +
          (up ? '\nMake sure these don’t run out.' : '\nCheck the price against competitors, the listing, and new reviews.'),
        'Only products with at least 6 sales in one of the two periods, so one lucky sale doesn’t count.', [up ? 'What should I reorder?' : 'What’s not selling?', up ? 'Which products are falling?' : 'Which products are growing?'],
      );
    }

    case 'months': {
      const by = f.aggBy(0, now, (s) => new Date(s.when).toISOString().slice(0, 7), ids), nowKey = new Date(now).toISOString().slice(0, 7);
      const rows = [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12);
      if (!rows.length) return A(`No sales${about} yet.`);
      const startKey = f.firstSale && new Date(f.firstSale).getUTCDate() > 1 ? new Date(f.firstSale).toISOString().slice(0, 7) : '';
      const full = rows.filter(([mo]) => mo !== nowKey && mo !== startKey), worst = /\b(worst|weakest|lowest)\b/.test(t);
      const pick = [...full].sort((a, b) => (worst ? a[1].revenue - b[1].revenue : b[1].revenue - a[1].revenue))[0];
      const nameOf = (mo: string) => new Date(`${mo}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      return A(
        (pick ? `${worst ? 'Weakest' : 'Best'} month${about}: ${nameOf(pick[0])} with ${m(pick[1].revenue)} sales and ${m(pick[1].profit)} profit.\n` : '') +
          list(rows.map(([mo, a]) => `${nameOf(mo)}${mo === nowKey ? ' (so far)' : mo === startKey ? ' (not a full month)' : ''}: ${m(a.revenue)}, ${m(a.profit)} profit`)),
        'Only full months compete for best and weakest.', ['Am I growing?', 'What will I sell next month?'], [MONEY],
      );
    }

    case 'margin_list': {
      const n = Number(/(\d+)\s*(%|percent)/.exec(t)?.[1]), over = /\b(over|above|more|higher)\b/.test(t);
      if (!/\bmargin|\bprofit|\bkeep|\bearn/.test(t) || !(n >= 0)) return null;
      const rows = [...f.aggBy(now - 90 * DAY, now, (s) => s.pid, ids).entries()].filter(([id, a]) => f.active(id) && a.revenue > 0 && !a.costMissingUnits).map(([id, a]) => ({ p: f.byId.get(id)!, r: a.profit / a.revenue, a })).filter((x) => (over ? x.r * 100 > n : x.r * 100 < n)).sort((a, b) => (over ? b.r - a.r : a.r - b.r));
      if (!rows.length) return A(`No product${about} that sold in the last 90 days keeps ${over ? 'more' : 'less'} than ${n}% after fees.`, undefined, ['What are my lowest-margin products?']);
      return A(`${plural(rows.length, 'product keeps', 'products keep')} ${over ? 'more' : 'less'} than ${n}% of the price after cost and fees:\n` + list(rows.slice(0, 8).map((x) => `${x.p.name}: ${fmtPct(x.r)}, ${m(x.a.profit / x.a.units)} a sale`)) + andMore(rows.length, 8), 'From what each product really sold for in the last 90 days.', ['Where am I losing money?', `What price should I charge for ${rows[0].p.name}?`], [LEAKS]);
    }

    case 'supplier_speed': {
      if (single) return A(`${single.supplier || 'The supplier'} takes about ${plural(single.lead_time_days ?? 7, 'day')} to deliver ${single.name}.`, undefined, ['What should I reorder?'], [{ label: 'Open product', href: `/product/${single.id}` }]);
      const by = new Map<string, number[]>();
      for (const p of inScope) if (p.supplier) by.set(p.supplier, [...(by.get(p.supplier) ?? []), p.lead_time_days ?? 7]);
      if (!by.size) return A('No supplier is set on your products yet. Add it under Edit on a product, and I can compare them.');
      const fast = /\b(fast|quick)/.test(t), rows = [...by].map(([s, d]) => ({ s, d: Math.round(d.reduce((x, y) => x + y, 0) / d.length), n: d.length })).sort((a, b) => (fast ? a.d - b.d : b.d - a.d));
      return A(`Delivery time by supplier, ${fast ? 'fastest' : 'slowest'} first:\n` + list(rows.slice(0, 8).map((r) => `${r.s}: ${plural(r.d, 'day')} (${plural(r.n, 'product')})`)) + andMore(rows.length, 8), 'From the delivery time on each product. Change it under Edit if a supplier got faster or slower.', ['What should I reorder?', 'What’s on the way?']);
    }

    case 'priciest': {
      const low = /\b(cheapest|least expensive|lowest)\b/.test(t), rows = inScope.filter((p) => p.sell_price > 0).sort((a, b) => (low ? a.sell_price - b.sell_price : b.sell_price - a.sell_price));
      if (!rows.length) return A('No prices set yet.');
      return A(`Your ${low ? 'cheapest' : 'most expensive'} products${about}:\n` + list(rows.slice(0, 5).map((p) => `${p.name}: ${m(p.sell_price)}`)), undefined, ['What are my lowest-margin products?', 'What are my best sellers?']);
    }

    case 'count': {
      const sold = f.aggBy(now - 30 * DAY, now, (s) => s.pid, ids).keys(), soldNow = [...sold].filter(f.active).length, out = inScope.filter((p) => p.stock_known && p.stock_qty <= 0).length;
      return A(`You have ${plural(inScope.length, 'product')}${about}. ${fmtNum(soldNow)} sold in the last 30 days${out ? `, and ${fmtNum(out)} ${out === 1 ? 'is' : 'are'} sold out` : ''}.`, undefined, ['What’s not selling?', 'What’s out of stock?', 'How much is my stock worth?'], [{ label: 'Stock', href: '/inventory' }]);
    }

    case 'have': {
      const under = /\b(?:less|fewer|under|below) than (\d+)\b/.exec(t);
      if (under) {
        const n = Number(under[1]), rows = inScope.filter((p) => p.stock_known && p.stock_qty < n).sort((a, b) => a.stock_qty - b.stock_qty || b.sell_price - a.sell_price);
        if (!rows.length) return A(`No product${about} has fewer than ${n} left.`);
        return A(`${plural(rows.length, 'product has', 'products have')} fewer than ${n} left${about}:\n` + list(rows.slice(0, 10).map((p) => `${p.name}: ${p.stock_qty <= 0 ? 'sold out' : `${fmtNum(p.stock_qty)} left`}`)) + andMore(rows.length, 10), undefined, ['What should I reorder?'], [{ label: 'Stock', href: '/inventory' }]);
      }
      if (!target || target.kind === 'channel') return null;
      const known = inScope.filter((p) => p.stock_known), total = known.reduce((x, p) => x + Math.max(0, p.stock_qty), 0);
      if (!known.length) return A(`I don’t know yet: ${single ? 'it has' : 'they have'} no stock count.`, undefined, [], [{ label: 'Add stock counts', href: '/stock-counts?tab=stock' }]);
      if (single) {
        const sp = f.fc.get(single.id)?.stock_plan, way = single.incoming_qty ? `, and ${fmtNum(single.incoming_qty)} more on the way` : '';
        return A(`${total ? `${fmtNum(total)} left of ${single.name}${way}` : `${single.name} is sold out${way}`}.${sp?.stockout_in_days ? ` That lasts about ${plural(sp.stockout_in_days, 'day')}.` : ''}`, undefined, [`When will ${single.name} run out?`, `How did ${single.name} sell last month?`], [{ label: 'Open product', href: `/product/${single.id}` }]);
      }
      return A(`${fmtNum(total)} left across ${k.scope}:\n` + list([...known].sort((a, b) => b.stock_qty - a.stock_qty).slice(0, 8).map((p) => `${p.name}: ${p.stock_qty <= 0 ? 'sold out' : fmtNum(p.stock_qty)}`)) + andMore(known.length, 8), undefined, ['What should I reorder?']);
    }

    case 'event': {
      const all = E.upcomingEvents(now, 53) as { date: string; name: string; in_days: number }[];
      const word = /\b(black friday|cyber monday|christmas|xmas|valentine|mother|father|halloween|easter|singles|boxing)/.exec(t)?.[1];
      const ev = all.find((e) => e.name.toLowerCase().includes(word === 'xmas' ? 'christmas' : word ?? '')) ?? all[0];
      if (!ev) return null;
      const best = [...f.aggBy(now - 60 * DAY, now, (s) => s.pid, ids).entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 20).map(([id]) => f.fc.get(id)).filter((it): it is FcItem => !!it?.stock_plan);
      const short = best.filter((it) => it.product.stock_known && it.stock_plan!.stockout_in_days != null && it.stock_plan!.stockout_in_days <= ev.in_days + 2);
      let text = `${ev.name} is ${inDays(ev.in_days)}, on ${dayLabel(ev.date)}.`;
      if (ev.in_days > 90) text += ' Too early to stock up; ask me again about 6 weeks before.';
      else if (short.length) {
        text += ` ${plural(short.length, 'best seller')} won’t last until then with today’s stock:\n` + list(short.slice(0, 6).map((it) => `${it.product.name}: ${it.stock_plan!.stockout_in_days ? `${plural(it.stock_plan!.stockout_in_days, 'day')} left` : 'sold out'}${it.product.incoming_qty ? `, ${fmtNum(it.product.incoming_qty)} on the way` : `, delivery takes ${plural(it.product.lead_time_days ?? 7, 'day')}`}`)) + andMore(short.length, 6) + '\nOrder early: suppliers get slow before big sales.';
      } else text += ' Your 20 best sellers have enough stock for normal sales until then. If you expect a rush, order extra of your top products.';
      return A(text, 'Checks the 20 products that brought in most in the last 60 days against today’s stock.', ['What should I reorder?', 'What are my top 5 products?'], [ORDERS]);
    }

    case 'accuracy': {
      const it = single ? f.fc.get(single.id) : null, acc = single ? it?.forecast?.accuracy ?? null : f.F.store.accuracy;
      if (acc == null) return A(`There isn’t enough history${about} to test the forecast yet. It needs about 8 weeks of sales.`);
      return A(`${single ? `For ${single.name}` : 'For your whole store'}, the forecast was ${fmtPct(acc)} right when I tested it on your past weeks. ${single ? '' : 'Single products swing more, above all slow sellers. '}Use it for ordering, and look again each week.`, 'I hide your latest weeks, forecast them from the ones before, and compare with what really sold.', ['What will I sell next week?', 'What should I reorder?']);
    }

    case 'fact': {
      if (!target || target.kind === 'channel') return null;
      const rows = inScope.slice(0, 8);
      const line = (p: LocalProduct) => `sells for ${m(p.sell_price)}, ${p.cost_price ? `you pay ${m(p.cost_price)}` : 'cost not set'}${p.supplier ? `, from ${p.supplier}` : ''}`;
      if (single) {
        const ue = f.unitEconomics(single, now - 90 * DAY, now);
        return A(`${single.name} ${line(single)}.${ue && single.cost_price ? ` After fees you keep about ${m(ue.profit)} a sale.` : ''}`, undefined, [`What price should I charge for ${single.name}?`, `What if I raise ${single.name} by 10%?`], [{ label: 'Open product', href: `/product/${single.id}` }]);
      }
      const from = [...new Set(inScope.map((p) => p.supplier).filter(Boolean))];
      if (/\b(who|where|supplier)\b/.test(t) && from.length) return A(`${from.length === 1 ? `All ${k.scope.replace(/^the /, '')} come` : `${k.scope.charAt(0).toUpperCase()}${k.scope.slice(1)} come`} from ${from.slice(0, 4).join(', ')}.`, undefined, ['Which supplier is slowest?', 'What should I reorder?']);
      return A(list(rows.map((p) => `${p.name}: ${line(p)}`)) + andMore(inScope.length, 8));
    }
  }
}

/** The same days a year earlier. */
function previousYear(p: Period): Period {
  return p.label === 'all time' ? previousPeriod(p, p.to) : { from: p.from - 364 * DAY, to: p.to - 364 * DAY, label: 'the same days last year' };
}

const DEFINITIONS: [RegExp, string, string[]?, { label: string; href: string }?][] = [
  [/break[- ]?even/, 'Break-even is the point where a sale makes nothing and loses nothing. Your break-even ROAS is the price divided by what a sale leaves before ads: below it, ads lose money.', ['How much can I spend on ads?'], { label: 'Profit calculator', href: '/calculator' }],
  [/roas/, 'ROAS is sales divided by ad spend: $300 of sales from $100 of ads is a ROAS of 3. Whether 3 is good depends on your margin, so check your break-even.', ['How much can I spend on ads?'], { label: 'Profit calculator', href: '/calculator' }],
  [/overstock/, 'Overstocked means you have more than 12 weeks of stock at today’s pace. It isn’t lost, but the cash is stuck: pause reordering it.', ['What’s not selling?']],
  [/dead stock/, 'Dead stock is what you hold but nobody bought in the last 30 days. Bundle it, discount it, or list it somewhere else.', ['What’s not selling?']],
  [/safety stock/, 'Safety stock is the few extra units in each order, so a busy week or a late delivery doesn’t leave you sold out.', ['What should I reorder?']],
  [/(good|normal|healthy|average) (profit )?margin/, 'As a rule of thumb, keep 25% or more after the product and fees. Under 10% is thin, because one return wipes out several sales, and 35% or more leaves room for ads.', ['What are my lowest-margin products?', 'What is my margin?']],
  [/margin/, 'Margin is the part of the price you keep after paying for the product and the platform’s fee. At a $20 price with $6 left, it’s 30%.', ['What is my margin?', 'What are my lowest-margin products?']],
  [/aov|average order/, 'Average order value is your sales divided by the number of orders. Bundles and “add one more” offers raise it.', ['What’s my average order value?', 'Which products sell together?']],
  [/drop ?ship/, 'Dropshipping means your supplier ships straight to the customer and you hold no stock. I then warn you when the supplier is running out instead of telling you to order.', ['What needs my attention?']],
  [/lead time/, 'Lead time is how many days a supplier needs to deliver. I use it to work out the last day you can order without selling out.', ['Which supplier is slowest?']],
  [/sku/, 'A SKU is your own short code for a product, like MUG-BLUE. It tells variants apart when you import files.', ['How many products do I have?']],
  [/leak/, 'A profit leak is money that slips away unnoticed: a price below cost after fees, an old discount left on, sell-outs, or cash in stock nobody buys.', ['Where am I losing money?'], LEAKS],
];
