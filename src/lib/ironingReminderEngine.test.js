// Static checks that the ironing reminders obey the same rules as every other reminder: the type
// switches, quiet hours and a snooze hold or suppress them, a first look never announces an old
// queue, and the engine can only ever show a notification — never change a garment.
//
// These read source text. They do not prove delivery on a device.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const engine = read("../components/notifications/IroningReminderEngine.jsx");
const layout = read("../Layout.jsx");
const home = read("../pages/Home.jsx");
const reminders = read("./ironingReminders.js");

const withoutComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("the engine is mounted once, in the Layout, so it works on every page", () => {
  assert.equal((layout.match(/<IroningReminderEngine\b/g) || []).length, 1);
  assert.match(layout, /import IroningReminderEngine from "@\/components\/notifications\/IroningReminderEngine"/);
  assert.match(layout, /<IroningReminderEngine currentPageName=\{currentPageName\} \/>/);
  // Home must not mount a second copy: two engines would announce the same garment twice.
  assert.doesNotMatch(home, /IroningReminderEngine/);
});

test("both ironing reminder types are governed by their own switch", () => {
  assert.match(engine, /isTypeOn\(settings, "newIroningItem"\)/);
  assert.match(engine, /isTypeOn\(settings, "ironing"\)/);
  // The ids really exist in the settings model, so a switch is never unreachable.
  const settings = read("./notificationSettings.js");
  assert.match(settings, /id: "ironing"/);
  assert.match(settings, /id: "newIroningItem"/);
});

test("quiet hours and a snooze hold the reminder instead of dropping it", () => {
  assert.match(engine, /isQuiet\(settings, nowMs\)/);
  assert.match(engine, /snoozeStore\.isSnoozed\("ironing", nowMs\)/);
  // A held reminder records nothing, so the next look after the hold delivers it.
  const heldBlock = engine.slice(engine.indexOf("if (!hasSeenIroningIds())"), engine.indexOf("// ── The daily digest ──"));
  assert.match(heldBlock, /else if \(!held\)/);
  const digestBlock = engine.slice(engine.indexOf("// ── The daily digest ──"));
  assert.match(digestBlock, /if \(!held\)/);
  assert.ok(
    digestBlock.indexOf("writeLastDigestDate") > digestBlock.indexOf("if (!held)"),
    "the digest date is only recorded once the hold has passed"
  );
});

test("the first look on a device seeds silently instead of announcing the whole queue", () => {
  const seedBlock = engine.slice(engine.indexOf("if (!hasSeenIroningIds())"), engine.indexOf("else if (!held)"));
  assert.match(seedBlock, /writeSeenIroningIds\(queueIds\(allItems\)\)/);
  assert.doesNotMatch(seedBlock, /showLaundryNotification/);
});

test("a garment is announced once, and a switched-off type cannot burst later", () => {
  const announceBlock = engine.slice(engine.indexOf("else if (!held)"), engine.indexOf("// ── The daily digest ──"));
  assert.match(announceBlock, /newlyQueued\(allItems, readSeenIroningIds\(\)\)/);
  // The ids are recorded whether or not the notification was shown.
  assert.ok(
    announceBlock.lastIndexOf("writeSeenIroningIds") > announceBlock.indexOf("canShow"),
    "the queue is recorded after the announcement, so it is recorded even when suppressed"
  );
});

test("a reminder never repeats what is already on screen", () => {
  assert.match(engine, /currentPageName === "Home" \|\| currentPageName === "IroningQueue"/);
  assert.match(engine, /document\.visibilityState === "visible"/);
});

test("a failed read announces nothing and records nothing", () => {
  const guard = engine.indexOf("if (isLoading || isError) return;");
  assert.ok(guard > -1, "the engine returns early on a failed or unfinished read");
  // Nothing is shown or recorded before the guard has run.
  assert.ok(guard < engine.indexOf("showLaundryNotification(line.title"));
  assert.ok(guard < engine.indexOf("writeSeenIroningIds(queueIds(allItems))"));
  assert.ok(guard < engine.indexOf("writeLastDigestDate("));
});

test("the engine reads the shared queue and never changes a garment", () => {
  assert.match(engine, /useIroningQueue\(\)/);
  const code = withoutComments(engine);
  assert.doesNotMatch(code, /entities\.ClothingItem/);
  assert.doesNotMatch(code, /ironingDonePatch|\.update\(|\.create\(|\.delete\(/);
  assert.doesNotMatch(code, /useMutation|useQuery/);
  // The queue rule itself is never re-implemented here.
  assert.doesNotMatch(code, /needs_ironing_now\s*(===|==|\|\|)/);
});

test("the digest is a once-a-day rule, in the person's own time zone", () => {
  assert.match(reminders, /export function digestDue/);
  assert.match(reminders, /DIGEST_HOUR = 9/);
  assert.match(reminders, /export function localDateKey/);
  assert.match(engine, /digestDue\(\{ lastDate: readLastDigestDate\(\), now, count: queued\.length \}\)/);
});

test("notifications are only shown when the person has them turned on", () => {
  assert.match(engine, /prefs\.notificationsEnabled && !watching/);
  assert.match(engine, /ensureServiceWorker\(\)/);
});