import { useColorScheme as usePhoneScheme } from 'react-native';

import { usePrefs } from '@/lib/prefs';

/** Light or dark: what the seller picked in Settings, else what the phone uses. */
export function useColorScheme(): 'light' | 'dark' {
  const phone = usePhoneScheme(), { theme } = usePrefs();
  return theme === 'system' ? (phone === 'dark' ? 'dark' : 'light') : theme;
}
