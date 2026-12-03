// Shared date logic for LaundrySchedule records.
// Pure: no React, no network. The Laundry Calendar page and the Home calendar card both use these
// functions, so a recurring day is interpreted in exactly one place.

import { addMonths, addWeeks, format, isSameDay, startOfDay } from "date-fns";

// Saved days use "YYYY-MM-DD" and are read as local calendar days, the same way the calendar does.
function dayOf(record) {
  return new Date(`${record.date}T00:00:00`);
}

// Turn saved days into the entries a month view needs: the records themselves plus temporary
// entries for their recurrence, up to about three months ahead. Nothing is written back.
export function expandSchedules(schedules, now = new Date()) {
  const list = Array.isArray(schedules) ? schedules : [];
  const expanded = [...list];
  list.forEach((s) => {
    if (!s.recurring || s.recurring === "none") return;
    const base = dayOf(s);
    if (Number.isNaN(base.getTime())) return;
    for (let i = 1; i <= 12; i++) {
      let next;
      if (s.recurring === "weekly") next = addWeeks(base, i);
      else if (s.recurring === "biweekly") next = addWeeks(base, i * 2);
      else if (s.recurring === "monthly") next = addMonths(base, i);
      else break;
      if (next > addMonths(now, 3)) break;
      expanded.push({ ...s, id: `${s.id}-recur-${i}`, date: format(next, "yyyy-MM-dd"), _virtual: true });
    }
  });
  return expanded;
}

// One calm sentence for the Home card. Never claims a day exists when none does, and never hides a
// retrieval failure behind "nothing scheduled" (that state is decided by the caller).
export function summarizeCalendar(schedules, now = new Date()) {
  const today = startOfDay(now);
  const list = Array.isArray(schedules) ? schedules : [];

  const ahead = expandSchedules(list, now)
    .filter((s) => !s.completed)
    .map((s) => ({ label: s.label, day: dayOf(s) }))
    .filter((s) => !Number.isNaN(s.day.getTime()))
    .sort((a, b) => a.day - b.day);

  const todayEntry = ahead.find((s) => isSameDay(s.day, today));
  if (todayEntry) {
    return {
      kind: "today",
      text: todayEntry.label ? `Laundry scheduled for today (${todayEntry.label}).` : "Laundry scheduled for today.",
    };
  }

  const next = ahead.find((s) => s.day > today);
  if (next) {
    const date = format(next.day, "EEEE, MMMM d");
    return {
      kind: "upcoming",
      text: next.label
        ? `Next scheduled laundry: ${date} (${next.label}).`
        : `Next scheduled laundry: ${date}.`,
    };
  }

  return {
    kind: "empty",
    text: list.length === 0 ? "No laundry days scheduled yet." : "No upcoming laundry days.",
  };
}