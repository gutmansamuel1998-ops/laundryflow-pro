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

import { countLabel } from "./loadPlan.js";

// Ceiling for one record inside one window. A real window holds a handful; this only stops a
// corrupt record from looping forever.
const MAX_OCCURRENCES = 400;

const STEP_DAYS = { weekly: 7, biweekly: 14 };

// Saved days use "YYYY-MM-DD" and are read as local calendar days, the same way the calendar does.
function dayOf(record) {
  return new Date(`${record.date}T00:00:00`);
}

const keyOf = (date) => format(date, "yyyy-MM-dd");

// Dates the person skipped for one repeating day. Kept here as a plain read of the stored field so
// this module needs no import from the reminder module (which imports this one).
function skippedOf(record) {
  const list = (record && record.skipped_dates) || [];
  if (!Array.isArray(list)) return [];
  return list.filter((d) => typeof d === "string");
}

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
//
// A date listed in a record's `skipped_dates` is left out of the result entirely: skipping one week
// of a repeating day hides that week without touching the record or any other week.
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
      // _baseId keeps the saved record's id reachable: a generated occurrence has no record of its
      // own, so anything the person does to it has to be written to the record it came from.
      expanded.push({ ...s, id: `${s.id}-recur-${key}`, _baseId: s._baseId || s.id, date: key, _virtual: true });
    });
  });

  return expanded.filter((s) => !skippedOf(s).includes(s.date));
}

// How many loads a saved day plans. A day may hold more than one session, so the counts add up;
// an unanswered "how many?" (no field, 0, blank) contributes nothing rather than a zero.
function loadCountOf(record) {
  const n = Number(record && record.load_count);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

// The parenthetical a summary line carries: the day's label and/or its planned loads. It is empty
// when the person named nothing and planned nothing, so those lines read exactly as they always did.
function detailOf(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const label = list.map((e) => (e.label || "").trim()).find(Boolean) || "";
  const loads = list.reduce((sum, e) => sum + (e.loads || 0), 0);
  const bits = [];
  if (label) bits.push(label);
  if (loads > 0) bits.push(countLabel(loads));
  return bits.length ? ` (${bits.join(", ")})` : "";
}

// One calm sentence for the Home card. Never claims a day exists when none does, and never hides a
// retrieval failure behind "nothing scheduled" (that state is decided by the caller).
export function summarizeCalendar(schedules, now = new Date()) {
  const today = startOfDay(now);
  const list = Array.isArray(schedules) ? schedules : [];

  // Two months always holds the next weekly, fortnightly or monthly occurrence of any pattern.
  const ahead = expandSchedules(list, { from: today, to: addMonths(today, 2) })
    .filter((s) => !s.completed)
    .map((s) => ({ label: s.label, loads: loadCountOf(s), day: dayOf(s) }))
    .filter((s) => !Number.isNaN(s.day.getTime()))
    .sort((a, b) => a.day.getTime() - b.day.getTime());

  // Every session on today, so two sessions planned for the same day read as one total.
  const todayEntries = ahead.filter((s) => isSameDay(s.day, today));
  if (todayEntries.length > 0) {
    return {
      kind: "today",
      text: `Laundry scheduled for today${detailOf(todayEntries)}.`,
    };
  }

  const next = ahead.find((s) => s.day > today);
  if (next) {
    const date = format(next.day, "EEEE, MMMM d");
    return {
      kind: "upcoming",
      text: `Next scheduled laundry: ${date}${detailOf([next])}.`,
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

// How many loads the calendar plans for one day, as a starting suggestion for the session screen.
//
// The session asks a single question — "how many loads today?" — so two sessions on the same day add
// up. Days already marked done are left out, so a finished morning session does not inflate the
// evening's plan. Returns null when nothing is planned, which the caller shows as "not set" rather
// than as zero loads.
export function plannedLoadsOn(schedules, dateKey) {
  const list = Array.isArray(schedules) ? schedules : [];
  if (!dateKey) return null;
  const day = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(day.getTime())) return null;

  const total = expandSchedules(list, { from: day, to: day })
    .filter((s) => s.date === dateKey && !s.completed)
    .reduce((sum, s) => sum + (loadCountOf(s) || 0), 0);

  return total > 0 ? total : null;
}

// Pickup reminders, read from the same saved days the calendar draws.
//
// A pickup on day D counts as collected when the record's pickup_collected_on is exactly D, so a
// recurring pickup is cleared one week at a time instead of all at once, and a one-time pickup
// simply sets the field to its own date. Days with reminders switched off are left out, so the
// existing bell on the day governs pickups too and there is no second switch to keep in step.
//
// Only today and tomorrow are reported: the heads-up belongs to the day before, and the reminder
// belongs to the day itself. A pickup that has already passed is not chased.
export function pickupStatus(schedules, now = new Date()) {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const list = Array.isArray(schedules) ? schedules : [];

  const pickups = expandSchedules(list, { from: today, to: addDays(today, 2) })
    .filter((s) => s.pickup === true && s.reminder_enabled !== false)
    .filter((s) => s.pickup_collected_on !== s.date)
    .map((s) => ({
      recordId: s._baseId || s.id,
      date: s.date,
      window: s.pickup_window || "",
      label: s.label || "",
      day: dayOf(s),
    }))
    .filter((p) => !Number.isNaN(p.day.getTime()))
    .sort((a, b) => a.day.getTime() - b.day.getTime());

  const describe = (p) => ({ recordId: p.recordId, date: p.date, window: p.window, label: p.label });

  const onTheDay = pickups.find((p) => isSameDay(p.day, today));
  if (onTheDay) return { kind: "today", ...describe(onTheDay) };

  const dayBefore = pickups.find((p) => isSameDay(p.day, tomorrow));
  if (dayBefore) return { kind: "tomorrow", ...describe(dayBefore) };

  return { kind: "none" };
}