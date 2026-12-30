/**
 * Two more kinds of question for Ask StockPilot: how to do something in the app ("how do I import my sales?"),
 * and a few decisions sellers ask about (what to advertise, another channel, the biggest costs).
 */
import { Engine as E, type LocalProduct } from '../engine';
import { moneyReport } from '../ledger';
import type { Answer } from './ask';
import { channelName, DAY, type Facts, fmtMoney, fmtNum, fmtPct, plural } from './facts';
import type { Kit } from './more-answers';

export type GuideIntent = 'app' | 'advertise' | 'new_channel' | 'costs' | 'per_day' | 'missing';

type Link = { label: string; href: string };
const IMPORT: Link = { label: 'Import sales', href: '/import' }, CONNECT: Link = { label: 'Connect', href: '/connect' }, SETTINGS: Link = { label: 'Settings', href: '/settings' }, BACKUP: Link = { label: 'Backup and restore', href: '/settings/backup' }, NOTIFY: Link = { label: 'Notifications', href: '/settings/notifications' }, STOCK: Link = { label: 'Stock', href: '/inventory' }, ORDERS: Link = { label: 'Supplier orders', href: '/orders' };

const HOW = String.raw`\b(how (do|can|would|should) (i|you|we)|how to|where (do|can) (i|you)|where (is|are)|can (i|you)|is it possible to|i (want|need) to|help me)\b.*`;
const how = (re: string) => new RegExp(HOW + re);

