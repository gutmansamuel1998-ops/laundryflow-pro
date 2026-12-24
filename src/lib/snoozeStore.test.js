// Run with: node --test src/lib/snoozeStore.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { SNOOZE_ALL, describeSnooze, createSnoozeStore } from "./snoozeStore.js";

// A tiny localStorage stand-in, so a test never touches the browser's real storage.
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const T0 = Date.parse("2026-12-24T12:00:00.000Z");
const MIN = 60000;

test("a snooze holds one kind of reminder until its deadline", () => {
  const store = createSnoozeStore({ storage: memoryStorage() });
  assert.equal(store.isSnoozed("timer", T0), false);
  store.snooze("timer", 30, T0);
  assert.equal(store.isSnoozed("timer", T0 + 29 * MIN), true);
  assert.equal(store.isSnoozed("timer", T0 + 30 * MIN), false);
  // Another kind is untouched.
  assert.equal(store.isSnoozed("ironing", T0 + MIN), false);
});

test("snoozing everything holds every kind, including one snoozed on its own", () => {
  const store = createSnoozeStore({ storage: memoryStorage() });
  store.snooze("ironing", 15, T0);
  store.snoozeAll(60, T0);
  assert.equal(store.isSnoozed("timer", T0 + MIN), true);
  assert.equal(store.isSnoozed("ironing", T0 + MIN), true);
  // The later of the two deadlines is when that kind comes back.
  assert.equal(store.resumeAt("ironing", T0), T0 + 60 * MIN);
  assert.equal(store.isSnoozed("timer", T0 + 60 * MIN), false);
});

test("a deadline in the past is ignored, so a snooze can never silence the app forever", () => {
  const storage = memoryStorage();
  const store = createSnoozeStore({ storage });
  store.snooze("timer", 15, T0);
  assert.equal(store.isSnoozed("timer", T0 + 16 * MIN), false);
  // A clock that was wrong when the snooze was written leaves nothing behind either.
  storage.setItem("lf_snooze_v1", JSON.stringify({ timer: T0 - MIN }));
  assert.equal(store.isSnoozed("timer", T0), false);
  assert.deepEqual(store.active(T0), []);
});

test("a snooze can be cleared early", () => {
  const store = createSnoozeStore({ storage: memoryStorage() });
  store.snooze("timer", 60, T0);
  store.clear("timer");
  assert.equal(store.isSnoozed("timer", T0 + MIN), false);

  store.snoozeAll(60, T0);
  store.clearAll();
  assert.equal(store.isSnoozed("timer", T0 + MIN), false);
});

test("the settings screen can list what is currently held", () => {
  const store = createSnoozeStore({ storage: memoryStorage() });
  store.snooze("ironing", 30, T0);
  store.snooze("timer", 15, T0);
  assert.deepEqual(
    store.active(T0).map((s) => s.scope),
    ["timer", "ironing"]
  );
});

test("storage that is unavailable never breaks a snooze", () => {
  const store = createSnoozeStore({ storage: null });
  store.snooze("timer", 30, T0);
  assert.equal(store.isSnoozed("timer", T0 + MIN), false); // nothing persisted, nothing crashes
});

test("a nonsense duration still produces a short, real hold", () => {
  const store = createSnoozeStore({ storage: memoryStorage() });
  store.snooze("timer", "soon", T0);
  assert.equal(store.isSnoozed("timer", T0 + 30 * 1000), true);
});

test("the status line counts down calmly", () => {
  assert.match(describeSnooze(T0 + 12 * MIN, T0), /12 minutes/);
  assert.match(describeSnooze(T0 + 30 * 1000, T0), /less than a minute/);
  assert.match(describeSnooze(T0 + 75 * MIN, T0), /1 hour 15 min/);
  assert.equal(SNOOZE_ALL, "all");
});