// Run with: node --test src/lib/homeAttention.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { getAttention, formatPickupWhen, DAY_NAMES } from "./homeAttention.js";
import { newLoadPayload, getPhase, getTimer, MINUTE, startDryUpdate, confirmDryDoneUpdate } from "./laundrySession.js";

const T0 = Date.parse("2026-11-08T12:00:00.000Z"); // a Sunday
const load = { id: "load1", ...newLoadPayload(35, T0) };
const at = (offsetMs) => {
  const now = T0 + offsetMs;
  return { phase: getPhase(load, now), timer: getTimer(load, now) };
};

test("a loading session shows a neutral loading state", () => {
  const a = getAttention({ sessionLoading: true, preferredDays: [0], todayIndex: 0 });
  assert.equal(a.kind, "loading");
  assert.equal(a.action, undefined);
});

test("an elapsed wash timer asks for action before anything else", () => {
  const { phase, timer } = at(36 * MINUTE);
  const a = getAttention({ load, phase, timer, preferredDays: [0], todayIndex: 0, completedToday: true });
  assert.equal(a.kind, "action");
  assert.equal(a.action, "Continue Laundry");
  assert.match(a.detail, /estimate/);
});

test("an active session beats the scheduled-day reminder on the following day", () => {
  const { phase, timer } = at(36 * MINUTE);
  const a = getAttention({ load, phase, timer, preferredDays: [1], todayIndex: 1 });
  assert.equal(a.kind, "action");
});

test("a running timer shows a calm estimate, not an action button", () => {
  const { phase, timer } = at(15 * MINUTE);
  const a = getAttention({ load, phase, timer });
  assert.equal(a.kind, "running");
  assert.match(a.detail, /About 20 minutes remaining/);
  assert.equal(a.action, undefined);
});

test("a saved session is still shown when the server cannot be reached", () => {
  const { phase, timer } = at(36 * MINUTE);
  const a = getAttention({ sessionFailed: true, load, phase, timer });
  assert.equal(a.kind, "action");
});

test("a failed session read is unavailable, never an all-clear", () => {
  const a = getAttention({ sessionFailed: true, preferredDays: [], completedToday: false });
  assert.equal(a.kind, "unavailable");
  assert.notEqual(a.kind, "clear");
});

test("a failed context read is unavailable, never an all-clear", () => {
  const a = getAttention({ contextFailed: true });
  assert.equal(a.kind, "unavailable");
});

test("a scheduled laundry day offers Start Laundry", () => {
  const a = getAttention({ preferredDays: [0], todayIndex: 0 });
  assert.equal(a.kind, "scheduled");
  assert.equal(a.action, "Start Laundry");
  assert.match(a.detail, new RegExp(DAY_NAMES[0]));
});

test("laundry already finished today is not prompted again on a scheduled day", () => {
  const a = getAttention({ preferredDays: [0], todayIndex: 0, completedToday: true });
  assert.equal(a.kind, "completed");
  assert.equal(a.action, undefined);
});

test("nothing scheduled or unfinished is an all-clear with no buttons", () => {
  const a = getAttention({ preferredDays: [2], todayIndex: 0 });
  assert.equal(a.kind, "clear");
  assert.equal(a.action, undefined);
});

// ─── Air-drying: the same steps, worded for a rack instead of a machine ───────

const airDryLoad = (minutes = 120) => ({
  id: "air1",
  ...newLoadPayload(35, T0),
  ...startDryUpdate({}, minutes, true, T0),
});
const atFor = (target, offsetMs) => {
  const now = T0 + offsetMs;
  return { load: target, phase: getPhase(target, now), timer: getTimer(target, now) };
};

test("while air-drying, Home says air-drying and never mentions a dryer", () => {
  const a = getAttention(atFor(airDryLoad(), 30 * MINUTE));
  assert.equal(a.kind, "running");
  assert.match(a.title, /air-drying/i);
  assert.doesNotMatch(`${a.title} ${a.detail}`, /dryer/i);
  assert.match(a.detail, /check-in/);
});

