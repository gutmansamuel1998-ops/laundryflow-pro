// Run with: node --test src/lib/calendarSchedule.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import process from "node:process";
import { format, addDays, startOfMonth, endOfMonth } from "date-fns";
import { expandSchedules, summarizeCalendar, pickupStatus, plannedLoadsOn } from "./calendarSchedule.js";

// Thursday, December 3, 2026, local time. Every case is built from local days, so the tests do not
// depend on the machine's time zone.
const THURSDAY = new Date(2026, 11, 3, 12, 0, 0);

const virtual = (schedules, window) =>
  expandSchedules(schedules, window).filter((s) => s._virtual);

const december = (year = 2026) => ({ from: startOfMonth(new Date(year, 11, 1)), to: endOfMonth(new Date(year, 11, 1)) });

test("no saved days reads as empty, not as a schedule", () => {
  const s = summarizeCalendar([], THURSDAY);
  assert.equal(s.kind, "empty");
  assert.match(s.text, /No laundry days scheduled yet/);
});

test("a saved day today is announced as today", () => {
  const s = summarizeCalendar([{ id: "a", date: "2026-12-03", completed: false }], THURSDAY);
  assert.equal(s.kind, "today");
  assert.match(s.text, /scheduled for today/);
});

test("a nonrecurring day is named with its weekday, date and label, and never duplicated", () => {
  const saved = [{ id: "a", date: "2026-12-06", label: "Bedding day", completed: false }];
  const s = summarizeCalendar(saved, THURSDAY);
  assert.equal(s.kind, "upcoming");
  assert.equal(s.text, "Next scheduled laundry: Sunday, December 6 (Bedding day).");
  assert.equal(virtual(saved, december()).length, 0);
});

test("a day already marked complete is not offered as the next laundry day", () => {
  const s = summarizeCalendar([{ id: "a", date: "2026-12-03", completed: true }], THURSDAY);
  assert.equal(s.kind, "empty");
  assert.match(s.text, /No upcoming laundry days/);
});

test("past days alone do not claim nothing was ever scheduled", () => {
  const s = summarizeCalendar([{ id: "a", date: "2026-11-01", completed: true }], THURSDAY);
  assert.equal(s.kind, "empty");
  assert.match(s.text, /No upcoming laundry days/);
});

// The regression: twelve steps from a 2025 date only reached November 2025, so an old weekly pattern
// showed no future laundry days at all.
test("a weekly pattern saved more than a year ago still names the next laundry day", () => {
  const saved = [{ id: "a", date: "2025-08-04", recurring: "weekly", completed: false }];
  const s = summarizeCalendar(saved, THURSDAY);
  assert.equal(s.kind, "upcoming");
  assert.equal(s.text, "Next scheduled laundry: Monday, December 7.");
  assert.equal(virtual(saved, december()).length, 4, "four Mondays in December 2026");
});

test("an old weekly pattern still fills a window years ahead", () => {
  const saved = [{ id: "a", date: "2025-08-04", recurring: "weekly" }];
  const march2028 = {
    from: startOfMonth(new Date(2028, 2, 1)),
    to: endOfMonth(new Date(2028, 2, 1)),
  };
  const dates = virtual(saved, march2028).map((s) => s.date);
  assert.ok(dates.length >= 4, `expected March 2028 occurrences, got ${dates.length}`);
  for (const date of dates) {
    assert.equal(new Date(`${date}T00:00:00`).getDay(), 1, `${date} is a Monday`);
  }
});

test("a biweekly pattern saved months ago keeps its fortnightly rhythm", () => {
  const saved = [{ id: "a", date: "2026-03-02", recurring: "biweekly", completed: false }];
  const s = summarizeCalendar(saved, THURSDAY);
  assert.equal(s.text, "Next scheduled laundry: Monday, December 7.");

  const dates = virtual(saved, december()).map((x) => new Date(`${x.date}T00:00:00`));
  assert.deepEqual(
    dates.map((d) => format(d, "yyyy-MM-dd")),
    ["2026-12-07", "2026-12-21"]
  );
  assert.equal((dates[1] - dates[0]) / 86400000, 14);
});

test("a monthly pattern saved over a year ago keeps landing on the month end", () => {
  const saved = [{ id: "a", date: "2025-01-31", recurring: "monthly", completed: false }];
  const s = summarizeCalendar(saved, THURSDAY);
  assert.equal(s.text, "Next scheduled laundry: Thursday, December 31.");

  const fullYear = {
    from: startOfMonth(new Date(2026, 0, 1)),
    to: endOfMonth(new Date(2026, 11, 1)),
  };
  const dates = virtual(saved, fullYear).map((x) => new Date(`${x.date}T00:00:00`));
  assert.equal(dates.length, 12);
  assert.equal(format(dates[0], "yyyy-MM-dd"), "2026-01-31");
  assert.equal(format(dates[dates.length - 1], "yyyy-MM-dd"), "2026-12-31");
  for (const day of dates) {
    assert.equal(format(addDays(day, 1), "d"), "1", `${format(day, "yyyy-MM-dd")} is a month end`);
  }
});

