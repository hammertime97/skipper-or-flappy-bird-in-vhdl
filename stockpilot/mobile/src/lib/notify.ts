/**
 * Phone notifications without a server: the app schedules them on the phone itself each time it
 * works out the alerts (when it opens or the data changes). A weekly digest, an "order today" reminder
 * on the day each supplier order is due, and nudges to add new sales or save a backup. What gets sent,
 * and when, is picked under Settings → Notifications.
 */
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { maskMoney } from './mask';
import { getPrefs } from './prefs';
import { planNotifications } from './notify-plan';
import { tokenStore } from './token-store';
import type { AlertReport } from './types';

const KEY = 'stockpilot.notifications'; // "on" | "off"
const CHANNEL = 'alerts';

export const notificationsSupported = Platform.OS !== 'web';

if (notificationsSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export async function notificationsOn(): Promise<boolean> {
  if (!notificationsSupported) return false;
  if ((await tokenStore.get(KEY)) !== 'on') return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Asks the phone for permission (once) and turns the alerts on. Returns whether they're on. */
export async function turnOnNotifications(): Promise<boolean> {
  if (!notificationsSupported) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Digest and reminders',
      // eslint-disable-next-line import/namespace -- re-exported enum the lint rule can't see
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (!granted && canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
  await tokenStore.set(KEY, granted ? 'on' : 'off');
  lastSchedule = '';
  return granted;
}

export async function turnOffNotifications() {
  await tokenStore.set(KEY, 'off');
  lastSchedule = '';
  if (notificationsSupported) await Notifications.cancelAllScheduledNotificationsAsync();
}

let lastSchedule = '';

/** Replaces the scheduled notifications with ones built from the latest alerts and the choices in Settings. */
export async function scheduleNotifications(report: AlertReport): Promise<number> {
  if (!(await notificationsOn())) return 0;
  const prefs = getPrefs();
  const key = JSON.stringify([report.digest, report.reminders, report.last_sale, prefs, new Date().toDateString()]);
  if (key === lastSchedule) return -1;
  lastSchedule = key;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const jobs = planNotifications(report, prefs, new Date());
  for (const j of jobs) {
    await Notifications.scheduleNotificationAsync({
      // Amounts stay hidden on the lock screen too, when they're hidden in the app.
      content: { title: prefs.hide ? maskMoney(j.title) : j.title, body: prefs.hide ? maskMoney(j.body) : j.body, data: { url: j.url } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: j.date, channelId: CHANNEL },
    });
  }
  return jobs.length;
}

/** One notification in two seconds, so the seller can see that they work. */
export async function sendTestNotification() {
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Notifications work ✓', body: 'This is how StockPilot will tell you when something needs you.', data: { url: '/alerts' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(Date.now() + 2000), channelId: CHANNEL },
  });
}

/** Opens the right screen when a notification is tapped (also when it started the app). */
export function listenForTaps(): () => void {
  if (!notificationsSupported) return () => {};
  const open = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url !== 'string' || !url.startsWith('/')) return;
    // Give the navigator a moment when the tap is what started the app.
    setTimeout(() => {
      try {
        router.push(url as never);
      } catch {
        // Not ready to navigate: the app stays on Home, which shows the same alerts.
      }
    }, 300);
  };
  void Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) {
      open(r);
      void Notifications.clearLastNotificationResponseAsync?.();
    }
  });
  const sub = Notifications.addNotificationResponseReceivedListener(open);
  return () => sub.remove();
}
