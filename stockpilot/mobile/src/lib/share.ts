import * as Clipboard from 'expo-clipboard';
import { Linking, Share } from 'react-native';

/** Opens the phone's share sheet (WhatsApp, email, text…). Where there isn't one, copies the text. Returns what happened. */
export async function shareText(message: string, title?: string): Promise<'shared' | 'copied' | 'dismissed'> {
  try {
    const r = await Share.share({ message, title });
    return r.action === Share.dismissedAction ? 'dismissed' : 'shared';
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') return 'dismissed'; // closed the browser's share sheet
    await Clipboard.setStringAsync(message);
    return 'copied';
  }
}

/** Opens a message to one contact: email for an address, WhatsApp for a phone number. False when it couldn't. */
export async function messageTo(contact: string, message: string, subject: string): Promise<boolean> {
  const digits = contact.replace(/\D/g, '').replace(/^00/, '');
  const url = contact.includes('@')
    ? `mailto:${encodeURIComponent(contact.trim()).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
    : digits.length >= 7
      ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
      : null;
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false; // no email app: the share sheet takes over
  }
}