test("a weekly pattern crosses month boundaries without shifting its weekday", () => {
  const saved = [{ id: "a", date: "2026-11-25", recurring: "weekly" }];
  assert.deepEqual(
    virtual(saved, december()).map((s) => s.date),
    ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30"]
  );
});

test("a long window never repeats a generated date", () => {
  const saved = [{ id: "a", date: "2025-08-04", recurring: "weekly" }];
  const dates = virtual(saved, {
    from: startOfMonth(new Date(2026, 0, 1)),
    to: endOfMonth(new Date(2026, 11, 1)),
  }).map((s) => s.date);
  assert.equal(dates.length, 52);
  assert.equal(new Set(dates).size, dates.length);
});

test("a completed recurring day stays completed and is never suggested", () => {
  const saved = [{ id: "a", date: "2025-08-04", recurring: "weekly", completed: true }];
  assert.ok(virtual(saved, december()).every((s) => s.completed === true));
  const s = summarizeCalendar(saved, THURSDAY);
  assert.equal(s.kind, "empty");
  assert.match(s.text, /No upcoming laundry days/);
});

// Weeks move by calendar days, so a daylight-saving change must not shift a date or its weekday.
// The child process pins the time zone, because this machine may run in UTC.
test("a weekly pattern keeps its local date across daylight-saving changes", () => {
  const moduleUrl = new URL("./calendarSchedule.js", import.meta.url).href;
  const script = `
    import { expandSchedules } from ${JSON.stringify(moduleUrl)};
    const dates = (y1, m1, d1, y2, m2, d2) => expandSchedules(
      [{ id: "a", date: "2026-02-22", recurring: "weekly" }],
      { from: new Date(y1, m1, d1), to: new Date(y2, m2, d2) }
    ).filter((s) => s._virtual).map((s) => s.date);
    process.stdout.write(JSON.stringify({
      spring: dates(2026, 2, 1, 2026, 3, 1),
      autumn: dates(2026, 9, 25, 2026, 10, 30),
    }));
  `;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, TZ: "America/Chicago" },
    encoding: "utf8",
  });
  assert.deepEqual(JSON.parse(out), {
    spring: ["2026-03-01", "2026-03-08", "2026-03-15", "2026-03-22", "2026-03-29"],
    autumn: ["2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29"],
  });
});

