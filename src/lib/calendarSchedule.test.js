// Run with: node --test src/lib/calendarSchedule.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { expandSchedules, summarizeCalendar } from "./calendarSchedule.js";

// Thursday, December 3, 2026, local time. Every case is built from local days, so the tests do not
// depend on the machine's time zone.
const THURSDAY = new Date(2026, 11, 3, 12, 0, 0);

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

test("the next saved day is named with its weekday, date and label", () => {
  const s = summarizeCalendar(
    [{ id: "a", date: "2026-12-06", label: "Bedding day", completed: false }],
    THURSDAY
  );
  assert.equal(s.kind, "upcoming");
  assert.equal(s.text, "Next scheduled laundry: Sunday, December 6 (Bedding day).");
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

test("a weekly day continues forward from its saved date", () => {
  const s = summarizeCalendar([{ id: "a", date: "2026-11-22", recurring: "weekly", completed: false }], THURSDAY);
  assert.equal(s.kind, "upcoming");
  assert.equal(s.text, "Next scheduled laundry: Sunday, December 6.");
});

test("recurring entries are added for display, never written back to the records", () => {
  const saved = [{ id: "a", date: "2026-12-06", recurring: "weekly" }];
  const expanded = expandSchedules(saved, THURSDAY);
  assert.equal(saved.length, 1);
  assert.ok(expanded.length > 1);
  assert.ok(expanded.every((s) => s.id === "a" || s.id.startsWith("a-recur-")));
});

test("a record with an unreadable date is skipped instead of breaking the card", () => {
  const s = summarizeCalendar([{ id: "bad", date: "not-a-date", completed: false }], THURSDAY);
  assert.equal(s.kind, "empty");
});