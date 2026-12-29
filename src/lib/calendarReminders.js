// Laundry-day reminders read from a saved LaundrySchedule record: when the lead-time reminder fires,
// how to skip one single week of a repeating day, and the weekly summary of what is coming.
//
// Pure: no React, no network, and every date is read as a local calendar day (the same way the
// calendar grid reads it), so a reminder never lands on the wrong side of midnight.
import { addDays, differenceInCalendarDays, format, isAfter, isSameDay, startOfDay } from "date-fns";
import { expandSchedules } from "./calendarSchedule.js";

// ─── Lead time ───────────────────────────────────────────────────────────────

export const LEAD_OPTIONS = [
  {
    value: "none",
    label: "That morning",
    hint: "A reminder on the morning of the day. Turn the bell off for no reminder.",
  },
  {
    value: "night_before",
    label: "The night before",
    hint: "A heads-up at 8 PM the evening before, so you can plan.",
  },
  {
    value: "hour_before",
    label: "An hour before",
    hint: "A reminder one hour before the time you set for this day.",
  },
];

export const NIGHT_BEFORE_HOUR = 20;
export const DEFAULT_REMINDER_TIME = "09:00";

export const LEAD_VALUES = LEAD_OPTIONS.map((o) => o.value);

export function normalizeLead(value) {
  return LEAD_VALUES.includes(value) ? value : "none";
}

// The time of day this day is planned for ("HH:MM"). Anything unusable falls back to the default
// rather than producing an invalid Date.
export function reminderTimeOf(schedule) {
  const raw = String((schedule && schedule.reminder_time) || "").trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw);
  if (!match) return DEFAULT_REMINDER_TIME;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return DEFAULT_REMINDER_TIME;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function localDate(dateKey) {
  return new Date(`${dateKey}T00:00:00`);
}

// When the lead-time reminder for one occurrence should arrive, as an absolute timestamp, or null
// when this day has no lead-time reminder.
export function leadReminderAt(schedule, dateKey) {
  const lead = normalizeLead(schedule && schedule.reminder_lead);
  if (lead === "none") return null;
  const day = localDate(dateKey);
  if (Number.isNaN(day.getTime())) return null;

  if (lead === "night_before") {
    const evening = addDays(day, -1);
    evening.setHours(NIGHT_BEFORE_HOUR, 0, 0, 0);
    return evening.getTime();
  }

  const [h, m] = reminderTimeOf(schedule).split(":").map(Number);
  const at = new Date(day.getTime());
  at.setHours(h, m, 0, 0);
  return at.getTime() - 60 * 60000;
}

// One calm line for the notification body.
export function leadReminderText(schedule, dateKey) {
  const lead = normalizeLead(schedule && schedule.reminder_lead);
  const label = (schedule && schedule.label) || "Laundry";
  const when = format(localDate(dateKey), "EEEE");
  if (lead === "night_before") {
    return `Tomorrow is your laundry day${schedule && schedule.label ? ` (${label})` : ""}. Nothing to do now — just a heads-up.`;
  }
  if (lead === "hour_before") {
    return `${label} in about an hour. Whenever you're ready.`;
  }
  return `${label} is today (${when}).`;
}

export function describeLead(schedule) {
  const lead = normalizeLead(schedule && schedule.reminder_lead);
  if (lead === "night_before") return "Reminder the night before";
  if (lead === "hour_before") return `Reminder 1 hour before ${reminderTimeOf(schedule)}`;
  return "Reminder that morning";
}

// ─── Skipping a single occurrence ────────────────────────────────────────────
//
// A repeating day is stored once and repeated forward. Skipping a week therefore cannot delete the
// record (that would kill every future week); it records that one date is skipped. The list is kept
// sorted and de-duplicated, and expansion drops those dates.

export function skippedDates(schedule) {
  const list = (schedule && schedule.skipped_dates) || [];
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
}

export function isSkipped(schedule, dateKey) {
  return skippedDates(schedule).includes(dateKey);
}

export function skipOccurrence(schedule, dateKey) {
  return [...new Set([...skippedDates(schedule), dateKey])].sort();
}

export function unskipOccurrence(schedule, dateKey) {
  return skippedDates(schedule).filter((d) => d !== dateKey);
}

// ─── The weekly summary ──────────────────────────────────────────────────────

export const WEEK_DAYS = 7;

// What the next seven days hold, in one sentence plus the structured days behind it.
//
// Skips and completions are already applied by expandSchedules, so a week that was skipped for a
// holiday simply is not in the summary.
export function weeklySummary(schedules, now = new Date()) {
  const today = startOfDay(now);
  const to = addDays(today, WEEK_DAYS - 1);

  const days = expandSchedules(schedules, { from: today, to })
    .filter((s) => {
      const day = localDate(s.date);
      if (Number.isNaN(day.getTime())) return false;
      // expandSchedules always keeps the saved record itself, so a day saved three weeks out would
      // otherwise be counted as "this week". Keep only today through the seventh day.
      return !isAfter(today, day) && !isAfter(day, to);
    })
    .map((s) => ({
      date: s.date,
      label: s.label || "Laundry day",
      pickup: s.pickup === true,
      completed: s.completed === true,
      dayName: format(localDate(s.date), "EEEE"),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (days.length === 0) {
    return { text: "Nothing scheduled in the next 7 days.", days: [] };
  }

  const laundryDays = [...new Set(days.filter((d) => !d.pickup || d.completed).map((d) => d.dayName))];
  const pickupDays = [...new Set(days.filter((d) => d.pickup).map((d) => d.dayName))];
  const todayEntry = days.find((d) => isSameDay(localDate(d.date), today));

  const parts = [];
  if (todayEntry) parts.push("today");
  const rest = laundryDays.filter((name) => !todayEntry || name !== todayEntry.dayName);
  if (rest.length) parts.push(rest.length === 1 ? rest[0] : `${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}`);
  if (pickupDays.length) {
    parts.push(`a pickup ${pickupDays.length === 1 ? `on ${pickupDays[0]}` : `on ${pickupDays.join(" and ")}`}`);
  }

  return {
    text: `This week: ${parts.join(", ")}.`,
    days,
    count: days.length,
    // How far away the first day is, so a card can say "tomorrow" without recomputing it.
    firstInDays: days.length ? differenceInCalendarDays(localDate(days[0].date), today) : null,
  };
}