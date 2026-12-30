/** A Google Sheet, or a CSV or Excel file behind a link. */
import { call, problem, type Fetch } from './web';

/** The address the file itself is at, for the links people copy from Google, Dropbox and OneDrive. */
export function fileUrl(raw: string): string {
  const found = raw.trim().match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? (/^[\w-]+(\.[\w-]+)+\//.test(raw.trim()) ? `https://${raw.trim()}` : '');
  if (!found) throw problem('Paste the whole link. It starts with https://');
  const url = found.replace(/^http:/i, 'https:');
  let m = url.match(/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([\w-]+)/);
  if (m) return `https://docs.google.com/spreadsheets/d/e/${m[1]}/pub?output=xlsx`;
  m = url.match(/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)/);
  if (m) return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=xlsx`;
  m = url.match(/drive\.google\.com\/(?:file\/(?:u\/\d+\/)?d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]+)/);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  if (/docs\.google\.com\/(document|presentation|forms)/.test(url)) throw problem('This is a Google Doc or Form, not a Sheet. Open the sheet with your sales and copy its link.');
  if (/(^|\.)dropbox\.com\//.test(url.slice(8))) return `${url.replace(/([?&])(dl|raw)=\d&?/g, '$1').replace(/[?&]$/, '')}${/\?./.test(url.replace(/([?&])(dl|raw)=\d&?/g, '$1').replace(/[?&]$/, '')) ? '&' : '?'}dl=1`;
  if (/^https:\/\/(1drv\.ms|onedrive\.live\.com|[\w-]+\.sharepoint\.com)\//.test(url)) return /[?&]download=1/.test(url) ? url : `${url}${url.includes('?') ? '&' : '?'}download=1`;
  return url;
}

export const isGoogle = (url: string) => /^https:\/\/(docs|drive)\.google\.com\//.test(url);

export async function readLink(raw: string, fetch: Fetch): Promise<{ name: string; data: ArrayBuffer }> {
  const url = fileUrl(raw), google = isGoogle(url);
  const locked = problem(
    google
      ? 'Google says this sheet is private. In Google Sheets tap Share, set “Anyone with the link” to Viewer, then try again.'
      : 'This link opens a web page or needs a sign-in, not a file. Make sure anyone with the link can download it.',
    'private',
  );
  const res = await call(fetch, url);
  if (res.status === 401 || res.status === 403) throw locked;
  if (res.status === 404 || res.status === 410) throw problem('There’s no file at this link any more. Copy the link again.');
  if (!res.ok) throw problem(`The link answered with an error (${res.status}). Try again in a few minutes.`);
  const data = await res.arrayBuffer();
  if (!data.byteLength) throw problem('The file behind this link is empty.');
  if (data.byteLength > 25 * 1024 * 1024) throw problem('This file is over 25 MB. Link one with a shorter date range.');
  const start = String.fromCharCode(...new Uint8Array(data.slice(0, 300))).trimStart().toLowerCase();
  if (/^(\u00ef\u00bb\u00bf)?<(!doctype html|html)/.test(start)) throw locked;
  const given = res.headers.get('content-disposition') ?? '';
  let name = given.match(/filename\*=(?:UTF-8'')?"?([^";]+)/i)?.[1] ?? given.match(/filename="?([^";]+)/i)?.[1] ?? '';
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep it as it came.
  }
  return { name: name.trim() || (google ? 'Google Sheet' : decodeURI(url.split(/[?#]/)[0].split('/').pop() || 'Linked file')), data };
}
