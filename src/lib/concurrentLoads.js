// Pure logic for TWO laundry loads running at the same time — one in the washer, one in the dryer.
//
// Why this module exists: a load is one `Load` record, and more than one can be active at once. The
// single-load screens still work exactly as before; this module is the one place that decides which
// machine a load is occupying, what to call it ("Load A", "Load B"), and what the person can see and
// start. No React, no network, no clock: every function takes `now` (ms) where it needs the time.
//
// The rules it keeps:
// - A machine can only hold one load. The washer is busy while a load is `washing`; the dryer while a
//   load is `drying` in a machine. Air-drying holds no machine at all (it is a rack, not an appliance).
// - A label belongs to one load for its whole life, so "Load A" never silently becomes other laundry.
// - A timer ending never changes a stage here either: it only decides what the person is shown.

import { formatSpokenDuration, getPhase, getTimer, isAirDry } from "./laundrySession.js";

export const MACHINES = ["washer", "dryer"];

export const MACHINE_LABEL = { washer: "Washer", dryer: "Dryer", air: "Air-drying" };

// The letters are only ever used while a load is active, so they stay short and readable.
const LETTERS = "ABCDEFGHIJ".split("");

// Every active load, oldest first: "Load A" is the one that started first, which is the one a person
// thinks of as their first load. Sorting is by created time, then id so it is stable.
export function activeLoads(loads) {
  if (!Array.isArray(loads)) return [];
  return loads
    .filter((l) => l && l.status === "active")
    .slice()
    .sort((a, b) => {
      const at = Date.parse(a.created_date || "") || 0;
      const bt = Date.parse(b.created_date || "") || 0;
      if (at !== bt) return at - bt;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
}

// Which appliance this load is holding right now, or null when it holds none.
export function machineOf(load) {
  if (!load || load.status !== "active") return null;
  if (load.current_state === "washing") return "washer";
  if (load.current_state === "drying") return isAirDry(load) ? "air" : "dryer";
  return null;
}

// The load currently using a machine, or null when it is free.
export function machineBusy(loads, machine) {
  return activeLoads(loads).find((l) => machineOf(l) === machine) || null;
}

// Whether another load can be started in a machine right now. `ok: false` always comes with a reason
// written for the person, never a code.
export function canStartIn(loads, machine) {
  const holder = machineBusy(loads, machine);
  if (!holder) return { ok: true, reason: "" };
  const name = MACHINE_LABEL[machine];
  return { ok: false, reason: `${name} is already running ${loadLabel(activeLoads(loads), holder)}.` };
}

// The letter saved on the record, or its position among the active loads for older records that
// were created before labels existed. Never renumbers a load that already has one.
export function loadLabel(loads, load) {
  if (!load) return "";
  // `load_label` holds the bare letter ("A"); the screens always show it as "Load A".
  if (load.load_label && String(load.load_label).trim()) return `Load ${String(load.load_label).trim().toUpperCase()}`;
  const list = activeLoads(loads);
  const index = list.findIndex((l) => l.id === load.id);
  return `Load ${LETTERS[Math.max(0, index)] || LETTERS[LETTERS.length - 1]}`;
}

// The next free letter, so a new load never takes a name another active load is using.
export function nextLoadLabel(loads) {
  // The letter each active load is shown with, saved or not, so two loads never share a name.
  const used = new Set(activeLoads(loads).map((l) => loadLabel(loads, l).slice("Load ".length)));
  const free = LETTERS.find((letter) => !used.has(letter));
  return free || "";
}

// What a load is doing, in one stable kind the screens can switch on.
export function statusKind(load, now) {
  if (!load) return "none";
  const timer = getTimer(load, now);
  switch (load.current_state) {
    case "washing":
    case "drying":
      if (isAirDry(load)) return timer && !timer.elapsed ? "air_drying" : "check_in";
      return timer && !timer.elapsed ? "running" : "elapsed";
    case "wash_finished":
      return "ready_for_dryer";
    case "dry_finished":
      return "ready_to_put_away";
    case "completed":
      return "done";
    case "abandoned":
      return "cancelled";
    default:
      return "not_started";
  }
}

// True when the person has something to do about this load right now.
export function needsAttention(load, now) {
  return ["elapsed", "check_in", "ready_for_dryer", "ready_to_put_away"].includes(statusKind(load, now));
}

// One row per active load, for the "both loads" panel. Rows keep the A, B order so a row never moves
// on its own; only its text changes as the timers run.
export function loadRows(loads, now) {
  return activeLoads(loads).map((load) => {
    const timer = getTimer(load, now);
    const place = machineOf(load);
    return {
      id: load.id,
      load,
      label: loadLabel(loads, load),
      place,
      placeLabel: place ? MACHINE_LABEL[place] : "",
      phase: getPhase(load, now),
      timer,
      remainingMs: timer ? timer.remainingMs : null,
      elapsed: !!(timer && timer.elapsed),
      kind: statusKind(load, now),
      needsAttention: needsAttention(load, now),
      airDry: isAirDry(load),
    };
  });
}

// Only the loads that actually have a countdown or a check-in time.
export function timedRows(loads, now) {
  return loadRows(loads, now).filter((row) => row.timer);
}

// Is more than one load running? The panel and the Home line appear only then.
export function severalRunning(loads, now) {
  return timedRows(loads, now).length > 1;
}

// Which load the session screen works on: the one the person picked, as long as it is still active;
// otherwise the oldest active load. It never changes on its own, so the screen cannot jump while
// someone is reading it.
export function focusedLoad(loads, selectedId) {
  const list = activeLoads(loads);
  if (!list.length) return null;
  return list.find((l) => l.id === selectedId) || list[0];
}

// The load most worth mentioning first on Home: one that is waiting for the person, then one that is
// running, then anything else. Ties go to whichever timer ended (or ends) soonest.
export function mostUrgentLoad(loads, now) {
  const list = activeLoads(loads);
  if (!list.length) return null;
  const rank = (load) => {
    const kind = statusKind(load, now);
    if (["elapsed", "check_in", "ready_for_dryer", "ready_to_put_away"].includes(kind)) return 0;
    if (kind === "running" || kind === "air_drying") return 1;
    return 2;
  };
  return list
    .slice()
    .sort((a, b) => {
      const r = rank(a) - rank(b);
      if (r !== 0) return r;
      const at = getTimer(a, now);
      const bt = getTimer(b, now);
      if (at && bt) return at.endMs - bt.endMs;
      if (at) return -1;
      if (bt) return 1;
      return 0;
    })[0];
}

// A short countdown for a row: "12:30" while running, "Time's up" when the estimate has passed.
export function rowTimeText(row) {
  if (!row || !row.timer) return "";
  if (row.elapsed) return row.airDry ? "Check-in time" : "Time's up";
  const ms = row.remainingMs;
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// What a row says under its label, written for a person rather than a log.
export function rowDetailText(row) {
  if (!row) return "";
  switch (row.kind) {
    case "running":
      return row.place === "dryer" ? "In the dryer" : "In the washer";
    case "air_drying":
      return "Air-drying";
    case "elapsed":
      return row.place === "dryer" ? "Dryer time is up" : "Washer time is up";
    case "check_in":
      return "Air-dry check-in";
    case "ready_for_dryer":
      return "Ready for the dryer";
    case "ready_to_put_away":
      return "Ready to put away";
    case "not_started":
      return "Not started yet";
    default:
      return "";
  }
}

// One sentence naming both loads, for screen readers and for Home. Deliberately says "estimated":
// a timer is never proof that a machine has stopped.
export function bothLoadsSentence(rows) {
  const timed = (rows || []).filter((row) => row.timer);
  if (timed.length < 2) return "";
  return timed
    .map((row) => {
      const place = row.airDry ? "air-drying" : row.place === "dryer" ? "in the dryer" : "in the washer";
      const left = row.elapsed
        ? row.airDry
          ? "with its check-in time reached"
          : "with its estimated time up"
        : `with about ${formatSpokenDuration(row.remainingMs)} left`;
      return `${row.label} is ${place} ${left}`;
    })
    .join(". ") + ".";
}

// The gentle line under the panel when the load the person is looking at is held up by another load.
// Only ever says what is true right now; it never tells anyone to hurry.
export function waitNote(loads, focused, now) {
  if (!focused) return "";
  const kind = statusKind(focused, now);
  if (kind !== "ready_for_dryer") return "";
  const dryer = machineBusy(loads, "dryer");
  if (!dryer || dryer.id === focused.id) return "";
  const timer = getTimer(dryer, now);
  const left = timer && !timer.elapsed ? ` About ${formatSpokenDuration(timer.remainingMs)} left.` : "";
  return `${loadLabel(loads, dryer)} is still in the dryer.${left} You can move this load when the dryer is free.`;
}