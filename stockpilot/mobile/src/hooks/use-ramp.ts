import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { getPrefs } from '@/lib/prefs';

// Asked once, before anything moves. People who turn animations off get the finished picture at once.
let still = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => {
  still = v;
}, () => undefined);

/** Goes from 0 to 1 over `ms`, slowing down at the end, and starts again when `key` changes. */
export function useRamp(key: unknown, ms = 900): number {
  const [state, setState] = useState<{ key: unknown; t: number }>({ key, t: 0 });
  useEffect(() => {
    let frame = 0, start = 0;
    const tick = (now: number) => {
      start ||= now;
      const x = still || !getPrefs().motion ? 1 : Math.min(1, (now - start) / ms);
      setState({ key, t: 1 - (1 - x) ** 3 });
      if (x < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, ms]);
  return state.key === key ? state.t : 0;
}
