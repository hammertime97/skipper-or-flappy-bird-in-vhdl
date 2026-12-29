import { Children, type ReactNode } from 'react';
import { StyleSheet, Text as Plain, type TextProps, type TextStyle } from 'react-native';

import { maskMoney } from '@/lib/mask';
import { usePrefs } from '@/lib/prefs';

/** A text style at the size picked in Settings. */
export function scaled(style: TextProps['style'], by: number): TextProps['style'] {
  if (by === 1) return style;
  const s: TextStyle = StyleSheet.flatten(style) ?? {};
  return { ...s, ...(s.fontSize ? { fontSize: s.fontSize * by } : {}), ...(s.lineHeight ? { lineHeight: s.lineHeight * by } : {}) };
}

/** Joins the pieces first ("$" and "12" can be separate children), then hides the amounts. */
function hidden(children: ReactNode): ReactNode {
  const out: ReactNode[] = [];
  Children.forEach(children, (x) => {
    if (typeof x === 'string' || typeof x === 'number') {
      const last = out.length - 1;
      if (typeof out[last] === 'string') out[last] = `${out[last]}${x}`;
      else out.push(String(x));
    } else if (x !== null && x !== undefined && typeof x !== 'boolean') out.push(x);
  });
  return out.map((x) => (typeof x === 'string' ? maskMoney(x) : x));
}

/** Every text in the app: follows the text size and "hide amounts" from Settings. */
export function Text({ style, children, accessibilityLabel, ...props }: TextProps) {
  const { text, hide } = usePrefs();
  return (
    <Plain {...props} accessibilityLabel={hide && accessibilityLabel ? maskMoney(accessibilityLabel) : accessibilityLabel} style={scaled(style, text)}>
      {hide ? hidden(children) : children}
    </Plain>
  );
}
