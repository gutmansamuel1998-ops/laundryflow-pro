// Run with: node --test src/lib/laundrySession.test.js
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "./laundrySession.js";

const T0 = Date.parse("2026-11-08T12:00:00.000Z");
const min = (n) => n * L.MINUTE;
const withId = (payload, id = "load1") => ({ id, ...payload });

test("starting laundry creates a washing session with a timestamped timer", () => {
  const p = L.newLoadPayload(35, T0);
  assert.equal(p.current_state, "washing");
  assert.equal(p.status, "active");
  assert.equal(p.wash_timer_minutes, 35);
  assert.equal(p.stage_start_time, new Date(T0).toISOString());
  assert.deepEqual(p.state_history.map((h) => h.state), ["washing"]);
});

test("timer is derived from timestamps (accurate after refresh or navigation)", () => {
  const load = withId(L.newLoadPayload(35, T0));
  const t = L.getTimer(load, T0 + min(10));
  assert.equal(t.remainingMs, min(25));
  assert.equal(t.elapsed, false);
  // "Refresh": serialize and re-read the record; nothing else is needed to restore it.
  const restored = JSON.parse(JSON.stringify(load));
  assert.equal(L.getTimer(restored, T0 + min(10)).remainingMs, min(25));
  assert.equal(L.getPhase(restored, T0 + min(10)), "wash_running");
});

test("an expired timer NEVER advances the stage; it only prompts", () => {
  const load = withId(L.newLoadPayload(35, T0));
  const later = T0 + min(300);
  assert.equal(L.getPhase(load, later), "wash_elapsed");
  assert.equal(load.current_state, "washing"); // unchanged: no function mutates or auto-advances
  assert.equal(load.status, "active");
});

test("full happy path needs an explicit action at every physical step", () => {
  let load = withId(L.newLoadPayload(30, T0));
  assert.equal(L.getPhase(load, T0 + min(1)), "wash_running");

  load = { ...load, ...L.confirmTransferUpdate(load, T0 + min(32)) };
  assert.equal(load.current_state, "wash_finished");
  assert.equal(L.getPhase(load, T0 + min(33)), "dryer_setup");
  assert.equal(L.getTimer(load, T0 + min(33)), null); // no timer until the user starts the dryer

  load = { ...load, ...L.startDryUpdate(load, 45, false, T0 + min(34)) };
  assert.equal(load.current_state, "drying");
  assert.equal(load.dry_guidance, "tumble_medium");
  assert.equal(L.getPhase(load, T0 + min(40)), "dry_running");
  assert.equal(L.getPhase(load, T0 + min(34 + 45)), "dry_elapsed");
  assert.equal(load.current_state, "drying"); // still not complete

  load = { ...load, ...L.completeUpdate(load, T0 + min(90)) };
  assert.equal(load.current_state, "completed");
  assert.equal(load.status, "completed");
  assert.ok(load.completed_at);
  assert.deepEqual(load.state_history.map((h) => h.state), ["washing", "wash_finished", "drying", "completed"]);
  assert.equal(L.getPhase(load, T0 + min(91)), "done");
});

test("early finish is allowed: user can confirm before the estimate", () => {
  const load = withId(L.newLoadPayload(60, T0));
  const next = L.confirmTransferUpdate(load, T0 + min(20));
  assert.equal(next.current_state, "wash_finished");
  const dry = withId({ ...L.newLoadPayload(10, T0), ...L.startDryUpdate({}, 60, false, T0) });
  assert.equal(L.confirmDryDoneUpdate(dry, T0 + min(5)).current_state, "dry_finished");
});

test("air-drying reuses the drying stage with hang_dry guidance", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const u = L.startDryUpdate({ ...load, dry_guidance: "tumble_low" }, 120, true, T0 + min(30));
  assert.equal(u.dry_guidance, "hang_dry");
  assert.equal(u.dry_timer_minutes, 120);
  // Switching back from air-dry to the dryer must not keep hang_dry.
  const back = L.startDryUpdate({ ...load, dry_guidance: "hang_dry" }, 45, false, T0);
  assert.equal(back.dry_guidance, "tumble_medium");
});

