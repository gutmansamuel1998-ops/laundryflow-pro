// Shared date logic for LaundrySchedule records.
// Pure: no React, no network. The Laundry Calendar page and the Home calendar card both use these
// functions, so a recurring day is interpreted in exactly one place.

import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  format,
  isAfter,
  isBefore,
  isSameDay,
  startOfDay,
} from "date-fns";

// Ceiling for one record inside one window. A real window holds a handful; this only stops a
// corrupt record from looping forever.
const MAX_OCCURRENCES = 400;

const STEP_DAYS = { weekly: 7, biweekly: 14 };

// Saved days use "YYYY-MM-DD" and are read as local calendar days, the same way the calendar does.
function dayOf(record) {
  return new Date(`${record.date}T00:00:00`);
}

const keyOf = (date) => format(date, "yyyy-MM-dd");

// Every occurrence of one recurring day inside [from, to], excluding the saved day itself.
// The first occurrence is found by counting whole steps from the saved date, so a pattern saved
// years ago still lands on the right dates without walking every step in between. Weeks move by
// calendar days (local midnight survives a daylight-saving change); months are always counted from
// the saved date, so a 31st never drifts into a 28th.
function occurrencesWithin(record, from, to) {
  const base = dayOf(record);
  if (Number.isNaN(base.getTime()) || !isAfter(to, base)) return [];

  const found = [];

  if (record.recurring === "monthly") {
    let step = Math.max(1, differenceInCalendarMonths(from, base));
    let next = addMonths(base, step);
    while (isBefore(next, from)) next = addMonths(base, ++step);
    while (!isAfter(next, to) && found.length < MAX_OCCURRENCES) {
      found.push(next);
      next = addMonths(base, ++step);
    }
    return found;
  }

  const stepDays = STEP_DAYS[record.recurring];
  if (!stepDays) return [];

  const gap = differenceInCalendarDays(from, base);
  let step = gap <= 0 ? 1 : Math.ceil(gap / stepDays);
  let next = addDays(base, step * stepDays);
  while (!isAfter(next, to) && found.length < MAX_OCCURRENCES) {
    found.push(next);
    next = addDays(base, ++step * stepDays);
  }
  return found;
}

// Turn saved days into the entries a view needs: the records themselves plus temporary entries for
// their recurrence inside the window. Nothing is written back, and no date appears twice.
export function expandSchedules(schedules, window = {}) {
  const list = Array.isArray(schedules) ? schedules : [];
  const from = window.from || startOfDay(new Date());
  const to = window.to || addMonths(from, 3);

  const expanded = [...list];
  list.forEach((s) => {
    if (!s.recurring || s.recurring === "none") return;
    const base = dayOf(s);
    const seen = new Set();
    if (!Number.isNaN(base.getTime())) seen.add(keyOf(base));
    occurrencesWithin(s, from, to).forEach((day) => {
      const key = keyOf(day);
      if (seen.has(key)) return;
      seen.add(key);
      expanded.push({ ...s, id: `${s.id}-recur-${key}`, date: key, _virtual: true });
    });
  });
  return expanded;
}

// One calm sentence for the Home card. Never claims a day exists when none does, and never hides a
// retrieval failure behind "nothing scheduled" (that state is decided by the caller).
export function summarizeCalendar(schedules, now = new Date()) {
  const today = startOfDay(now);
  const list = Array.isArray(schedules) ? schedules : [];

  // Two months always holds the next weekly, fortnightly or monthly occurrence of any pattern.
  const ahead = expandSchedules(list, { from: today, to: addMonths(today, 2) })
    .filter((s) => !s.completed)
    .map((s) => ({ label: s.label, day: dayOf(s) }))
    .filter((s) => !Number.isNaN(s.day.getTime()))
    .sort((a, b) => a.day.getTime() - b.day.getTime());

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

// Which weekdays should make Home's attention card say "laundry day". The calendar is what Home shows, so once
// a person has any calendar entry it decides; the older weekday preference only applies when there are none.
export function attentionDays({ hasEntries, scheduledToday, preferredDays = [], todayIndex }) {
  if (hasEntries) return scheduledToday ? [todayIndex] : [];
  return preferredDays;
}
