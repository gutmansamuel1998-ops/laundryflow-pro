// Run with: node --test src/lib/loadPlan.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_PLANNED_LOADS,
  countLabel,
  describeLoadPlan,
  isMultiLoadPlan,
  loadIndexOf,
  nextLoadPlan,
  parseLoadCount,
  planFields,
} from "./loadPlan.js";

// ── A blank answer is a complete answer ──────────────────────────────────────

test("a blank answer means 'not set', never zero loads", () => {
  for (const blank of [null, undefined, "", "   "]) {
    assert.equal(parseLoadCount(blank), null);
  }
  assert.equal(parseLoadCount(0), null);
  assert.equal(parseLoadCount("0"), null);
  assert.equal(parseLoadCount("abc"), null);
  assert.equal(parseLoadCount(-3), null);
  assert.equal(parseLoadCount(Number.NaN), null);
});

test("a real count is kept as a whole number and capped", () => {
  assert.equal(parseLoadCount(1), 1);
  assert.equal(parseLoadCount("3"), 3);
  assert.equal(parseLoadCount(2.4), 2);
  assert.equal(parseLoadCount(999), MAX_PLANNED_LOADS);
});

test("one load needs no counter, and no plan needs no wording", () => {
  assert.equal(isMultiLoadPlan(null), false);
  assert.equal(isMultiLoadPlan(1), false);
  assert.equal(isMultiLoadPlan(2), true);
  assert.equal(describeLoadPlan(null), "");
  assert.equal(describeLoadPlan({ planned_loads: 1, load_index: 1 }), "");
  assert.equal(describeLoadPlan({}), "");
});

// ── Where the person is in their plan ────────────────────────────────────────

test("a multi-load plan says which load is in progress", () => {
  assert.equal(describeLoadPlan({ planned_loads: 3, load_index: 1 }), "Load 1 of 3");
  assert.equal(describeLoadPlan({ planned_loads: 3, load_index: 3 }), "Load 3 of 3");
});

test("a record with no load_index is the first load, not an unknown one", () => {
  assert.equal(loadIndexOf({}), 1);
  assert.equal(loadIndexOf({ load_index: 0 }), 1);
  assert.equal(loadIndexOf({ load_index: "2" }), 2);
  assert.equal(describeLoadPlan({ planned_loads: 2 }), "Load 1 of 2");
});

// ── Carrying the plan into the next load ─────────────────────────────────────

test("the next load inherits the plan and moves one step along", () => {
  assert.deepEqual(nextLoadPlan({ planned_loads: 3, load_index: 1 }), { planned_loads: 3, load_index: 2 });
  assert.deepEqual(nextLoadPlan({ planned_loads: 2, load_index: 1 }), { planned_loads: 2, load_index: 2 });
});

test("a finished plan, a single load and no plan all offer nothing further", () => {
  assert.equal(nextLoadPlan({ planned_loads: 2, load_index: 2 }), null);
  assert.equal(nextLoadPlan({ planned_loads: 1, load_index: 1 }), null);
  assert.equal(nextLoadPlan({}), null);
  assert.equal(nextLoadPlan(null), null);
});

// ── What actually gets saved ─────────────────────────────────────────────────

test("an unanswered 'how many?' writes no plan fields at all", () => {
  assert.deepEqual(planFields(undefined), {});
  assert.deepEqual(planFields({}), {});
  assert.deepEqual(planFields({ planned_loads: null, load_index: null }), {});
});

test("an answered count is written, and the index only when it is real", () => {
  assert.deepEqual(planFields({ planned_loads: 2 }), { planned_loads: 2 });
  assert.deepEqual(planFields({ planned_loads: 2, load_index: 2 }), { planned_loads: 2, load_index: 2 });
  assert.deepEqual(planFields({ planned_loads: "3", load_index: "1" }), { planned_loads: 3, load_index: 1 });
});

test("a count is written as words only when it exists", () => {
  assert.equal(countLabel(null), "");
  assert.equal(countLabel(1), "1 load");
  assert.equal(countLabel(3), "3 loads");
});