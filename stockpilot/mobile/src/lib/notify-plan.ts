/** Works out which notifications to schedule, and when. No phone calls in here, so it can be tested. */
import type { AlertReport } from '@/local/brain/alerts';

import type { Prefs } from './prefs';

const DAY = 86_400_000;
export interface Job {
  title: string;
  body: string;
  url: string;
  date: Date;
}

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function planNotifications(
  report: Pick<AlertReport, 'digest' | 'reminders' | 'products' | 'last_sale'>,
  p: Pick<Prefs, 'digest' | 'digestDay' | 'orderReminders' | 'salesReminder' | 'backupReminder' | 'hour' | 'lastBackup'>,
  now: Date,
): Job[] {
  if (!report.products) return [];
  const jobs: Job[] = [];
  const at = (d: Date) => {
    const x = new Date(d);
    x.setHours(p.hour, 0, 0, 0);
    return x;
  };
  /** The next given weekday at the chosen hour. The same day however often the app is opened, so a nudge can't keep moving away. */
  const next = (weekday: number) => {
    const d = at(now);
    d.setDate(d.getDate() + ((weekday - now.getDay() + 7) % 7));
    if (d <= now) d.setDate(d.getDate() + 7);
    return d;
  };
  if (p.digest) {
    // The next four. The first carries this week's numbers if it's close; later ones just invite a look.
    const first = next(p.digestDay);
    for (let w = 0; w < 4; w++) {
      const date = new Date(first);
      date.setDate(first.getDate() + 7 * w);
      const fresh = w === 0 && date.getTime() - now.getTime() < 3.5 * DAY;
      jobs.push({
        ...(fresh ? report.digest : { title: `Your ${DAYS[p.digestDay]} plan is ready`, body: 'See how last week went, what to reorder and what needs you this week.' }),
        url: '/ai/weekly-plan', date,
      });
    }
  }
  if (p.orderReminders) {
    for (const r of report.reminders) {
      const date = at(new Date(`${r.date}T12:00:00`));
      if (date > now) jobs.push({ title: r.title, body: r.body, url: '/orders', date });
    }
  }
  if (p.salesReminder && report.last_sale) {
    // Sale times are the seller's own clock written as UTC: read the day back the same way.
    const due = at(new Date(`${report.last_sale.slice(0, 10)}T12:00:00`));
    due.setDate(due.getDate() + 8);
    jobs.push({
      title: 'Time to add your new sales', body: 'Your newest sale in the app is over a week old. Import the latest file and your reorder dates are right again.',
      url: '/import', date: due > now ? due : next(4),
    });
  }
  if (p.backupReminder) {
    const due = p.lastBackup === null ? null : at(new Date(p.lastBackup + 30 * DAY));
    jobs.push({
      title: 'Save a backup of your store', body: 'Your data lives only on this phone. One tap keeps a copy safe.',
      url: '/settings/backup', date: due && due > now ? due : next(6),
    });
  }
  return jobs;
}