test("extension before expiry adds to the duration", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const u = L.extendUpdate(load, 5, T0 + min(10));
  assert.equal(u.wash_timer_minutes, 35);
  assert.equal(u.wash_complete_notified, false);
});

test("extension after expiry counts five minutes from the tap, not from the old end", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const tap = T0 + min(50); // 20 minutes overdue
  const u = L.extendUpdate(load, 5, tap);
  const extended = { ...load, ...u };
  const t = L.getTimer(extended, tap);
  assert.equal(t.elapsed, false);
  assert.equal(Math.round(t.remainingMs / L.MINUTE), 5);
  assert.equal(L.getPhase(extended, tap), "wash_running");
});

test("extension targets the dry timer when drying", () => {
  const load = withId({ ...L.newLoadPayload(30, T0), ...L.startDryUpdate({}, 45, false, T0) });
  const u = L.extendUpdate(load, 5, T0 + min(10));
  assert.equal(u.dry_timer_minutes, 50);
  assert.equal(u.dry_complete_notified, false);
  assert.equal("wash_timer_minutes" in u, false);
});

test("cancel keeps the record (abandoned) and never deletes", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const u = L.cancelUpdate(load, T0 + min(2));
  assert.equal(u.status, "abandoned");
  assert.equal(u.current_state, "abandoned");
  assert.equal(u.state_history.length, 2);
});

test("legacy states map to sensible phases", () => {
  assert.equal(L.getPhase({ current_state: "load_created" }, T0), "ready");
  assert.equal(L.getPhase({ current_state: "abandoned" }, T0), "ready");
  assert.equal(L.getPhase({ current_state: "dry_finished" }, T0), "put_away");
  assert.equal(L.getPhase({ current_state: "washing" }, T0), "wash_elapsed"); // no timer data: ask the user
  assert.equal(L.getPhase(null, T0), "none");
});

test("pickCurrentLoad only returns active loads", () => {
  assert.equal(L.pickCurrentLoad([]), null);
  assert.equal(L.pickCurrentLoad([{ id: "a", status: "completed" }, { id: "b", status: "active" }]).id, "b");
});

// ─── Reminder events ───────────────────────────────────────────────────────────

const run = (load, now, level, fired = []) => L.getDueEvents({ load, now, level, fired });

test("standard level: five-minute warning, one-minute warning, then done, each once", () => {
  const load = withId(L.newLoadPayload(30, T0));
  assert.equal(run(load, T0 + min(10), "standard").notify, null);

  const five = run(load, T0 + min(25) + 1000, "standard");
  assert.equal(five.notify.id, "five_min");
  assert.equal(five.notify.body, "Your laundry is almost ready!");

  const noRepeat = run(load, T0 + min(26), "standard", five.markFired);
  assert.equal(noRepeat.notify, null);

  const one = run(load, T0 + min(29) + 5000, "standard", five.markFired);
  assert.equal(one.notify.id, "one_min");
  assert.equal(one.notify.body, "Let's finish this round!");

  const done = run(load, T0 + min(30), "standard", [...five.markFired, ...one.markFired]);
  assert.equal(done.notify.id, "done");
  assert.equal(done.notify.body, "Time to move your clothes!");
});

test("drying copy asks the user to put clothes away", () => {
  const load = withId({ ...L.newLoadPayload(30, T0), ...L.startDryUpdate({}, 40, false, T0) });
  const done = run(load, T0 + min(40), "standard", ["five_min", "one_min"]);
  assert.equal(done.notify.body, "Time to put your clothes away!");
});

test("minimal level only notifies at completion; off never notifies", () => {
  const load = withId(L.newLoadPayload(30, T0));
  assert.equal(run(load, T0 + min(26), "minimal").notify, null);
  assert.equal(run(load, T0 + min(30), "minimal").notify.id, "done");
  assert.equal(run(load, T0 + min(500), "off").notify, null);
  assert.deepEqual(run(load, T0 + min(500), "off").markFired, []);
});

test("no five-minute warning for timers of five minutes or less", () => {
  const load = withId(L.newLoadPayload(5, T0));
  assert.equal(run(load, T0 + 1000, "standard").notify, null);
});

