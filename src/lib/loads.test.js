import test from "node:test";
import assert from "node:assert/strict";
import { loadName, loadStatus, loadTile, sortByUrgency } from "./loads.js";
import { MINUTE, newLoadPayload } from "./laundrySession.js";
import { createNotificationScheduler } from "./notificationScheduler.js";

const T0 = Date.parse("2026-01-05T10:00:00Z");
const load = (id, extra = {}) => ({ id, ...newLoadPayload(30, T0), ...extra });

test("loads waiting on the person come first, then the soonest timer, then never-started ones", () => {
  const long = load("long", { wash_timer_minutes: 60 });
  const short = load("short", { wash_timer_minutes: 40 });
  const waiting = load("waiting", { current_state: "wash_finished" });
  const fresh = load("fresh", { current_state: "load_created" });
  const done = load("done", { status: "completed" });
  const ids = sortByUrgency([fresh, long, done, short, waiting], T0 + MINUTE).map((l) => l.id);
  assert.deepEqual(ids, ["waiting", "short", "long", "fresh"]);
});

test("loads of the same type are numbered oldest first", () => {
  const a = load("a", { load_type: "towels", created_date: "2026-01-05T09:00:00Z" });
  const b = load("b", { load_type: "towels", created_date: "2026-01-05T10:00:00Z" });
  const c = load("c", { load_type: "bedding" });
  assert.deepEqual([b, a, c].map((l) => loadName(l, [b, a, c])), ["Towels 2", "Towels 1", "Bedding"]);
});

test("the status line says what stage a load is at", () => {
  assert.equal(loadStatus(load("a"), T0 + 10 * MINUTE), "Washing, about 20 minutes left");
  assert.equal(loadStatus(load("a"), T0 + 31 * MINUTE), "Time to move your clothes");
  assert.equal(loadStatus(load("a", { current_state: "load_created" }), T0), "Not started");
});

test("phone reminders cover every active load and stay within the device limit", async () => {
  let scheduled = [];
  const adapter = {
    isNative: () => true,
    getPermission: async () => "granted",
    getPending: async () => [],
    cancel: async () => {},
    schedule: async (items) => { scheduled = items; },
  };
  const scheduler = createNotificationScheduler({ adapter, storage: null });
  const prefs = { notificationsEnabled: true, reminderLevel: "standard" };
  await scheduler.sync({ loads: [load("a"), load("b", { wash_timer_minutes: 45 })], prefs, nowMs: T0 });
  assert.deepEqual([...new Set(scheduled.map((i) => i.extra.loadId))].sort(), ["a", "b"]);

  const many = Array.from({ length: 20 }, (_, i) => load(`l${i}`));
  await scheduler.sync({ loads: many, prefs: { ...prefs, reminderLevel: "persistent" }, nowMs: T0 });
  assert.ok(scheduled.length <= 60);
});

test("one load in the dryer and one in the washer each show their own time left", () => {
  const a = load("a", { current_state: "drying", dry_timer_minutes: 45 });
  const b = load("b", { wash_timer_minutes: 30 });
  const now = T0 + 10 * MINUTE;
  assert.deepEqual(loadTile(a, now), { place: "Dryer", value: "35:00", note: "left (estimate)" });
  assert.deepEqual(loadTile(b, now), { place: "Washer", value: "20:00", note: "left (estimate)" });
  assert.equal(loadTile(b, T0 + 31 * MINUTE).value, "Time's up");
});

test("a new load never takes the letter an older, unlabelled load is shown with", async () => {
  const { loadLabel, nextLoadLabel } = await import("./concurrentLoads.js");
  const first = { id: "1", status: "active", created_date: "2026-01-01T10:00:00Z" };
  assert.equal(nextLoadLabel([first]), "B");
  const second = { id: "2", status: "active", load_label: "B", created_date: "2026-01-01T11:00:00Z" };
  assert.deepEqual([first, second].map((l) => loadLabel([first, second], l)), ["Load A", "Load B"]);
});

test("reminder emails leave out a skipped week, as the calendar does", async () => {
  const { readFileSync } = await import("node:fs");
  const fn = readFileSync(new URL("../../base44/functions/sendLaundryReminder/entry.ts", import.meta.url), "utf8");
  assert.match(fn, /entry\.skipped_dates\.includes\(date\)\) return false/);
});
