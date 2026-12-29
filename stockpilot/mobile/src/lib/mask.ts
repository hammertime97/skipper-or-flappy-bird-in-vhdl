/** Hides amounts of money in any text, for "Hide amounts" in Settings. */
let currency = 'USD';
let re: RegExp | null = null;

export function setMaskCurrency(code: string) {
  if (code !== currency) re = null;
  currency = code;
}

function pattern(): RegExp {
  if (re) return re;
  const marks = new Set([currency]);
  for (const locale of [undefined, 'en-US']) {
    for (const currencyDisplay of ['symbol', 'narrowSymbol'] as const) {
      try {
        const s = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(1).replace(/[\p{Nd}\s\u200e\u200f]/gu, '');
        if (s) marks.add(s);
      } catch {
        // This phone doesn't know the narrow form.
      }
    }
  }
  const any = [...marks].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const amount = String.raw`\p{Nd}(?:[\p{Nd}.,٬٫’\u00a0\u202f]*\p{Nd})?(?:[kKmM](?!\p{L}))?`;
  return (re = new RegExp(`(?<!\\p{L})(${any})([\\s\\u00a0]?)[-−]?${amount}|${amount}([\\s\\u00a0]?)(${any})(?!\\p{L})`, 'gu'));
}

/** "Sales $2,801 (12 items)" becomes "Sales $••• (12 items)". */
export const maskMoney = (text: string): string =>
  text.replace(pattern(), (_m, before?: string, gap1?: string, gap2?: string, after?: string) => (before ? `${before}${gap1 ?? ''}•••` : `•••${gap2 ?? ''}${after}`));