test("persistent level nudges every 3 minutes at first, then widens, and is capped", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const base = ["five_min", "one_min", "done"];
  const n1 = run(load, T0 + min(30) + min(3), "persistent", base);
  assert.equal(n1.notify.id, "nudge_1");
  const n2 = run(load, T0 + min(30) + min(6), "persistent", [...base, "nudge_1"]);
  assert.equal(n2.notify.id, "nudge_2");
  const capped = run(load, T0 + min(30) + min(3000), "persistent", base);
  assert.equal(capped.markFired.at(-1), `nudge_${L.IDLE_LADDER.persistent.length}`);
});

test("standard level escalates at 10, 30 and 60 minutes, at most 3", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const fired = ["done", "five_min", "one_min"];
  assert.equal(run(load, T0 + min(30) + min(9), "standard", fired).notify, null);
  assert.equal(run(load, T0 + min(30) + min(10), "standard", fired).notify.id, "nudge_1");
  // The second gap is longer than the first: 20 more minutes, not another 10.
  assert.equal(run(load, T0 + min(30) + min(29), "standard", fired).notify.id, "nudge_1");
  assert.equal(run(load, T0 + min(30) + min(30), "standard", fired).notify.id, "nudge_2");
  assert.equal(run(load, T0 + min(30) + min(60), "standard", fired).notify.id, "nudge_3");
  const far = run(load, T0 + min(30) + min(1000), "standard", fired);
  assert.equal(far.markFired.at(-1), "nudge_3");
});

test("catch-up after a long absence shows only the most recent reminder", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const r = run(load, T0 + min(30) + min(25), "standard");
  assert.equal(r.notify.id, "nudge_1"); // 10 minutes has passed, 30 has not
  assert.ok(r.markFired.includes("done"));
  assert.ok(r.markFired.includes("five_min")); // stale warnings are marked, not shown
});

test("extending re-arms done/one-minute/nudges", () => {
  const rearmed = L.rearmFired(["five_min", "one_min", "done", "nudge_1"], 5 * L.MINUTE);
  assert.deepEqual(rearmed, ["five_min"]);
  assert.deepEqual(L.rearmFired(["five_min", "done"], 10 * L.MINUTE), []);
});

// ─── Air-drying: a check-in, never a machine finishing ────────────────────────

const airDryLoad = (minutes = 120) =>
  withId({ ...L.newLoadPayload(30, T0), ...L.startDryUpdate({}, minutes, true, T0) });

test("air-drying is recognised from the saved record alone", () => {
  assert.equal(L.isAirDry(airDryLoad()), true);
  assert.equal(L.wasAirDried(airDryLoad()), true);
  // A machine-dry load is never mistaken for air-drying, in either direction.
  const machine = withId({ ...L.newLoadPayload(30, T0), ...L.startDryUpdate({}, 40, false, T0) });
  assert.equal(L.isAirDry(machine), false);
  assert.equal(L.wasAirDried(machine), false);
  // Washing and completed loads are not air-drying even with the guidance left on the record.
  assert.equal(L.isAirDry(withId(L.newLoadPayload(30, T0))), false);
  assert.equal(L.isAirDry(null), false);
});

test("air-drying never gets machine-dryer countdown warnings", () => {
  const load = airDryLoad();
  assert.equal(run(load, T0 + min(115), "standard").notify, null);
  assert.equal(run(load, T0 + min(119), "persistent").notify, null);
});

test("the air-dry check-in asks the user to look, and never claims the clothes are dry", () => {
  const load = airDryLoad();
  const due = run(load, T0 + min(120), "standard");
  assert.equal(due.notify.id, "done");
  assert.equal(due.notify.title, "Air-dry check-in");
  assert.match(due.notify.body, /check your clothes/i);
  assert.match(due.notify.body, /damp/i);
  assert.doesNotMatch(`${due.notify.title} ${due.notify.body}`, /dryer|fold|is done/i);
});

test("air-dry follow-ups never claim the clothes are ready to put away", () => {
  const load = airDryLoad();
  const n1 = run(load, T0 + min(150), "standard", ["done"]);
  assert.equal(n1.notify.id, "nudge_1");
  assert.match(n1.notify.body, /check/i);
  assert.doesNotMatch(n1.notify.body, /ready to put away|finished|fold/i);
});