test("at the air-dry check-in, Home asks the user to look and offers more time", () => {
  const a = getAttention({ ...atFor(airDryLoad(), 121 * MINUTE), preferredDays: [0], todayIndex: 0 });
  assert.equal(a.kind, "action");
  assert.equal(a.action, "Continue Laundry");
  assert.doesNotMatch(`${a.title} ${a.detail}`, /dryer|ready to put away/i);
  assert.match(a.detail, /damp/i);
  assert.match(a.detail, /more time/i);
});

test("after air-drying, the put-away step never claims dryness was detected", () => {
  const load = airDryLoad();
  const putAway = { ...load, ...confirmDryDoneUpdate(load, T0 + 121 * MINUTE) };
  const a = getAttention(atFor(putAway, 122 * MINUTE));
  assert.equal(a.kind, "action");
  assert.match(a.title, /put your clothes away/i);
  assert.doesNotMatch(`${a.title} ${a.detail}`, /dryer|detected|we can tell/i);
});

test("machine drying keeps its existing wording", () => {
  const load = { id: "m1", ...newLoadPayload(35, T0), ...startDryUpdate({}, 40, false, T0) };
  const running = getAttention(atFor(load, 10 * MINUTE));
  assert.equal(running.title, "Your clothes are drying.");
  const elapsed = getAttention(atFor(load, 45 * MINUTE));
  assert.equal(elapsed.title, "Your dry timer has ended.");
  assert.match(elapsed.detail, /Check your dryer first/);
});

test("air-drying keeps the existing attention priorities", () => {
  // An active air-dry session still beats a scheduled laundry day.
  const scheduled = getAttention({ ...atFor(airDryLoad(), 121 * MINUTE), preferredDays: [0], todayIndex: 0 });
  assert.equal(scheduled.kind, "action");
  // A failed session read is still never an all-clear.
  assert.equal(getAttention({ sessionFailed: true }).kind, "unavailable");
});

// ─── Pickups: the card says when, not just that it is today ───────────────────

const pickupToday = { kind: "today", recordId: "r1", date: "2026-12-24", window: "8–10 AM", label: "" };

test("a pickup today carries its date and time on the card", () => {
  const a = getAttention({ pickup: pickupToday, todayIndex: 3 });
  assert.equal(a.kind, "pickup_today");
  assert.match(a.pickupWhen, /8–10 AM/);
  assert.equal(a.pickupDate, "2026-12-24");
  assert.equal(a.pickupId, "r1");
  // The window is no longer repeated inside the sentence as well.
  assert.doesNotMatch(a.detail, /8–10 AM/);
});

test("a pickup tomorrow carries its date and time too", () => {
  const a = getAttention({
    pickup: { kind: "tomorrow", recordId: "r2", date: "2026-12-25", window: "7–9 AM" },
    preferredDays: [],
    todayIndex: 3,
  });
  assert.equal(a.kind, "pickup_tomorrow");
  assert.match(a.pickupWhen, /7–9 AM/);
});

test("a pickup with no saved window says so instead of leaving it blank", () => {
  const a = getAttention({ pickup: { ...pickupToday, window: "" } });
  assert.match(a.pickupWhen, /Time not set/);
});

test("a pickup today still outranks finished laundry and a scheduled day", () => {
  const a = getAttention({ pickup: pickupToday, preferredDays: [3], todayIndex: 3, completedToday: true });
  assert.equal(a.kind, "pickup_today");
  assert.equal(a.action, "Mark picked up");
});

test("non-pickup states have no date line", () => {
  assert.equal(getAttention({ preferredDays: [0], todayIndex: 0 }).pickupWhen, undefined);
  assert.equal(getAttention({}).pickupWhen, undefined);
});

test("formatPickupWhen writes the weekday, the date and the time", () => {
  const day = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date("2026-12-24T00:00:00"));
  assert.equal(formatPickupWhen("2026-12-24", "8–10 AM"), `${day} · 8–10 AM`);
});

test("formatPickupWhen keeps working when the date is unreadable", () => {
  assert.equal(formatPickupWhen("", "8–10 AM"), "8–10 AM");
  assert.equal(formatPickupWhen("not-a-date", "8–10 AM"), "8–10 AM");
});