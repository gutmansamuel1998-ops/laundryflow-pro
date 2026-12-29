import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CALENDAR_ALERTS, planCalendarAlerts } from "./calendarAlerts.js";
import { createNotificationScheduler } from "./notificationScheduler.js";
import { newLoadPayload } from "./laundrySession.js";

const at = (s) => new Date(s).getTime(); // local time, like the phone
const NOW = at("2026-01-05T07:00:00");
const day = (extra = {}) => ({ id: "s1", date: "2026-01-05", reminder_enabled: true, ...extra });
const prefs = { notificationsEnabled: true, reminderLevel: "standard" };

function phone() {
  const pending = new Map();
  const adapter = {
    isNative: () => true,
    getPermission: async () => "granted",
    getPending: async () => [...pending.values()],
    cancel: async (ids) => ids.forEach((id) => pending.delete(id)),
    schedule: async (items) => items.forEach((i) => pending.set(i.id, i)),
  };
  const calendarDates = () => [...pending.values()].filter((i) => i.extra.event === "calendar").map((i) => i.extra.date).sort();
  return { scheduler: createNotificationScheduler({ adapter, storage: null }), pending, calendarDates };
}

test("one 9:00 alert per calendar day with the bell on", () => {
  const plan = planCalendarAlerts({
    now: NOW,
    schedules: [
      day({ label: "Towels" }),
      day({ id: "s2", label: "Bedding" }),
      day({ id: "s3", date: "2026-01-06", reminder_enabled: false }),
      day({ id: "s4", date: "2026-01-07", completed: true }),
      day({ id: "s5", date: "2026-01-01" }),
    ],
  });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].at, at("2026-01-05T09:00:00"));
  assert.match(plan[0].body, /Towels, Bedding/);
});

test("repeating days are limited, and today is skipped after 9:00 or while a load is running", () => {
  const weekly = [day({ recurring: "weekly" })];
  assert.equal(planCalendarAlerts({ schedules: weekly, now: NOW }).length, MAX_CALENDAR_ALERTS);
  assert.equal(planCalendarAlerts({ schedules: weekly, now: at("2026-01-05T09:30:00") })[0].extra.date, "2026-01-12");
  assert.equal(planCalendarAlerts({ schedules: weekly, now: NOW, busy: true })[0].extra.date, "2026-01-12");
});

test("the phone follows the calendar, and timers and calendar alerts live side by side", async () => {
  const { scheduler, pending, calendarDates } = phone();
  const load = { id: "a", ...newLoadPayload(30, NOW) };
  await scheduler.sync({ loads: [load], calendar: [day({ date: "2026-01-08" })], prefs, nowMs: NOW });
  assert.deepEqual(calendarDates(), ["2026-01-08"]);
  assert.ok([...pending.values()].some((i) => i.extra.loadId === "a"));

  // The calendar could not be read this time: what is already scheduled stays.
  await scheduler.sync({ loads: [], calendar: undefined, prefs, nowMs: NOW });
  assert.deepEqual(calendarDates(), ["2026-01-08"]);
  assert.equal(pending.size, 1);

  // The day was removed.
  await scheduler.sync({ loads: [], calendar: [], prefs, nowMs: NOW });
  assert.equal(pending.size, 0);
});

test("turning notifications off or signing out removes calendar alerts", async () => {
  const { scheduler, pending } = phone();
  await scheduler.sync({ loads: [], calendar: [day()], prefs, nowMs: NOW });
  await scheduler.sync({ loads: [], prefs: { ...prefs, notificationsEnabled: false }, nowMs: NOW });
  assert.equal(pending.size, 0);
  await scheduler.sync({ loads: [], calendar: [day()], prefs, nowMs: NOW });
  await scheduler.cancelAll();
  assert.equal(pending.size, 0);
});

test("each day's Remind me choice sets when the phone alert arrives", () => {
  const now = new Date("2026-03-01T07:00:00").getTime();
  const at = (extra) =>
    planCalendarAlerts({ schedules: [{ id: "s", date: "2026-03-05", ...extra }], now }).map((a) => new Date(a.at).getTime());
  assert.deepEqual(at({ reminder_lead: "night_before" }), [new Date("2026-03-04T20:00:00").getTime()]);
  assert.deepEqual(at({ reminder_lead: "hour_before", reminder_time: "17:30" }), [new Date("2026-03-05T16:30:00").getTime()]);
  assert.deepEqual(at({}), [new Date("2026-03-05T09:00:00").getTime()]);
  assert.deepEqual(at({ reminder_lead: "night_before", reminder_enabled: false }), []);
});