test("machine-dryer reminders are unchanged", () => {
  const load = withId({ ...L.newLoadPayload(30, T0), ...L.startDryUpdate({}, 40, false, T0) });
  const five = run(load, T0 + min(35) + 1000, "standard");
  assert.equal(five.notify.id, "five_min");
  assert.equal(five.notify.body, "Your laundry is almost ready!");
  const done = run(load, T0 + min(40), "standard", ["five_min", "one_min"]);
  assert.equal(done.notify.body, "Time to put your clothes away!");
});

test("air-dry reminders respect the reminder level and fire the check-in once", () => {
  const load = airDryLoad();
  assert.equal(run(load, T0 + min(120), "off").notify, null);
  assert.equal(run(load, T0 + min(120), "minimal").notify.id, "done");
  const first = run(load, T0 + min(120), "standard");
  assert.equal(first.notify.id, "done");
  assert.equal(run(load, T0 + min(121), "standard", first.markFired).notify, null);
});

test("air-dry check-ins keep returning until the clothes are marked done", () => {
  const load = airDryLoad();
  // The check-in, then a follow-up at 30, 60 and 90 minutes past it: an air-dry reminder is not a
  // single one-shot flag.
  assert.equal(run(load, T0 + min(150), "standard", ["done"]).notify.id, "nudge_1");
  assert.equal(run(load, T0 + min(180), "standard", ["done", "nudge_1"]).notify.id, "nudge_2");
  assert.equal(run(load, T0 + min(210), "standard", ["done", "nudge_1", "nudge_2"]).notify.id, "nudge_3");
  // Marking them done ends the whole series.
  const finished = { ...load, ...L.completeUpdate(load, T0 + min(200)) };
  assert.equal(run(finished, T0 + min(400), "standard").notify, null);
});

test("an air-dry load with no usable timer produces no reminders", () => {
  const load = { id: "load1", current_state: "drying", dry_guidance: "hang_dry", dry_timer_minutes: 120 };
  assert.deepEqual(run(load, T0, "standard"), { notify: null, markFired: [] });
});

test("a long air-dry check-in still behaves as a check-in after an extension", () => {
  const load = airDryLoad(720);
  assert.equal(run(load, T0 + min(719), "standard").notify, null);
  const extended = { ...load, ...L.extendUpdate(load, 5, T0 + min(720)) };
  const fired = L.rearmFired(["done"], 5 * L.MINUTE); // what the store does after an extension
  assert.deepEqual(fired, []);
  assert.equal(run(extended, T0 + min(720), "standard", fired).notify, null);
  const later = run(extended, T0 + min(725), "standard", fired);
  assert.equal(later.notify.id, "done");
  assert.equal(later.notify.title, "Air-dry check-in");
});

test("a completed or cancelled air-dry load never reminds again", () => {
  const load = airDryLoad();
  const done = { ...load, ...L.completeUpdate(load, T0 + min(120)) };
  const cancelled = { ...load, ...L.cancelUpdate(load, T0 + min(60)) };
  assert.equal(run(done, T0 + min(300), "persistent").notify, null);
  assert.equal(run(cancelled, T0 + min(300), "persistent").notify, null);
});

test("step wording follows the drying method, and machine wording is untouched", () => {
  assert.equal(L.phaseInfo("dry_running", { airDry: true }).title, "Air-drying");
  assert.equal(L.phaseInfo("dry_elapsed", { airDry: true }).title, "Time to check your clothes");
  assert.match(L.nextAction("dry_running", { airDry: true }), /air-dry until the next check-in/);
  assert.match(L.nextAction("dry_elapsed", { airDry: true }), /Check whether your clothes are dry/);

  assert.equal(L.phaseInfo("dry_running").title, "Drying");
  assert.equal(L.phaseInfo("dry_elapsed").title, "Time to put your clothes away");
  assert.equal(L.nextAction("dry_running"), "Wait for your dryer to finish, then put your clothes away.");
  assert.equal(L.nextAction("dry_elapsed"), "Check your dryer, take your clothes out, and put them away.");
  // Steps (and therefore the progress list) never move because of the wording.
  assert.equal(L.phaseInfo("dry_running", { airDry: true }).step, L.phaseInfo("dry_running").step);
});

