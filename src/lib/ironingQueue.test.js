// Run with: node --test src/lib/ironingQueue.test.js
// The queue rule and the completion write, tested on their own so the behaviour cannot drift.
import test from "node:test";
import assert from "node:assert/strict";
import {
  isInIroningQueue,
  queueItems,
  ironingDonePatch,
  ironingQueueStatus,
  todayDate,
} from "./ironingQueue.js";

const garment = (over = {}) => ({ id: "g1", name: "Blue shirt", ...over });

test("requires_ironing alone does not create an outstanding task", () => {
  const item = garment({ requires_ironing: true, needs_ironing_now: false });
  assert.equal(isInIroningQueue(item), false);
  assert.deepEqual(queueItems([item]), []);
});

test("needs_ironing_now puts the garment in the queue", () => {
  const item = garment({ requires_ironing: true, needs_ironing_now: true });
  assert.equal(isInIroningQueue(item), true);
  assert.deepEqual(queueItems([item]), [item]);
});

test("a garment with both flags is queued once", () => {
  const item = garment({ requires_ironing: true, needs_ironing_now: true });
  assert.equal(queueItems([item, item]).length, 2);
  assert.equal(queueItems([item]).length, 1);
});

test("missing or ambiguous flags never join the queue on their own", () => {
  assert.equal(isInIroningQueue(garment()), false);
  assert.equal(isInIroningQueue(garment({ requires_ironing: true })), false);
  assert.equal(isInIroningQueue(garment({ needs_ironing_now: undefined })), false);
  assert.equal(isInIroningQueue(null), false);
  assert.deepEqual(queueItems(undefined), []);
  assert.deepEqual(queueItems({ items: [] }), []);
});

test("completing ironing removes the item and keeps its care characteristic", () => {
  const before = garment({ requires_ironing: true, needs_ironing_now: true, ironing_heat: "low" });
  const after = { ...before, ...ironingDonePatch(new Date(2026, 11, 14, 9, 30)) };

  assert.equal(isInIroningQueue(before), true);
  assert.equal(isInIroningQueue(after), false);
  assert.deepEqual(queueItems([after]), []);
  // The care characteristic and the care instructions survive the completion untouched.
  assert.equal(after.requires_ironing, true);
  assert.equal(after.ironing_heat, "low");
  assert.equal(after.name, "Blue shirt");
});

test("the completion write never mentions requires_ironing", () => {
  const patch = ironingDonePatch(new Date(2026, 11, 14, 9, 30));
  assert.deepEqual(Object.keys(patch).sort(), ["last_ironed", "needs_ironing_now"]);
  assert.equal("requires_ironing" in patch, false);
  assert.equal(patch.needs_ironing_now, false);
  assert.equal(patch.last_ironed, "2026-12-14");
});

test("last_ironed uses the person's own calendar day", () => {
  assert.equal(todayDate(new Date(2026, 0, 5, 23, 55)), "2026-01-05");
  assert.equal(todayDate(new Date(2026, 11, 31, 0, 5)), "2026-12-31");
});

test("the status line reads naturally for 0, 1 and many items", () => {
  assert.equal(ironingQueueStatus(0), "Nothing waiting to be ironed.");
  assert.equal(ironingQueueStatus(1), "1 item waiting to be ironed.");
  assert.equal(ironingQueueStatus(3), "3 items waiting to be ironed.");
  assert.equal(ironingQueueStatus(12), "12 items waiting to be ironed.");
});

test("the status line stays calm when handed a broken count", () => {
  assert.equal(ironingQueueStatus(undefined), "Nothing waiting to be ironed.");
  assert.equal(ironingQueueStatus(-2), "Nothing waiting to be ironed.");
  assert.equal(ironingQueueStatus(NaN), "Nothing waiting to be ironed.");
});