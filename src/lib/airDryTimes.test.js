// Run with: node --test src/lib/airDryTimes.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_FABRIC,
  FABRIC_DRY_HOURS,
  FABRIC_OPTIONS,
  fabricDryHint,
  fabricDryMinutes,
  fabricLabel,
  morningStillDryingLine,
} from "./airDryTimes.js";
import { MINUTE, startDryUpdate, confirmDryDoneUpdate } from "./laundrySession.js";

const T0 = new Date(2026, 11, 23, 21, 0, 0, 0).getTime(); // 9 PM, clothes go on the rack
const NEXT_MORNING = new Date(2026, 11, 24, 8, 0, 0, 0).getTime(); // 8 AM the next day

// An air-drying load, exactly as the session screen saves it.
const airDryLoad = (fabric = "cotton") => ({
  id: "load1",
  ...startDryUpdate({ id: "load1", current_state: "wash_finished" }, 180, true, T0),
  dry_fabric: fabric,
});

test("every fabric on the list has a dry time", () => {
  FABRIC_OPTIONS.forEach((option) => {
    assert.ok(Number.isFinite(FABRIC_DRY_HOURS[option.value]), `${option.value} needs a dry time`);
    assert.ok(fabricDryMinutes(option.value) > 0);
  });
});

test("a fabric's check-in length follows its own dry time", () => {
  assert.equal(fabricDryMinutes("synthetics"), 2 * 60);
  assert.equal(fabricDryMinutes("cotton"), 3 * 60);
  assert.equal(fabricDryMinutes("wool"), 6 * 60);
});

test("an unknown fabric falls back to a mixed load rather than no timer", () => {
  assert.equal(fabricDryMinutes("kevlar"), fabricDryMinutes(DEFAULT_FABRIC));
  assert.equal(fabricDryMinutes(undefined), fabricDryMinutes(DEFAULT_FABRIC));
  assert.equal(fabricLabel("kevlar"), "Mixed load");
});

test("the hint is an estimate, never a promise", () => {
  const hint = fabricDryHint("denim");
  assert.match(hint, /about 5 hours/);
  assert.match(hint, /Adjust it/);
  assert.equal(fabricDryHint("wool").includes("1 hours"), false);
});

test("the morning line appears when clothes went out before today", () => {
  const line = morningStillDryingLine(airDryLoad("denim"), NEXT_MORNING);
  assert.ok(line);
  assert.equal(line.kind, "still_drying");
  assert.match(line.title, /still air-drying/);
  assert.match(line.detail, /Denim/);
  assert.equal(line.hoursOut, 11);
});

test("the morning line stays quiet outside the morning, and for a load started today", () => {
  const load = airDryLoad();
  assert.equal(morningStillDryingLine(load, new Date(2026, 11, 24, 14, 0).getTime()), null);
  assert.equal(morningStillDryingLine(load, new Date(2026, 11, 24, 4, 30).getTime()), null);
  // Started this morning: not "still drying" from last night.
  assert.equal(morningStillDryingLine(load, T0 + 30 * MINUTE), null);
});

test("nothing air-drying means no morning line at all", () => {
  assert.equal(morningStillDryingLine(null, NEXT_MORNING), null);
  assert.equal(
    morningStillDryingLine({ id: "x", current_state: "drying", dry_guidance: "tumble_low", stage_start_time: new Date(T0).toISOString(), dry_timer_minutes: 45 }, NEXT_MORNING),
    null
  );
  // Already put away.
  const done = { ...airDryLoad(), ...confirmDryDoneUpdate(airDryLoad(), T0 + 60 * MINUTE) };
  assert.equal(morningStillDryingLine(done, NEXT_MORNING), null);
});