test("Bubbles lines match the spec examples", () => {
  const load = withId(L.newLoadPayload(30, T0));
  const at = (offset) => L.bubblesLine("wash_running", L.getTimer(load, T0 + offset));
  assert.equal(at(min(10)).headline, "Your wash is running.");
  assert.equal(at(min(25)).headline, "Your laundry is almost ready!");
  assert.equal(at(min(29) + 5000).headline, "Let's finish this round!");
  assert.equal(L.bubblesLine("wash_elapsed", null).headline, "Time to move your clothes!");
  assert.equal(L.bubblesLine("dryer_setup", null).headline, "Nice work! Let's start drying.");
  assert.equal(L.bubblesLine("done", null).headline, "You did it! Laundry complete!");
});

// ─── Bubbles air-dry guidance (Phase 2A.1) ───────────────────────────────────

const airLoad = (minutes = 120) => ({
  id: "load1",
  status: "active",
  current_state: "drying",
  dry_guidance: "hang_dry",
  dry_timer_minutes: minutes,
  stage_start_time: new Date(T0).toISOString(),
});
const machineLoad = (minutes = 120) => ({ ...airLoad(minutes), dry_guidance: "tumble_low" });

// Exactly what the Session screen does: phase and timer from the saved record, air-dry read from it.
const bubblesFor = (load, at) =>
  L.bubblesLine(L.getPhase(load, at), L.getTimer(load, at), { airDry: L.isAirDry(load) });

test("Bubbles recognises air-drying from the saved Load alone", () => {
  const at = T0 + min(30);
  assert.equal(L.isAirDry(airLoad()), true);
  assert.equal(bubblesFor(airLoad(), at).headline, "Your clothes are air-drying.");
  // Identical timings with machine guidance keep the machine line.
  assert.equal(bubblesFor(machineLoad(), at).headline, "Your clothes are drying.");
});

test("air-dry Bubbles lines never mention a machine dryer", () => {
  const lines = [
    ...[0, 1, 5, 30, 60, 110, 115, 119, 120, 200].map((n) => bubblesFor(airLoad(), T0 + min(n))),
    L.bubblesLine("dryer_setup", null, { airDry: true }),
    L.bubblesLine("dry_elapsed", null, { airDry: true }),
    L.bubblesLine("put_away", null, { airDry: true }),
  ];
  for (const line of lines) {
    assert.doesNotMatch(`${line.headline} ${line.detail}`, /dryer|tumble|machine/i);
  }
});

test("air-drying does not count down or say the clothes are almost ready", () => {
  const mid = bubblesFor(airLoad(), T0 + min(30));
  const fiveLeft = bubblesFor(airLoad(), T0 + min(115));
  const oneLeft = bubblesFor(airLoad(), T0 + min(119) + 30000);
  // No tiered countdown copy at all, right up to the check-in.
  for (const line of [fiveLeft, oneLeft]) {
    assert.doesNotMatch(`${line.headline} ${line.detail}`, /almost|finish/i);
    assert.equal(line.headline, mid.headline);
  }
  // The one time-based line names the check-in, never the fabric.
  assert.match(fiveLeft.detail, /check-in is coming up/i);
  assert.doesNotMatch(oneLeft.detail, /ready to put|dry already/i);
});

test("the air-dry check-in never claims the clothes are dry", () => {
  const at = T0 + min(120);
  assert.equal(L.getPhase(airLoad(), at), "dry_elapsed");
  const due = bubblesFor(airLoad(), at);
  assert.equal(due.headline, "Time to check your clothes!");
  assert.match(due.detail, /still damp\?/i);
  assert.match(due.detail, /only an estimate/i);
  assert.doesNotMatch(`${due.headline} ${due.detail}`, /are dry|is dry|dry already|ready to put/i);
});

test("the put-away line follows the person's own confirmation", () => {
  const line = L.bubblesLine("put_away", null, { airDry: true });
  assert.equal(line.headline, "Great! You're ready for the put-away step.");
  assert.doesNotMatch(`${line.headline} ${line.detail}`, /dryer|are dry|detected/i);
});

