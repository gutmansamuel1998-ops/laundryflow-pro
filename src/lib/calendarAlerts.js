// Which phone alerts the Laundry Calendar wants. Pure: no React, no platform code.
import { addDays, format, startOfDay } from "date-fns";
import { expandSchedules } from "./calendarSchedule.js";
import { MIN_LEAD_MS, NOTIFICATION_KIND, SESSION_ROUTE, notificationId } from "./notificationPlan.js";

export const CALENDAR_ALERT_HOUR = 9; // phone's local time
export const CALENDAR_ALERT_TITLE = "Laundry day";
// A phone holds a limited number of pending alerts, so only the next few days are scheduled.
// Opening the app tops them up.
export const MAX_CALENDAR_ALERTS = 10;
const HORIZON_DAYS = 90;

// `busy` means a load is already under way, so today needs no reminder.
export function planCalendarAlerts({ schedules, now, busy = false }) {
  const today = startOfDay(new Date(now));
  const todayKey = format(today, "yyyy-MM-dd");
  const byDate = new Map();
  expandSchedules(schedules, { from: today, to: addDays(today, HORIZON_DAYS) }).forEach((entry) => {
    if (entry.reminder_enabled === false || entry.completed || !entry.date || entry.date < todayKey) return;
    if (busy && entry.date === todayKey) return;
    const labels = byDate.get(entry.date) || [];
    if (entry.label) labels.push(entry.label);
    byDate.set(entry.date, labels);
  });

  return [...byDate]
    .map(([date, labels]) => ({ date, labels, at: new Date(`${date}T00:00:00`).setHours(CALENDAR_ALERT_HOUR) }))
    .filter((d) => d.at > now + MIN_LEAD_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_CALENDAR_ALERTS)
    .map(({ date, labels, at }) => {
      const key = `calendar|${date}`;
      return {
        id: notificationId(key),
        key,
        event: "calendar",
        at,
        title: CALENDAR_ALERT_TITLE,
        body: labels.length
          ? `Today on your Laundry Calendar: ${labels.join(", ")}.`
          : "Today is a laundry day on your calendar.",
        extra: { kind: NOTIFICATION_KIND, event: "calendar", date, route: SESSION_ROUTE },
      };
    });
}