test("the Home card names a date the calendar actually draws", () => {
  const saved = [{ id: "a", date: "2025-08-04", recurring: "weekly", label: "Bedding day" }];
  const summary = summarizeCalendar(saved, THURSDAY);
  const named = summary.text.match(/Next scheduled laundry: (.+?)(?: \(|\.)/)[1].trim();
  const drawn = virtual(saved, december()).map((s) =>
    format(new Date(`${s.date}T00:00:00`), "EEEE, MMMM d")
  );
  assert.ok(drawn.includes(named), `${named} should be drawn by the calendar: ${drawn.join(", ")}`);
});

test("a record with an unreadable date is skipped instead of breaking the card", () => {
  const s = summarizeCalendar([{ id: "bad", date: "not-a-date", completed: false }], THURSDAY);
  assert.equal(s.kind, "empty");
  assert.equal(virtual([{ id: "bad", date: "not-a-date", recurring: "weekly" }], december()).length, 0);
});

// ─── Pickups: today and tomorrow only, cleared one day at a time ─────────────

const pickup = (extra = {}) => ({ id: "p1", date: "2026-12-03", pickup: true, ...extra });

test("a pickup saved for today is reported with its window", () => {
  const p = pickupStatus([pickup({ pickup_window: "8–10 AM" })], THURSDAY);
  assert.equal(p.kind, "today");
  assert.equal(p.date, "2026-12-03");
  assert.equal(p.window, "8–10 AM");
  assert.equal(p.recordId, "p1");
});

test("a pickup saved for tomorrow is a heads-up, not a reminder", () => {
  const p = pickupStatus([pickup({ date: "2026-12-04" })], THURSDAY);
  assert.equal(p.kind, "tomorrow");
  assert.equal(p.date, "2026-12-04");
});

test("a pickup already marked collected is not chased again", () => {
  const p = pickupStatus([pickup({ pickup_collected_on: "2026-12-03" })], THURSDAY);
  assert.equal(p.kind, "none");
});

test("a collected week of a recurring pickup is cleared without clearing the rest", () => {
  const saved = [pickup({ recurring: "weekly", pickup_collected_on: "2026-12-03" })];
  assert.equal(pickupStatus(saved, THURSDAY).kind, "none");
  // Next week's occurrence is a different day, so it is reported on its own day.
  assert.equal(pickupStatus(saved, new Date(2026, 11, 10, 12, 0, 0)).kind, "today");
});

test("a day with reminders switched off sends no pickup reminder", () => {
  const p = pickupStatus([pickup({ reminder_enabled: false })], THURSDAY);
  assert.equal(p.kind, "none");
});

test("a laundry day that is not a pickup never becomes a pickup reminder", () => {
  assert.equal(pickupStatus([pickup({ pickup: false })], THURSDAY).kind, "none");
  assert.equal(pickupStatus([], THURSDAY).kind, "none");
});

test("a pickup that already passed is not chased", () => {
  const p = pickupStatus([pickup({ date: "2026-12-02" })], THURSDAY);
  assert.equal(p.kind, "none");
});

// ── How many loads a day plans (optional everywhere) ────────────────────────

test("a day with no load count reads exactly as it always did", () => {
  const saved = [{ id: "a", date: "2026-12-03", completed: false }];
  assert.equal(summarizeCalendar(saved, THURSDAY).text, "Laundry scheduled for today.");
  const upcoming = summarizeCalendar([{ id: "b", date: "2026-12-06", label: "Bedding day", completed: false }], THURSDAY);
  assert.equal(upcoming.text, "Next scheduled laundry: Sunday, December 6 (Bedding day).");
});

test("a day that plans several loads says how many", () => {
  const saved = [{ id: "a", date: "2026-12-03", completed: false, load_count: 3 }];
  assert.equal(summarizeCalendar(saved, THURSDAY).text, "Laundry scheduled for today (3 loads).");

  const upcoming = summarizeCalendar(
    [{ id: "b", date: "2026-12-06", label: "Bedding day", completed: false, load_count: 2 }],
    THURSDAY
  );
  assert.equal(upcoming.text, "Next scheduled laundry: Sunday, December 6 (Bedding day, 2 loads).");
});

test("one planned load is written as a single load, not as a plural", () => {
  const saved = [{ id: "a", date: "2026-12-03", completed: false, load_count: 1 }];
  assert.equal(summarizeCalendar(saved, THURSDAY).text, "Laundry scheduled for today (1 load).");
});

test("two sessions on the same day read as one total, not two answers", () => {
  const saved = [
    { id: "a", date: "2026-12-03", completed: false, load_count: 2 },
    { id: "b", date: "2026-12-03", completed: false, load_count: 1 },
  ];
  assert.equal(summarizeCalendar(saved, THURSDAY).text, "Laundry scheduled for today (3 loads).");
});

test("a completed session does not count toward the day's loads", () => {
  const saved = [
    { id: "a", date: "2026-12-03", completed: true, load_count: 2 },
    { id: "b", date: "2026-12-03", completed: false, load_count: 1 },
  ];
  assert.equal(summarizeCalendar(saved, THURSDAY).text, "Laundry scheduled for today (1 load).");
});

test("plannedLoadsOn answers the session's question: how many loads today", () => {
  assert.equal(plannedLoadsOn([{ id: "a", date: "2026-12-03", completed: false, load_count: 3 }], "2026-12-03"), 3);
  assert.equal(plannedLoadsOn([], "2026-12-03"), null);
  assert.equal(plannedLoadsOn([{ id: "a", date: "2026-12-03", completed: false }], "2026-12-03"), null);
  assert.equal(plannedLoadsOn([{ id: "a", date: "2026-12-04", completed: false, load_count: 2 }], "2026-12-03"), null);
});

test("plannedLoadsOn adds up two sessions and skips a finished one", () => {
  const saved = [
    { id: "a", date: "2026-12-03", completed: false, load_count: 2 },
    { id: "b", date: "2026-12-03", completed: false, load_count: 2 },
    { id: "c", date: "2026-12-03", completed: true, load_count: 5 },
  ];
  assert.equal(plannedLoadsOn(saved, "2026-12-03"), 4);
});

test("plannedLoadsOn reads a repeating day on every occurrence", () => {
  const saved = [{ id: "a", date: "2026-12-03", recurring: "weekly", completed: false, load_count: 2 }];
  assert.equal(plannedLoadsOn(saved, "2026-12-03"), 2);
  assert.equal(plannedLoadsOn(saved, "2026-12-10"), 2);
  assert.equal(plannedLoadsOn(saved, "2026-12-11"), null);
});