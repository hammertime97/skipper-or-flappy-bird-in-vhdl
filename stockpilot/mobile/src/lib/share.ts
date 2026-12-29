import * as Clipboard from 'expo-clipboard';
import { Share } from 'react-native';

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
