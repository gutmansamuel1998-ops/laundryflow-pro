import test from "node:test";
import assert from "node:assert/strict";
import { attentionDays } from "./calendarSchedule.js";

const base = { preferredDays: [2], todayIndex: 2 };

test("with calendar entries, the calendar decides whether today is laundry day", () => {
  assert.deepEqual(attentionDays({ ...base, hasEntries: true, scheduledToday: false }), []);
  assert.deepEqual(attentionDays({ ...base, preferredDays: [], hasEntries: true, scheduledToday: true }), [2]);
});

test("with no calendar entries, the saved weekday preference still works", () => {
  assert.deepEqual(attentionDays({ ...base, hasEntries: false, scheduledToday: false }), [2]);
});
