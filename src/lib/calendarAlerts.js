// Which phone alerts the Laundry Calendar wants. Pure: no React, no platform code.
import { addDays, format, startOfDay } from "date-fns";
import { leadReminderAt, leadReminderText, normalizeLead } from "./calendarReminders.js";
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
  // One alert per laundry day and kind of reminder.
  const groups = new Map();
  expandSchedules(schedules, { from: today, to: addDays(today, HORIZON_DAYS) }).forEach((entry) => {
    if (entry.reminder_enabled === false || entry.completed || !entry.date || entry.date < todayKey) return;
    const lead = normalizeLead(entry.reminder_lead);
    if (busy && entry.date === todayKey && lead !== "night_before") return;
    const at = lead === "none" ? new Date(`${entry.date}T00:00:00`).setHours(CALENDAR_ALERT_HOUR) : leadReminderAt(entry, entry.date);
    const key = lead === "none" ? `calendar|${entry.date}` : `calendar|${entry.date}|${lead}|${at}`;
    const group = groups.get(key) || { key, at, lead, entry, date: entry.date, labels: [] };
    if (entry.label) group.labels.push(entry.label);
    groups.set(key, group);
  });

  return [...groups.values()]
    .filter((g) => g.at > now + MIN_LEAD_MS)
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_CALENDAR_ALERTS)
    .map(({ key, at, lead, entry, date, labels }) => ({
      id: notificationId(key),
      key,
      event: "calendar",
      at,
      title: CALENDAR_ALERT_TITLE,
      body:
        lead !== "none"
          ? leadReminderText({ ...entry, label: labels.join(", ") }, date)
          : labels.length
          ? `Today on your Laundry Calendar: ${labels.join(", ")}.`
          : "Today is a laundry day on your calendar.",
      extra: { kind: NOTIFICATION_KIND, event: "calendar", date, route: SESSION_ROUTE },
    }));
}
