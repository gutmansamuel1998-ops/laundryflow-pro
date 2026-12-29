// Run with: node --test src/lib/notificationSettings.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  TYPE_IDS,
  deferPastQuietHours,
  describeQuietHours,
  formatClock,
  isQuiet,
  isTypeOn,
  parseClock,
  quietHoursEndAfter,
  quietWindow,
  repeatMode,
  repeatScale,
} from "./notificationSettings.js";

// Local-time helper: the quiet-hours logic reads the device clock, so the tests build local dates.
const at = (h, m = 0) => new Date(2026, 11, 24, h, m, 0, 0).getTime();

const atNextDay = (h, m = 0) => new Date(2026, 11, 25, h, m, 0, 0).getTime();

const withQuiet = (start, end) => ({
  ...DEFAULT_NOTIFICATION_SETTINGS,
  quietHours: { enabled: true, start, end },
});

test("the defaults change nothing for someone who never opened the settings", () => {
  assert.equal(quietWindow(DEFAULT_NOTIFICATION_SETTINGS), null);
  assert.equal(isQuiet(DEFAULT_NOTIFICATION_SETTINGS, at(23)), false);
  assert.equal(repeatMode(DEFAULT_NOTIFICATION_SETTINGS), "few");
  assert.equal(repeatScale(DEFAULT_NOTIFICATION_SETTINGS), 1);
  TYPE_IDS.forEach((id) => assert.equal(isTypeOn(DEFAULT_NOTIFICATION_SETTINGS, id), true));
});

test("a clock value is parsed strictly", () => {
  assert.equal(parseClock("22:00"), 1320);
  assert.equal(parseClock(" 7:05 "), 425);
  assert.equal(parseClock("24:00"), null);
  assert.equal(parseClock("7:60"), null);
  assert.equal(parseClock("evening"), null);
  assert.equal(parseClock(undefined), null);
  assert.equal(formatClock(1320), "22:00");
  assert.equal(formatClock(425), "07:05");
});

test("an overnight quiet window covers the hours either side of midnight", () => {
  const settings = withQuiet("22:00", "07:00");
  assert.equal(isQuiet(settings, at(22)), true);
  assert.equal(isQuiet(settings, at(23, 59)), true);
  assert.equal(isQuiet(settings, at(0)), true);
  assert.equal(isQuiet(settings, at(6, 59)), true);
  assert.equal(isQuiet(settings, at(7)), false);
  assert.equal(isQuiet(settings, at(12)), false);
  assert.equal(isQuiet(settings, at(21, 59)), false);
});

test("a same-day quiet window is supported too", () => {
  const settings = withQuiet("13:00", "14:00");
  assert.equal(isQuiet(settings, at(13, 30)), true);
  assert.equal(isQuiet(settings, at(14)), false);
  assert.equal(isQuiet(settings, at(12, 59)), false);
});

test("a window whose start equals its end is treated as off, never as a whole silent day", () => {
  const settings = withQuiet("09:00", "09:00");
  assert.equal(quietWindow(settings), null);
  assert.equal(isQuiet(settings, at(9)), false);
});

test("a reminder inside quiet hours is moved to the end of the window, not dropped", () => {
  const settings = withQuiet("22:00", "07:00");
  const evening = at(23, 30);
  const moved = deferPastQuietHours(settings, evening);
  assert.equal(moved, atNextDay(7)); // the following morning
  assert.equal(isQuiet(settings, moved), false);
  // Already outside the window: untouched.
  const afternoon = at(15);
  assert.equal(deferPastQuietHours(settings, afternoon), afternoon);
});

test("quiet hours end after a moment, whichever side of midnight it falls on", () => {
  const settings = withQuiet("22:00", "07:00");
  // 23:00 is inside the window, so it ends on the following morning.
  assert.equal(quietHoursEndAfter(settings, at(23)), atNextDay(7));
  // 02:00 is also inside it, but the window ends later the same day.
  assert.equal(quietHoursEndAfter(settings, at(2)), at(7));
  // With quiet hours off, nothing moves.
  assert.equal(quietHoursEndAfter(DEFAULT_NOTIFICATION_SETTINGS, at(23)), at(23));
});

test("the settings screen gets a plain sentence about the window", () => {
  assert.match(describeQuietHours(DEFAULT_NOTIFICATION_SETTINGS), /any time/);
  assert.match(describeQuietHours(withQuiet("22:00", "07:00")), /22:00 and 07:00/);
});

test("a type switch defaults to on for anything missing or unknown", () => {
  assert.equal(isTypeOn({}, "timer"), true);
  assert.equal(isTypeOn({ types: {} }, "ironing"), true);
  assert.equal(isTypeOn({ types: { ironing: false } }, "ironing"), false);
  // A neighbour's value never leaks into another type.
  assert.equal(isTypeOn({ types: { ironing: false } }, "timer"), true);
});

test("repeat mode decides how long the follow-ups keep coming", () => {
  assert.equal(repeatMode({ repeat: "once" }), "once");
  assert.equal(repeatMode({ repeat: "until_done" }), "until_done");
  assert.equal(repeatMode({ repeat: "nonsense" }), "few");
  assert.equal(repeatScale({ repeat: "once" }), 0);
  assert.equal(repeatScale({ repeat: "until_done" }), 2);
});