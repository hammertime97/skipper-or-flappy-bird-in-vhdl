import { Alert, Platform } from 'react-native';

/** Asks before something that can't be undone. React Native's Alert does nothing in a browser, so the web demo uses the browser's own dialog. */
export function confirm({ title, body, action, onYes }: { title: string; body: string; action: string; onYes: () => void }) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm(`${title}\n\n${body}`)) onYes();
    return;
  }
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onYes },
  ]);
}
