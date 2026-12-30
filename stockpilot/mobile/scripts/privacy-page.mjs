/**
 * Turns docs/launch/privacy-policy.md into a web page for the store listing and the app's "Privacy policy" link.
 *     node scripts/privacy-page.mjs web-demo/privacy.html
 * With CONTACT_EMAIL in the environment, questions go there instead of the support page.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const email = (process.env.CONTACT_EMAIL ?? '').trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) =>
  esc(s)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
const source = readFileSync(new URL('../../docs/launch/privacy-policy.md', import.meta.url), 'utf8');
const blocks = (email ? source.replace(/Questions: \[.*?\]\(.*?\)/, `Questions: [${email}](mailto:${email})`) : source).trim().split(/\n\s*\n/);
const body = blocks
  .map((b) => {
    const h = b.match(/^(#+) (.*)$/);
    if (h) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
    if (b.startsWith('- ')) return `<ul>${b.split(/\n(?=- )/).map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${inline(b)}</p>`;
  })
  .join('\n');
if (/\[your/.test(body)) throw new Error('The policy still has something to fill in.');
writeFileSync(
  process.argv[2],
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StockPilot Privacy Policy</title><style>:root{color-scheme:light dark}body{font:17px/1.6 system-ui,sans-serif;max-width:42rem;margin:0 auto;padding:2rem 1.25rem 4rem}h1{font-size:1.8rem;line-height:1.2}h2{font-size:1.2rem;margin-top:2rem}li{margin:.4rem 0}</style></head><body>\n${body}\n</body></html>\n`,
);