/** Questions about the app itself, answered in two sentences with a button to the right screen. */
const APP: [RegExp, string, Link[], string[]?][] = [
  [how(String.raw`\b(undo|revert|take back|cancel|reverse|remove|delete)\b.*\b(import|upload|file)s?\b`), 'In Settings → Export, undo and delete, tap “Undo the last import”. Its sales and new products go away, and your stock goes back.', [{ label: 'Undo an import', href: '/settings/data' }]],
  [how(String.raw`\b(restore|bring back|unarchive|recover)\b.*\bproducts?\b`), 'In Settings → Export, undo and delete, open Archived products and tap the one you want. It comes back with its sales history.', [{ label: 'Archived products', href: '/settings/archived' }]],
  [/\b(dark|light|night) (mode|theme)\b|\b(change|switch|pick)\b.*\b(theme|colou?rs?)\b|\b(text|font)( size)?\b.*\b(big\w*|small\w*|larg\w*|size)\b|\b(big\w*|small\w*|larg\w*) (text|font|letters)\b/, 'In Settings → Appearance you can pick dark, light or the same as your phone, change the text size, and choose what Home shows.', [{ label: 'Appearance', href: '/settings/appearance' }]],
  [/\b(lock|password|passcode|pin code|fingerprint|face id)\b|\bhide\b.*\b(amounts?|money|numbers|figures|profit)\b/, 'In Settings → Privacy and lock you can open the app with your fingerprint, face or phone PIN, and hide every amount when someone is looking.', [{ label: 'Privacy and lock', href: '/settings/privacy' }]],
  [how(String.raw`\b(set|change|add|edit|remove)\b.*\b(goal|target)s?\b`), 'In Settings → Goal, tax and monthly costs. Home then shows how close you are this month.', [{ label: 'Set a goal', href: '/settings/money' }]],
  [how(String.raw`\b(add|save|set|change|edit|rename)\b.*\bsuppliers?\b.*\b(contact|whatsapp|phone|number|email|name|details|delivery)\b|${HOW}\b(contact|rename) .*\bsuppliers?\b`), 'In Settings → Suppliers, open the supplier. Add a WhatsApp number or email there, and “Send order” goes straight to them. You can also set how long they take to deliver.', [{ label: 'Suppliers', href: '/settings/suppliers' }]],
  [how(String.raw`\b(order|reorder|warn|remind)\w*\b.*\b(earlier|sooner|bigger|smaller|longer|less often)\b`), 'In Settings → Stock and reordering you choose how many weeks an order should last and how many spare days to keep. Every order date and amount follows.', [{ label: 'Stock and reordering', href: '/settings/stock' }]],
  [how(String.raw`\b(undo|remove|delete|take back)\b.*\bsales?\b`), 'Open the product and find the sale in its list. Sales you recorded by hand have an Undo button, and the stock goes back up.', [STOCK]],
  [how(String.raw`\b(record|enter|log|add)\b.*\bsales?\b`), 'For one sale, open the product and tap “Record sale”. For many, import the orders file from your shop.', [STOCK, IMPORT]],
  [how(String.raw`\b(connect|link|sync|integrat\w*|automatic\w*|by itself|api)\b.*\b(ebay|amazon|etsy|tiktok|walmart)\b`), 'eBay, Amazon, Etsy and TikTok Shop only let approved companies connect, so for those you bring in their orders file. It takes about 2 minutes, and nothing counts twice. Shopify, WooCommerce and Google Sheets can connect directly.', [IMPORT, CONNECT]],
  [how(String.raw`\b(connect|link|sync|integrat\w*|automatic\w*|by itself)\b.*\b(shopify|woo\w*|google|sheets?|shops?|stores?|sales|orders?|update\w*|import\w*|api)\b|\b(update|import)\b.*\b(automatic\w*|by itself)\b`), 'Shopify, WooCommerce and Google Sheets connect directly: set it up once, and new sales come in when you open the app. You find it under Settings → Connected shops and sheets.', [CONNECT]],
  [how(String.raw`\b(import|upload|load|get(?!.*\bmore\b))\b.*\b(sales|orders?|files?|data|csv|excel|spreadsheet|shop|store|ebay|amazon|shopify|etsy|tiktok)\b`), 'Download your orders file from your shop, then pick it in StockPilot. The import screen shows where to tap on eBay, Amazon, Shopify, Etsy and TikTok Shop, and any spreadsheet works too. Uploading the same file twice never counts a sale twice.', [IMPORT, CONNECT]],
  [how(String.raw`\b(archive|remove|delete|hide)\b.*\bproducts?\b`), 'Open the product, scroll down and tap “Archive product”. It leaves your lists and totals. Add a product with the same SKU later and its sales history comes back.', [STOCK]],
  [how(String.raw`\b(add|create|enter|new)\b.*\bproducts?\b`), 'In Stock, tap “+ Add”. A name and price are enough to start. Importing your sales adds products by itself.', [{ label: 'Add a product', href: '/product/edit' }, IMPORT]],
  [how(String.raw`\b(back ?up|restore|new phone|another phone|other phone|transfer|move)\b`), 'In Settings → Backup and restore, tap “Save a backup” and keep the file somewhere safe, such as your email or Drive. On the new phone, open the same screen, tap “Restore” and pick that file.', [BACKUP]],
  [how(String.raw`\b(cancel|stop|end|manage)\b.*\b(subscription|pro|plan|trial|membership)\b`), 'Subscriptions are managed by the store you bought it from: Google Play → Payments and subscriptions, or iPhone Settings → your name → Subscriptions. Your data stays in the app either way.', [SETTINGS]],
  [how(String.raw`\b(export|spreadsheet|excel|csv)\b`), 'Orders, forecasts, stock and profit leaks each have an “Export” button at the bottom of their screen. All your products and sales are under Settings → Export, undo and delete. Exports are part of Pro; a full backup is free.', [{ label: 'Export', href: '/settings/data' }, ORDERS]],
  [how(String.raw`\b(notifications?|reminders?|alerts?)\b`), 'In Settings → Notifications, turn them on and pick what you get, which day and what time: a weekly digest, order reminders, and nudges to add sales or save a backup.', [NOTIFY]],
  [how(String.raw`\bcurrency\b`), 'In Settings → Store profile, tap Currency and pick yours. It changes the symbol only; amounts aren’t converted.', [{ label: 'Currency', href: '/settings/currency' }]],
  [how(String.raw`\b(change|set|edit|update|add)\b.*\bfees?\b`), 'Settings → Selling fees. Set each platform’s percentage and fixed fee, and every profit figure updates.', [{ label: 'Selling fees', href: '/fees' }]],
  [how(String.raw`\b(add|enter|type|log)\b.*\b(ads?|advertising|shipping|other costs|expenses)\b`), 'In the Money report, tap “Add ads, shipping, other costs” under the month. What’s left updates at once.', [{ label: 'Money report', href: '/money' }]],
  [how(String.raw`\b(change|set|edit|update|add|enter|fix|correct|count)\b.*\b(stock|inventory|costs?|counts?|quantit\w+)\b`), 'Stock and costs lets you type them for many products at once. For one product, open it and use Quick update.', [{ label: 'Stock and costs', href: '/stock-counts?tab=stock' }]],
  [how(String.raw`\b(change|set|edit|update)\b.*\b(price|name|supplier|lead time|delivery time|details)\b`), 'Open the product and tap “Edit product”. You can change its name, price, cost, supplier and delivery time there.', [STOCK]],
  [how(String.raw`\b(track|mark|receive|place)\b.*\borders?\b|\bcan you (order|buy|reorder)\b|\border (it |them |stock )?for me\b`), 'I write the order for you, and you send it by WhatsApp or email from Supplier orders. Then tap “I’ve ordered this”: I track it, and “It arrived” adds it to your stock.', [ORDERS], ['What should I reorder?']],
  [/\b(delete|erase|wipe|clear|remove|reset)\b.*\b(my|all|the) (data|account|store|everything|info)\b|\bdelete everything\b|\bstart over\b/, 'Settings → Export, undo and delete → “Delete everything on this phone”. It can’t be undone, so save a backup first if you might want it back.', [{ label: 'Export, undo and delete', href: '/settings/data' }]],
  [/\b(is|are) (my |the |this )?(data|sales|info|information|numbers|store|app|it)\b.*\b(safe|private|secure|shared|sent|stored)\b|\bwho (can )?sees? my\b|\bprivacy\b|\bwhere is my data\b/, 'Your sales stay on this device. Nothing about your store is sent anywhere, and there are no ads or tracking. Save a backup now and then, because we have no copy to give you.', [{ label: 'Export, undo and delete', href: '/settings/data' }]],
  [/^(what('?s| is| does| do)?|tell me about|how much (is|does)|why)( do i get (with|in))? (stock ?pilot )?pro( plan| version)?( (cost|do|include|for))?\??$|\b(free|pro) (vs|or|versus|and) (free|pro)\b|\b(upgrade|subscription|pro plan|pro version)\b/, 'Pro forecasts 600 products instead of 200, shows every profit leak instead of the top 3, and adds a year of money reports, your money makers, what sells together and exports.', [{ label: 'See Pro', href: '/paywall' }]],
  [/\b(who|what) are you\b|\bare you (an? )?(ai|chat ?gpt|robot|bot|human|real|person)\b|\bwho made you\b/, 'I’m StockPilot. I work out answers from your own sales, stock and costs, on this device. I’m not a chatbot in the cloud, so I don’t guess: every number comes from your store.', [], ['What can you do?', 'What needs my attention?']],
  [/\bjoke\b|\bmake me laugh\b/, 'I told a dead-stock joke once. It didn’t move. Ask me “what’s not selling?” for the real ones.', [], ['What’s not selling?']],
];

/** Checked before every other rule, in this order. */
export const GUIDE_RULES: [GuideIntent, RegExp][] = [
  ['missing', /\b(without|no|missing|need(s)?( an?)?|add|don'?t have( an?)?|has no|have no)\b (their |my |any |an? )?(cost|costs|cost price|stock count|stock counts|price|prices)\b(?! (is|are|for|of|change|increase|rise|cut)\b)|\b(cost|costs|stock counts?)\b.*\bmissing\b/],
  ['advertise', /\b(which|what)\b.*\b(advertise|promote|push|boost|run ads (on|for)|ads (on|for)|market)\b(?!place)|\bwhat (deserves|is worth|should get) (ads?|advertising)\b/],
  ['new_channel', /\b(should|could|can|would|is it worth)\b.*\b(sell|list|selling|listing|start|try|expand|be)\b.*\b(on |to |with )?.*\b(ebay|amazon|etsy|shopify|tik ?tok|another (channel|platform|marketplace|site)|other (channels|platforms|marketplaces)|own (website|site))\b/],
  ['costs', /\bcash ?flow\b|\b(biggest|largest|main|top|total|highest|my|all) (costs?|expenses?|spending)\b|\bwhere does (my|the|all( my)?) money go\b|\bwhat (does|do|am) (i|it|my store) (spend|spending|cost)\b|\bexpenses\b|\bwhat am i spending\b/],
  ['per_day', /^(?!.*\b(should|do i need)\b).*\b(per|a|each|every) day\b(?!.*\b(which|best|worst)\b)|\bdaily (sales|revenue|average|profit|orders)\b|\baverage day\b/],
];

/** The app question this is, if any. */
export const appAnswer = (t: string) => APP.find(([re]) => re.test(t)) ?? null;

const list = (rows: string[]) => rows.map((r) => `• ${r}`).join('\n');

export interface AdPick { product: LocalProduct; keeps: number; rising: boolean }

/** Products worth paying to show: they keep enough per sale, already sell, aren't fading, and won't sell out. `wait` needs stock first. */
export function adPicks(f: Facts, ids: Set<number> | null = null): { good: AdPick[]; wait: AdPick[] } {
  const rows = f.F.items.flatMap((it) => {
    const p = it.product;
    if (it.locked || !it.stock_plan || !it.forecast || it.forecast.trend === 'declining' || (ids && !ids.has(p.id)) || p.cost_price <= 0) return [];
    const ue = f.unitEconomics(p, f.now - 90 * DAY, f.now);
    if (!ue || ue.units < 6 || ue.profit / ue.price < 0.25) return [];
    const rising = it.forecast.trend === 'rising', days = it.stock_plan.stockout_in_days;
    return [{ product: p, keeps: ue.profit, rising, score: ue.profit * Math.sqrt(ue.units) * (rising ? 1.4 : 1), enough: !p.stock_known || (p.stock_qty > 0 && (days == null || days > p.lead_time_days)) }];
  }).sort((x, y) => y.score - x.score);
  return { good: rows.filter((r) => r.enough).slice(0, 4), wait: rows.filter((r) => !r.enough).slice(0, 2) };
}

export function answerGuide(intent: GuideIntent, k: Kit): Answer | null {
  const { t, f, target, A } = k, now = f.now, m = (v: number) => fmtMoney(v, f.cur);
  const ids = target?.ids ?? null, about = k.scope ? ` for ${k.scope}` : '';

  switch (intent) {
    case 'app': {
      const a = appAnswer(t);
      return a && A(a[1], undefined, a[3] ?? ['What can you do?', 'What needs my attention?'], a[2]);
    }

    case 'advertise': {
      const { good, wait } = adPicks(f, ids);
      if (!good.length && !wait.length) return A(`Nothing${about} is a clear pick for ads yet. A product should keep at least 25% after fees, sell steadily and have stock. Raising a thin margin first makes ads pay.`, undefined, ['What are my lowest-margin products?', 'What should I improve?'], [{ label: 'Profit calculator', href: '/calculator' }]);
      return A(
        (good.length
          ? 'Best to advertise, because they leave room for ads, already sell, and have stock:\n' + list(good.map((r) => `${r.product.name}: keeps ${m(r.keeps)} a sale, so pay ${m(r.keeps / 2)} or less in ads per sale${r.rising ? '. Sales are rising' : ''}`))
          : 'Your best candidates for ads need stock first.') +
          (wait.length ? `\nRestock before you advertise: ${wait.map((r) => r.product.name).join(' and ')}.` : ''),
        'I looked for products that keep 25% or more after cost and fees, sold at least 6 in 90 days, aren’t slowing, and won’t sell out before new stock can arrive. Half the profit on ads leaves you the other half.',
        ['How much can I spend on ads?', 'Which day sells the most?'],
        [{ label: 'Profit calculator', href: '/calculator' }, { label: 'Write a listing', href: '/ai/listing' }],
      );
    }

    case 'new_channel': {
      const key = k.channel, mine = f.channels();
      const a = f.aggBy(now - 90 * DAY, now, (s) => s.pid, ids), fees = E.feeTable(f.store.user.fees);
      const best = [...a.entries()].filter(([id, x]) => f.active(id) && !x.costMissingUnits && x.units >= 3).sort((x, y) => y[1].profit - x[1].profit).slice(0, 3);
      if (key && mine.includes(key)) return null; // already there: its numbers answer better
      const options = (key ? [key] : ['ebay', 'amazon', 'etsy', 'tiktok', 'shopify']).filter((c) => !mine.includes(c));
      if (!options.length || !best.length) return null;
      const keep = (id: number, c: string) => { const x = a.get(id)!, price = x.revenue / x.units; return price - f.byId.get(id)!.cost_price - (price * fees[c].pct) / 100 - fees[c].fixed; };
      const now1 = (id: number) => a.get(id)!.profit / a.get(id)!.units;
      const pick = options.map((c) => ({ c, d: best.reduce((n, [id]) => n + keep(id, c) - now1(id), 0) })).sort((x, y) => y.d - x.d)[0];
      return A(
        `${key ? '' : `Of the channels you’re not on, ${channelName(pick.c)} keeps the most of each sale. `}At your current prices and typical ${channelName(pick.c)} fees (${fees[pick.c].pct}%${fees[pick.c].fixed ? ` + ${m(fees[pick.c].fixed)}` : ''}), your best products would leave:\n` +
          list(best.map(([id]) => `${f.byId.get(id)!.name}: ${m(keep(id, pick.c))} a sale (now ${m(now1(id))})`)) +
          `\n${pick.c === 'shopify' ? 'Your own shop has low fees but brings no buyers of its own, so allow for ads.' : pick.c === 'etsy' ? 'Etsy is for handmade, vintage and craft supplies, so check your products are allowed.' : 'Fees are only half of it: search your best seller there first to see the price others ask.'} Start with these before moving everything.`,
        'Uses your real selling prices from the last 90 days, what you pay per item, and typical fees for that channel (change them in Selling fees).',
        ['What are my best sellers?', 'How much are my fees?'], [{ label: 'Write a listing', href: '/ai/listing' }],
      );
    }

    case 'costs': {
      if (ids) return null;
      const p = k.period ?? { from: now - 30 * DAY, to: now, label: 'the last 30 days' }, a = f.agg(p.from, p.to);
      if (!a.revenue) return null;
      const months = moneyReport(f.store, now), own = months.find((r) => r.month === new Date(p.from).toISOString().slice(0, 7) && !!k.period && p.to - p.from <= 32 * DAY && new Date(p.from).getUTCDate() === 1);
      const rows: [string, number][] = [['Products (what you pay suppliers)', a.cost], ['Platform fees', a.fees]];
      if (own) rows.push(['Ads', own.ads], ['Shipping', own.shipping], ['Other', own.other]);
      const some = rows.filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]), left = a.revenue - some.reduce((n, [, v]) => n + v, 0);
      return A(
        `Out of ${m(a.revenue)} of sales (${p.label}):\n` + list(some.map(([l, v]) => `${l}: ${m(v)} (${fmtPct(v / a.revenue)})`)) + `\nThat leaves ${m(left)}, ${fmtPct(left / a.revenue)} of sales.` +
          (own?.ads || own?.shipping ? '' : ' Ads and shipping aren’t in here; add them by month in the Money report.') +
          (a.costMissingUnits ? `\n${plural(a.costMissingUnits, 'item')} sold with no cost price, so the real cost is higher.` : ''),
        undefined, ['Where am I losing money?', 'How much are my fees?'], [{ label: 'Money report', href: '/money' }],
      );
    }

    case 'per_day': {
      const from = Math.max(k.period?.from ?? now - 30 * DAY, f.firstSale ?? now), to = k.period?.to ?? now, days = Math.max(1, (to - from) / DAY);
      const a = f.agg(from, to, ids), ch = k.channel ? f.aggBy(from, to, (s) => f.channelOf(s), ids).get(k.channel) : a;
      if (!ch?.units) return null;
      const per = (v: number) => fmtNum(v / days, v / days < 10 ? 1 : 0);
      return A(
        `On an average day${about}: ${m(ch.revenue / days)} of sales, ${m(ch.profit / days)} profit after fees, ${per(ch.orders)} orders and ${per(ch.units)} items.`,
        `Averaged over ${k.period?.label ?? 'the last 30 days'}, days without sales included.`, ['Which day sells the most?', 'How is my store doing?'],
      );
    }

    case 'missing': {
      const stock = /\bstock|\bcount/.test(t), price = !stock && /\bprices?\b/.test(t) && !/\bcost/.test(t);
      const sold = f.aggBy(now - 90 * DAY, now, (s) => s.pid);
      const rows = f.products.filter((p) => (!ids || ids.has(p.id)) && (stock ? !p.stock_known : price ? !(p.sell_price > 0) : !(p.cost_price > 0))).sort((x, y) => (sold.get(y.id)?.revenue ?? 0) - (sold.get(x.id)?.revenue ?? 0));
      const what = stock ? 'stock count' : price ? 'price' : 'cost';
      if (!rows.length) return A(`Every product${about} has a ${what}${stock ? ', so reorder dates cover them all' : price ? '' : ', so your profit figures are complete'}.`, undefined, ['Where am I losing money?', 'What should I reorder?']);
      return A(
        `${plural(rows.length, 'product')}${about} ${rows.length === 1 ? 'has' : 'have'} no ${what}, best sellers first:\n` + list(rows.slice(0, 6).map((p) => p.name)) + (rows.length > 6 ? `\n…and ${fmtNum(rows.length - 6)} more` : '') +
          `\n${stock ? 'Add it and I can tell you when to reorder.' : price ? 'Add it on the product.' : 'Until you add it, their profit looks higher than it is.'}`,
        undefined, ['How is my store doing?'], [price ? STOCK : { label: stock ? 'Add stock counts' : 'Add costs', href: `/stock-counts?tab=${stock ? 'stock' : 'cost'}` }],
      );
    }
  }
}
