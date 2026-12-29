// Run with: node --test src/lib/calendarReminders.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_REMINDER_TIME,
  describeLead,
  isSkipped,
  leadReminderAt,
  leadReminderText,
  normalizeLead,
  reminderTimeOf,
  skipOccurrence,
  skippedDates,
  unskipOccurrence,
  weeklySummary,
} from "./calendarReminders.js";
import { expandSchedules } from "./calendarSchedule.js";

// Local-time dates, the same way the calendar grid reads them.
const day = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min, 0, 0);

test("lead time is one of the three known values", () => {
  assert.equal(normalizeLead("night_before"), "night_before");
  assert.equal(normalizeLead("hour_before"), "hour_before");
  assert.equal(normalizeLead(""), "none");
  assert.equal(normalizeLead(undefined), "none");
  assert.equal(normalizeLead("whenever"), "none");
});

test("a day with no reminder has no lead time", () => {
  assert.equal(leadReminderAt({ reminder_lead: "none" }, "2026-12-28"), null);
  assert.equal(leadReminderAt({}, "2026-12-28"), null);
});

test("the night-before reminder arrives at 8 PM the evening before", () => {
  const at = leadReminderAt({ reminder_lead: "night_before" }, "2026-12-28");
  assert.equal(at, day(2026, 12, 27, 20).getTime());
  assert.match(leadReminderText({ reminder_lead: "night_before" }, "2026-12-28"), /Tomorrow is your laundry day/);
});

test("the hour-before reminder is one hour before the day's own time", () => {
  const at = leadReminderAt({ reminder_lead: "hour_before", reminder_time: "19:30" }, "2026-12-28");
  assert.equal(at, day(2026, 12, 28, 18, 30).getTime());
  assert.match(leadReminderText({ reminder_lead: "hour_before", label: "Bedding" }, "2026-12-28"), /Bedding in about an hour/);
});

test("an unusable saved time falls back to the default instead of an invalid date", () => {
  assert.equal(reminderTimeOf({ reminder_time: "25:00" }), DEFAULT_REMINDER_TIME);
  assert.equal(reminderTimeOf({ reminder_time: "9:5" }), DEFAULT_REMINDER_TIME);
  assert.equal(reminderTimeOf({ reminder_time: "07:15" }), "07:15");
  assert.equal(reminderTimeOf({}), DEFAULT_REMINDER_TIME);
});

test("the lead time is described in words for the day drawer", () => {
  assert.equal(describeLead({ reminder_lead: "none" }), "Reminder that morning");
  assert.equal(describeLead({ reminder_lead: "night_before" }), "Reminder the night before");
  assert.equal(describeLead({ reminder_lead: "hour_before", reminder_time: "08:00" }), "Reminder 1 hour before 08:00");
});

test("skipping one week keeps the rest of the pattern and never duplicates a date", () => {
  const schedule = { id: "s1", date: "2026-12-07", recurring: "weekly" };
  const skipped = skipOccurrence(schedule, "2026-12-14");
  const twice = skipOccurrence({ ...schedule, skipped_dates: skipped }, "2026-12-14");
  assert.deepEqual(twice, ["2026-12-14"]);
  assert.equal(isSkipped({ ...schedule, skipped_dates: twice }, "2026-12-14"), true);
  assert.equal(isSkipped({ ...schedule, skipped_dates: twice }, "2026-12-21"), false);
  // Unskipping puts the week back.
  assert.deepEqual(unskipOccurrence({ ...schedule, skipped_dates: twice }, "2026-12-14"), []);
});

test("a corrupt skip list is ignored rather than trusted", () => {
  assert.deepEqual(skippedDates({ skipped_dates: "nonsense" }), []);
  assert.deepEqual(skippedDates({ skipped_dates: [1, null, "2026-12-14", "not-a-date"] }), ["2026-12-14"]);
});

test("a skipped week disappears from the expanded calendar", () => {
  const record = { id: "s1", date: "2026-12-07", recurring: "weekly", skipped_dates: ["2026-12-14"] };
  const expanded = expandSchedules([record], { from: day(2026, 12, 1), to: day(2026, 12, 31) });
  const dates = expanded.map((s) => s.date);
  assert.ok(dates.includes("2026-12-07"));
  assert.ok(!dates.includes("2026-12-14"));
  assert.ok(dates.includes("2026-12-21"));
});

test("the weekly summary describes what is coming in one calm sentence", () => {
  const schedules = [
    { id: "a", date: "2026-12-24", recurring: "none", label: "Everyday clothes" },
    { id: "b", date: "2026-12-28", recurring: "none", label: "Bedding", pickup: true },
  ];
  const summary = weeklySummary(schedules, day(2026, 12, 24, 9));
  assert.equal(summary.count, 2);
  assert.match(summary.text, /^This week: /);
  assert.match(summary.text, /today/);
  assert.match(summary.text, /Monday/);
  assert.match(summary.text, /pickup/);
  assert.equal(summary.firstInDays, 0);
  assert.equal(summary.days[0].date, "2026-12-24");
});

test("an empty week says so instead of sounding an alarm", () => {
  const summary = weeklySummary([], day(2026, 12, 24, 9));
  assert.deepEqual(summary, { text: "Nothing scheduled in the next 7 days.", days: [] });
});

test("only the next seven days are summarised", () => {
  const schedules = [
    { id: "a", date: "2026-12-24", recurring: "none" },
    { id: "b", date: "2027-01-15", recurring: "none" },
  ];
  const summary = weeklySummary(schedules, day(2026, 12, 24, 9));
  assert.equal(summary.count, 1);
  assert.equal(summary.days[0].date, "2026-12-24");
});