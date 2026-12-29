// "How many loads do you plan?" is optional everywhere in LaundryFlow Pro.
//
// Two separate places can carry an answer, and neither one requires the other:
//   • a laundry day on the calendar (`load_count` on LaundrySchedule), for planning ahead
//   • a laundry session in progress (`planned_loads` + `load_index` on Load), for today
//
// So somebody can plan "3 loads" a week in advance, or simply start the washer and say "2 loads"
// without ever opening the calendar. A blank answer is a complete answer: it never reads as zero,
// and nothing in the app refuses to work without it.
//
// Pure: no React, no network, no clock. Both the calendar and the session read these helpers, so
// "2 loads" means the same thing in both places.

export const MAX_PLANNED_LOADS = 20;

// Anything that is not a real count (blank, "", null, "0", "abc") means "not set" rather than zero:
// an unanswered question must never read as "no loads".
export function parseLoadCount(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(MAX_PLANNED_LOADS, n);
}

// A plan only needs a counter when it holds more than one load. One load — and no answer at all —
// both stay silent, so nobody is shown "Load 1 of 1".
export function isMultiLoadPlan(value) {
  const n = parseLoadCount(value);
  return n !== null && n > 1;
}

// Which load of the plan a record is. Records saved before plans existed are the first load.
export function loadIndexOf(load) {
  const n = Math.round(Number(load && load.load_index));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

// "1 load" / "3 loads" — used in the calendar summary and on the day itself.
export function countLabel(value) {
  const count = parseLoadCount(value);
  if (count === null) return "";
  return `${count} ${count === 1 ? "load" : "loads"}`;
}

// "Load 2 of 3" while a plan has more than one load; empty for a single load or no plan at all.
export function describeLoadPlan(load) {
  const planned = parseLoadCount(load && load.planned_loads);
  if (!isMultiLoadPlan(planned)) return "";
  return `Load ${loadIndexOf(load)} of ${planned}`;
}

// What the next load in the same plan inherits. A one-load plan and an unset plan carry nothing, so
// the next load starts with a clean, optional answer instead of an invented one. Returns null when
// there is nothing left to start, so callers can simply ask "is there another load?".
export function nextLoadPlan(load) {
  const planned = parseLoadCount(load && load.planned_loads);
  if (!isMultiLoadPlan(planned)) return null;
  const next = loadIndexOf(load) + 1;
  if (next > planned) return null;
  return { planned_loads: planned, load_index: next };
}

// The plan fields to save on a new load. Only fields that have an answer are written, so an
// unanswered "how many?" leaves the record exactly as it would have been before plans existed.
export function planFields(plan) {
  const fields = {};
  const planned = parseLoadCount(plan && plan.planned_loads);
  if (planned !== null) fields.planned_loads = planned;
  const index = Math.round(Number(plan && plan.load_index));
  if (Number.isFinite(index) && index >= 1) fields.load_index = Math.min(MAX_PLANNED_LOADS, index);
  return fields;
}