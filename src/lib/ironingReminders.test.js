// Run with: node --test src/lib/ironingReminders.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  digestDue,
  hasSeenIroningIds,
  ironingDigest,
  ironingNames,
  ironingReminderText,
  localDateKey,
  newIroningItemLine,
  newIroningItemsLine,
  newlyQueued,
  queueIds,
  readLastDigestDate,
  readSeenIroningIds,
  writeLastDigestDate,
  writeSeenIroningIds,
} from "./ironingReminders.js";

// The queue rule itself is covered in ironingQueue.test.js; these fixtures only need to be
// recognisable as queued items.
const item = (id, name, extra = {}) => ({ id, name, requires_ironing: true, needs_ironing_now: true, ...extra });

const THREE = [item("a", "Blue shirt"), item("b", "Grey trousers"), item("c", "White blouse")];

test("the digest names what is waiting, and the count matches the names", () => {
  const digest = ironingDigest(THREE);
  assert.equal(digest.count, 3);
  assert.deepEqual(digest.names, ["Blue shirt", "Grey trousers", "White blouse"]);
  assert.match(digest.text, /3 items waiting/);
  assert.match(digest.detail, /Blue shirt/);
  assert.match(digest.detail, /White blouse/);
});

test("an empty queue is a calm sentence, never a zero", () => {
  const digest = ironingDigest([]);
  assert.equal(digest.count, 0);
  assert.equal(digest.text, "Nothing waiting to be ironed.");
  assert.equal(ironingReminderText([]), null);
});

test("one item is described in the singular", () => {
  const digest = ironingDigest([item("a", "Blue shirt")]);
  assert.equal(digest.text, "1 item waiting to be ironed.");
  assert.equal(digest.detail, "Blue shirt");
  const reminder = ironingReminderText([item("a", "Blue shirt")]);
  assert.equal(reminder.title, "1 item is waiting to be ironed");
  assert.match(reminder.body, /Blue shirt/);
});

test("a long queue names a few and summarises the rest", () => {
  const many = Array.from({ length: 9 }, (_, i) => item(`i${i}`, `Item ${i + 1}`));
  const digest = ironingDigest(many);
  assert.equal(digest.count, 9);
  assert.match(digest.detail, /and 4 more/);
  const reminder = ironingReminderText(many);
  assert.equal(reminder.names.length, 9);
  assert.match(reminder.body, /and 6 more/);
});

test("items that are not in the queue never inflate the count", () => {
  const items = [
    item("a", "Blue shirt"),
    item("b", "Not queued", { needs_ironing_now: false }),
    item("c", "No ironing", { requires_ironing: false, needs_ironing_now: false }),
  ];
  assert.deepEqual(ironingNames(items), ["Blue shirt"]);
});

test("an item joining the queue is announced once", () => {
  const seen = queueIds(THREE.slice(0, 2));
  const fresh = newlyQueued(THREE, seen);
  assert.deepEqual(fresh.map((i) => i.name), ["White blouse"]);
  // Looking again with the queue remembered announces nothing.
  assert.deepEqual(newlyQueued(THREE, queueIds(THREE)), []);
  const line = newIroningItemLine(fresh[0]);
  assert.match(line.body, /White blouse/);
});

test("an item that was ironed and re-queued counts as new again", () => {
  // It left the queue, so it is not in the remembered ids.
  const afterIroning = queueIds(THREE.slice(1));
  const back = newlyQueued(THREE, afterIroning);
  assert.deepEqual(back.map((i) => i.name), ["Blue shirt"]);
});

test("the remembered ids survive a round trip and a corrupt store is ignored", () => {
  const map = new Map();
  const storage = { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)) };
  writeSeenIroningIds(["a", "b", "a"], storage);
  assert.deepEqual(readSeenIroningIds(storage), ["a", "b"]);

  storage.setItem("lf_ironing_seen_v1", "{not json");
  assert.deepEqual(readSeenIroningIds(storage), []);
  assert.deepEqual(readSeenIroningIds(null), []);
});

// ─── The daily digest and the first-look seed ────────────────────────────────

const memoryStorage = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), map };
};

test("nothing is waiting, so there is no digest to send", () => {
  const evening = new Date(2026, 11, 24, 20, 0);
  assert.equal(digestDue({ lastDate: null, now: evening, count: 0 }), false);
});

test("the digest waits for its hour, then goes once for the day", () => {
  const morning = new Date(2026, 11, 24, 8, 59);
  const later = new Date(2026, 11, 24, 9, 0);
  assert.equal(digestDue({ lastDate: null, now: morning, count: 2 }), false);
  assert.equal(digestDue({ lastDate: null, now: later, count: 2 }), true);
  // Already sent today: a second look in the afternoon says nothing.
  assert.equal(digestDue({ lastDate: "2026-12-24", now: new Date(2026, 11, 24, 17, 0), count: 2 }), false);
  // A new day owes a new digest.
  assert.equal(digestDue({ lastDate: "2026-12-24", now: new Date(2026, 11, 25, 9, 30), count: 2 }), true);
});

test("the digest date is the person's own day, not UTC", () => {
  // 23:30 local on the 24th is already the 25th in UTC; the digest must still count as the 24th.
  assert.equal(localDateKey(new Date(2026, 11, 24, 23, 30)), "2026-12-24");
});

test("a digest date survives a round trip and a corrupt store is ignored", () => {
  const storage = memoryStorage();
  assert.equal(readLastDigestDate(storage), null);
  writeLastDigestDate("2026-12-24", storage);
  assert.equal(readLastDigestDate(storage), "2026-12-24");
  storage.setItem("lf_ironing_digest_v1", "");
  assert.equal(readLastDigestDate(storage), null);
  assert.equal(readLastDigestDate(null), null);
});

test("the first look on a device is told apart from an empty queue", () => {
  const storage = memoryStorage();
  // Never looked: nothing stored. This is the seed case, not "the queue is empty".
  assert.equal(hasSeenIroningIds(storage), false);
  writeSeenIroningIds([], storage);
  // Looked, and found nothing waiting.
  assert.equal(hasSeenIroningIds(storage), true);
  assert.deepEqual(readSeenIroningIds(storage), []);
  assert.equal(hasSeenIroningIds(null), false);
});

test("several garments joining at once are summarised in one line", () => {
  const line = newIroningItemsLine([
    item("a", "Blue shirt"),
    item("b", "Grey trousers"),
    item("c", "White blouse"),
    item("d", "Navy skirt"),
  ]);
  assert.equal(line.count, 4);
  assert.match(line.title, /4 items added/);
  assert.match(line.body, /Blue shirt/);
  assert.match(line.body, /and 1 more/);

  // One garment reuses the single-item wording rather than a count.
  const single = newIroningItemsLine([item("a", "Blue shirt")]);
  assert.equal(single.title, "Added to your ironing queue");
  assert.equal(newIroningItemsLine([]), null);
  assert.equal(newIroningItemsLine([{ id: "z", name: "Not queued" }]), null);
});