test("machine-drying Bubbles lines are unchanged", () => {
  const load = machineLoad(45);
  const at = (n) => bubblesFor(load, T0 + n);
  assert.equal(at(min(10)).headline, "Your clothes are drying.");
  assert.equal(at(min(40)).headline, "Your laundry is almost ready!");
  assert.equal(at(min(40)).detail, "About five minutes left. A good moment to head over and put your clothes away.");
  assert.equal(at(min(44) + 30000).headline, "Let's finish this round!");
  assert.equal(L.bubblesLine("dryer_setup", null, { airDry: false }).detail, "Set the dryer, start it, then start the timer here.");
  assert.equal(L.bubblesLine("dry_elapsed", null).detail, "Check the dryer, take your clothes out, and put them away. One small step at a time.");
  assert.equal(L.bubblesLine("put_away", null).headline, "Time to put your clothes away!");
});

test("completing or cancelling leaves no stale air-dry guidance", () => {
  const load = airLoad();
  const done = { ...load, ...L.completeUpdate(load, T0 + min(130)) };
  const cancelled = { ...load, ...L.cancelUpdate(load, T0 + min(130)) };
  // Nothing active is left, so Bubbles is back to its neutral greeting, not the air-dry lines.
  assert.equal(L.pickCurrentLoad([done]), null);
  assert.equal(L.pickCurrentLoad([cancelled]), null);
  const neutral = L.bubblesLine(L.getPhase(null, T0), null, { airDry: false });
  assert.doesNotMatch(`${neutral.headline} ${neutral.detail}`, /air-dry|air-drying|check-in/i);
});

test("air-dry wording changes no timer and no reminder event", () => {
  const air = airLoad(120);
  const machine = machineLoad(120);
  const at = T0 + min(115);
  assert.deepEqual(L.getTimer(air, at), L.getTimer(machine, at));
  // The check-in fires at the same moment and under the same id as the machine dry-complete event.
  assert.equal(run(air, T0 + min(120), "standard").notify.id, run(machine, T0 + min(120), "standard").notify.id);
});

// ── How many loads a session plans (always optional) ────────────────────────

test("starting laundry without saying how many loads writes no plan at all", () => {
  const p = L.newLoadPayload(35, T0);
  assert.equal("planned_loads" in p, false);
  assert.equal("load_index" in p, false);
  assert.deepEqual(L.newLoadPayload(35, T0, null), L.newLoadPayload(35, T0));
});

test("a stated load plan is saved with the load, and nothing else changes", () => {
  const plain = L.newLoadPayload(35, T0);
  const planned = L.newLoadPayload(35, T0, { planned_loads: 3 });
  assert.equal(planned.planned_loads, 3);
  assert.equal(planned.load_index, undefined);
  const { planned_loads: _ignored, ...rest } = planned;
  assert.deepEqual(rest, plain);
});

test("the next load of the same plan keeps the count and moves one step along", () => {
  const next = L.newLoadPayload(35, T0, { planned_loads: 3, load_index: 2 });
  assert.equal(next.planned_loads, 3);
  assert.equal(next.load_index, 2);
});

test("a never-started legacy load can be given a plan when it starts", () => {
  const update = L.startWashUpdate({ id: "old" }, 30, T0, { planned_loads: 2 });
  assert.equal(update.planned_loads, 2);
  assert.equal(update.current_state, "washing");
  // Without a plan the update is unchanged from before.
  assert.equal("planned_loads" in L.startWashUpdate({ id: "old" }, 30, T0), false);
});

test("formatting helpers", () => {
  assert.equal(L.formatClock(min(35)), "35:00");
  assert.equal(L.formatClock(min(90) + 5000), "1:30:05");
  assert.equal(L.formatClock(-5), "00:00");
  assert.equal(L.formatSpokenDuration(min(1)), "1 minute");
  assert.equal(L.formatSpokenDuration(min(125)), "2 hours 5 minutes");
  assert.equal(L.formatMinutes(125), "2 hr 5 min");
  assert.equal(L.clampMinutes(0), 1);
  assert.equal(L.clampMinutes(99999), 720);
  assert.equal(L.clampMinutes("abc"), 1);
});