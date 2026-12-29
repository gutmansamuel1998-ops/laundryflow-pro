// Pure, dependency-free logic for the LaundryFlow Pro V1 laundry session.
// No React, no network, no clock access: every function takes `now` (ms) as an argument,
// which keeps the whole workflow deterministic and unit-testable.
//
// A "session" is one existing `Load` record. Its `current_state` is the persisted step:
//   load_created / abandoned -> READY        (nothing running yet)
//   washing                  -> wash timer   (timer running OR elapsed-but-unconfirmed)
//   wash_finished            -> dryer setup  (user confirmed clothes were moved)
//   drying                   -> dry timer    (timer running OR elapsed-but-unconfirmed)
//   dry_finished             -> put away     (dryer done, clothes not yet put away)
//   completed                -> done
//
// SAFETY RULE: a timer expiring NEVER changes `current_state`. Only an explicit user
// confirmation (the *Update builders below, called from a button) moves a session forward.

import { planFields } from "./loadPlan.js";

export const MINUTE = 60 * 1000;

export const DEFAULTS = {
  washMinutes: 35,
  dryMinutes: 45,
  airDryMinutes: 120,
  extensionMinutes: 5,
};

export const LIMITS = { min: 1, max: 720 };

export const REMINDER_LEVELS = ["off", "minimal", "standard", "persistent"];

// ─── Follow-up ladders ────────────────────────────────────────────────────────
//
// How long after a timer ends each follow-up arrives, in minutes. The nudge is never evenly spaced:
// the first comes quickly (the clothes are definitely still sitting there), then the gaps widen, so
// the reminder stays present without becoming noise.
//
// `repeat` comes from the notification settings:
//   "once"       -> no follow-ups at all; the timer ending is the only reminder.
//   "few"        -> the ordinary ladder.
//   "until_done" -> the long ladder, so a reminder is never a single one-shot flag.
//
// Standard was previously an evenly spaced ladder that stopped at 30 minutes; the requested shape is
// an escalating one at 10, 30 and 60 minutes, which is what the ordinary ladder now is.
export const IDLE_LADDER = {
  standard: [10, 30, 60],
  persistent: [3, 6, 10, 15, 20, 30, 45, 60],
};

export const IDLE_LADDER_LONG = {
  standard: [10, 30, 60, 120, 180, 240, 360, 480],
  persistent: [3, 6, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480],
};

// Air-dry check-ins are estimates of fabric, not machine cycles, so they are spaced in longer steps
// and keep returning until the person marks the clothes done.
export const AIR_DRY_LADDER = {
  standard: [30, 60, 90, 120],
  persistent: [15, 30, 45, 60, 90, 120],
};

export const AIR_DRY_LADDER_LONG = {
  standard: [30, 60, 90, 120, 180, 240, 300, 360],
  persistent: [15, 30, 45, 60, 90, 120, 180, 240, 300, 360],
};

export function idleLadder(level, repeat = "few") {
  if (repeat === "once") return [];
  const table = repeat === "until_done" ? IDLE_LADDER_LONG : IDLE_LADDER;
  return table[level] || [];
}

export function airDryLadder(level, repeat = "few") {
  if (repeat === "once") return [];
  const table = repeat === "until_done" ? AIR_DRY_LADDER_LONG : AIR_DRY_LADDER;
  return table[level] || [];
}

// How many follow-ups of a ladder are due for a timer that ended `overdueMs` ago.
export function nudgesDue(ladder, overdueMs) {
  if (!Array.isArray(ladder) || !(overdueMs > 0)) return 0;
  let k = 0;
  while (k < ladder.length && ladder[k] * MINUTE <= overdueMs) k += 1;
  return k;
}

// ─── A washer that left the clothes soaking wet ───────────────────────────────
//
// Nothing can detect wetness, so the app never claims to. The person tells it, from the step where
// they have just opened the washer. A re-rinse runs the shortest useful cycle and puts the session
// back into the wash step, so the ordinary timer and reminders pick it up again with no special case.
export const RERINSE_MINUTES = 15;

export const STILL_WET_WARNING = {
  title: "Still wet?",
  detail:
    "If the clothes came out soaking rather than damp, a rinse and spin usually fixes it. You can also carry on and let the dryer handle it.",
  action: `Re-rinse for ${RERINSE_MINUTES} minutes`,
};

export function clampMinutes(value, min = LIMITS.min, max = LIMITS.max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

// ─── Phases ────────────────────────────────────────────────────────────────

export const STEPS = [
  { id: "start", label: "Start" },
  { id: "wash", label: "Wash" },
  { id: "move", label: "Move" },
  { id: "dry", label: "Dry" },
  { id: "put_away", label: "Put away" },
];

// `step` is the 0-based index of the current step in STEPS; 5 means every step is complete.
export const PHASE_INFO = {
  none: { step: 0, title: "Start your laundry" },
  ready: { step: 0, title: "Start your laundry" },
  wash_running: { step: 1, title: "Washing" },
  wash_elapsed: { step: 2, title: "Time to move your clothes" },
  dryer_setup: { step: 2, title: "Start the dryer" },
  dry_running: { step: 3, title: "Drying" },
  dry_elapsed: { step: 4, title: "Time to put your clothes away" },
  put_away: { step: 4, title: "Put your clothes away" },
  done: { step: 5, title: "Laundry complete" },
};

export const NEXT_ACTION = {
  none: "Set your wash time and start the washer.",
  ready: "Set your wash time and start the washer.",
  wash_running: "Wait for your washer to finish, then move your clothes to the dryer.",
  wash_elapsed: "Check your washer, then move your clothes to the dryer.",
  dryer_setup: "Start your dryer, then start its timer here.",
  dry_running: "Wait for your dryer to finish, then put your clothes away.",
  dry_elapsed: "Check your dryer, take your clothes out, and put them away.",
  put_away: "Take your clothes out and put them away.",
  done: "All done. Nothing left to do.",
};

// Wording for the drying steps depends on HOW the clothes are drying. `NEXT_ACTION` and
// `PHASE_INFO` keep the machine-dryer wording for every caller that passes no flag.
const AIR_DRY_NEXT_ACTION = {
  dryer_setup: "Hang or lay your clothes flat, then start the check-in timer.",
  dry_running: "Let your clothes air-dry until the next check-in.",
  dry_elapsed: "Check whether your clothes are dry. If they are, put them away. If not, add more time.",
};

const AIR_DRY_PHASE_INFO = {
  dryer_setup: { step: 2, title: "Start air-drying" },
  dry_running: { step: 3, title: "Air-drying" },
  dry_elapsed: { step: 4, title: "Time to check your clothes" },
};

export function nextAction(phase, { airDry = false } = {}) {
  return (airDry && AIR_DRY_NEXT_ACTION[phase]) || NEXT_ACTION[phase] || NEXT_ACTION.ready;
}

export function phaseInfo(phase, { airDry = false } = {}) {
  const base = PHASE_INFO[phase] || PHASE_INFO.none;
  return (airDry && AIR_DRY_PHASE_INFO[phase]) || base;
}

export function getTimer(load, now) {
  if (!load || !load.stage_start_time) return null;
  let minutes;
  if (load.current_state === "washing") minutes = load.wash_timer_minutes ?? DEFAULTS.washMinutes;
  else if (load.current_state === "drying") minutes = load.dry_timer_minutes ?? DEFAULTS.dryMinutes;
  else return null;
  const startMs = Date.parse(load.stage_start_time);
  if (!Number.isFinite(startMs) || !(minutes > 0)) return null;
  const durationMs = minutes * MINUTE;
  const endMs = startMs + durationMs;
  return {
    startMs,
    endMs,
    durationMs,
    remainingMs: Math.max(0, endMs - now),
    overdueMs: Math.max(0, now - endMs),
    elapsed: now >= endMs,
    progress: Math.min(1, Math.max(0, (now - startMs) / durationMs)),
  };
}

export function getPhase(load, now) {
  if (!load) return "none";
  switch (load.current_state) {
    case "washing": {
      const t = getTimer(load, now);
      // No usable timer: ask the user instead of guessing.
      return t && !t.elapsed ? "wash_running" : "wash_elapsed";
    }
    case "wash_finished":
      return "dryer_setup";
    case "drying": {
      const t = getTimer(load, now);
      return t && !t.elapsed ? "dry_running" : "dry_elapsed";
    }
    case "dry_finished":
      return "put_away";
    case "completed":
      return "done";
    default:
      return "ready";
  }
}

export function isTimedPhase(phase) {
  return phase === "wash_running" || phase === "dry_running";
}

// An air-drying load is the ordinary `drying` state with "hang_dry" guidance: there is no separate
// record, timer or workflow. This is the single definition used by reminders, Home and the session
// screen, so every surface agrees on what "air-drying" means.
export function isAirDry(load) {
  return !!load && load.current_state === "drying" && load.dry_guidance === "hang_dry";
}

// True for any load that was air-dried, including after the clothes come off the rack: the guidance
// is kept on the record, so later steps can avoid machine-dryer wording.
export function wasAirDried(load) {
  return !!load && load.dry_guidance === "hang_dry";
}

export function pickCurrentLoad(loads) {
  if (!Array.isArray(loads)) return null;
  return loads.find((l) => l && l.status === "active") || null;
}

// ─── Bubbles (deterministic, rule-based: no AI) ──────────────────────────────

const NUDGES = {
  wash: [
    "Your clothes are ready for the dryer whenever you are.",
    "Gentle nudge: your washer has finished and your clothes are waiting.",
    "No rush. When you're ready, let's move them to the dryer.",
  ],
  dry: [
    "Your clothes are ready to put away whenever you are.",
    "Gentle nudge: your dryer has finished and your clothes are waiting.",
    "No rush. When you're ready, let's put them away together.",
  ],
};

// Follow-ups while air-drying. They never say the clothes are dry or ready, because a check-in time
// passing proves nothing about the fabric.
const AIR_DRY_NUDGES = [
  "Still air-drying? Check your clothes whenever you're ready.",
  "Gentle reminder: your clothes may still need more time. Check them when you can.",
  "No rush. Check your clothes when you're ready, and add time if they're damp.",
];

export function nudgeLine(stage, k, { airDry = false } = {}) {
  const list = airDry ? AIR_DRY_NUDGES : NUDGES[stage] || NUDGES.wash;
  return list[(Math.max(1, k) - 1) % list.length];
}

// What Bubbles says right now, derived purely from the phase and timer.
// `airDry` changes wording only: the same phases, the same timer, the same triggers. An air-dry
// check-in time is an estimate, so while air-drying Bubbles never counts down, never says clothes are
// almost ready, and never claims dryness. Machine drying keeps its lines exactly as they were.
export function bubblesLine(phase, timer, { airDry = false } = {}) {
  const left = timer ? timer.remainingMs : Infinity;
  switch (phase) {
    case "wash_running": {
      if (left <= MINUTE) {
        return { headline: "Let's finish this round!", detail: "Almost there. Get ready to move your clothes." };
      }
      if (left <= 5 * MINUTE) {
        return { headline: "Your laundry is almost ready!", detail: "About five minutes left. A good moment to head over and move your clothes." };
      }
      return { headline: "Your wash is running.", detail: "Take a break, or play a game if you like. Playing is totally optional." };
    }
    case "dry_running": {
      if (airDry) {
        // No countdown: elapsed time says nothing about the fabric. The one time-based line only says
        // the check-in is near, and it always asks the person to look rather than assuming.
        if (left <= 5 * MINUTE) {
          return { headline: "Your clothes are air-drying.", detail: "Your air-dry check-in is coming up. No rush — check them when you're ready." };
        }
        return { headline: "Your clothes are air-drying.", detail: "You can check them when you're ready. Playing a game is totally optional." };
      }
      if (left <= MINUTE) {
        return { headline: "Let's finish this round!", detail: "Almost there. Get ready to put your clothes away." };
      }
      if (left <= 5 * MINUTE) {
        return { headline: "Your laundry is almost ready!", detail: "About five minutes left. A good moment to head over and put your clothes away." };
      }
      return { headline: "Your clothes are drying.", detail: "Take a break, or play a game if you like. Playing is totally optional." };
    }
    case "wash_elapsed":
      return {
        headline: "Time to move your clothes!",
        detail: "Your timer is up. Check that the washer has stopped, move your clothes to the dryer, then tap the button below.",
      };
    case "dryer_setup":
      if (airDry) {
        return { headline: "Nice work! Let's get them drying.", detail: "Hang or lay out your clothes to air-dry, then start the check-in timer here." };
      }
      return { headline: "Nice work! Let's start drying.", detail: "Set the dryer, start it, then start the timer here." };
    case "dry_elapsed":
    case "put_away": {
      if (airDry) {
        // dry_elapsed: the check-in time arrived, nothing more. put_away: the person said it's dry.
        return phase === "dry_elapsed"
          ? { headline: "Time to check your clothes!", detail: "Still damp? Give them more time. The check-in time is only an estimate." }
          : { headline: "Great! You're ready for the put-away step.", detail: "Put your clothes away whenever you're ready. Nicely done." };
      }
      return {
        headline: "Time to put your clothes away!",
        detail: "Check the dryer, take your clothes out, and put them away. One small step at a time.",
      };
    }
    case "done":
      return { headline: "You did it! Laundry complete!", detail: "Every step counted. Nicely done." };
    default:
      return { headline: "Hi, I'm Bubbles! Let's get this laundry done.", detail: "Set a timer, start your washer, and I'll keep you company." };
  }
}

// ─── Reminder events (for browser notifications) ───────────────────────────────

export function firedKey(load) {
  return `${load.id}|${load.current_state}|${load.stage_start_time}`;
}

function eventCopy(id, load) {
  const stage = load.current_state === "drying" ? "dry" : "wash";
  // Air-drying: the timer ending is a check-in, not a machine finishing and not proof of dryness.
  if (isAirDry(load)) {
    if (id === "done") {
      return {
        title: "Air-dry check-in",
        body: "Check your clothes. If they're still damp, give them more time.",
      };
    }
    const airK = Number(String(id).replace("nudge_", "")) || 1;
    return { title: "Gentle reminder", body: nudgeLine(stage, airK, { airDry: true }) };
  }
  if (id === "five_min") return { title: "Almost ready", body: "Your laundry is almost ready!" };
  if (id === "one_min") return { title: "One minute left", body: "Let's finish this round!" };
  if (id === "done") {
    return stage === "wash"
      ? { title: "Timer finished (estimate)", body: "Time to move your clothes!" }
      : { title: "Timer finished (estimate)", body: "Time to put your clothes away!" };
  }
  const k = Number(String(id).replace("nudge_", "")) || 1;
  return { title: "Gentle reminder", body: nudgeLine(stage, k) };
}

// Decide which reminder (if any) is due. `fired` is the list of event ids already handled for
// this stage. Catch-up rule: if several are due at once (e.g. the user returns after a long
// absence), all are marked fired but only the most recent one is shown, so users are never spammed.
// `repeat` comes from the notification settings and only changes how long the follow-ups keep coming.
export function getDueEvents({ load, now, level, fired = [], repeat = "few" }) {
  const result = { notify: null, markFired: [] };
  if (!load || !level || level === "off") return result;
  const timer = getTimer(load, now);
  if (!timer) return result;

  const handled = new Set(fired);
  const airDry = isAirDry(load);
  // Air-dry check-ins are long, so a countdown makes no sense: they get the check-in and follow-ups
  // only. This matches the native planner exactly (see notificationPlan.js).
  const warnings = (level === "standard" || level === "persistent") && !airDry;

  const early = [];
  if (warnings && timer.durationMs > 5 * MINUTE && timer.remainingMs <= 5 * MINUTE) early.push("five_min");
  if (warnings && timer.durationMs > MINUTE && timer.remainingMs <= MINUTE) early.push("one_min");

  const late = [];
  if (timer.elapsed) {
    late.push("done");
    const ladder = airDry ? airDryLadder(level, repeat) : idleLadder(level, repeat);
    const k = nudgesDue(ladder, timer.overdueMs);
    for (let i = 1; i <= k; i += 1) late.push(`nudge_${i}`);
  }

  // Once the timer is up, early warnings are stale: mark them handled without showing them.
  const candidates = timer.elapsed ? late : early;
  const silent = timer.elapsed ? early : [];

  const fresh = candidates.filter((id) => !handled.has(id));
  result.markFired = [...fresh, ...silent.filter((id) => !handled.has(id))];
  if (fresh.length) {
    const last = fresh[fresh.length - 1];
    result.notify = { id: last, ...eventCopy(last, load) };
  }
  return result;
}

// After the timer is extended, re-arm the events that should fire again.
export function rearmFired(fired, newRemainingMs) {
  return fired.filter((id) => {
    if (id === "done" || id === "one_min" || id.startsWith("nudge_")) return false;
    if (id === "five_min" && newRemainingMs > 5 * MINUTE) return false;
    return true;
  });
}

// ─── Transitions: each returns the fields to save. Called only from explicit user actions ─────

function isoAt(nowMs) {
  return new Date(nowMs).toISOString();
}

function withHistory(load, state, iso) {
  return [...(load?.state_history || []), { state, entered_at: iso }];
}

// `plan` is optional and usually absent: { planned_loads, load_index }. When the person has said how
// many loads they plan, those two fields are written; when they have not, the record is exactly what
// it would have been before the question existed (see src/lib/loadPlan.js).
//
// `label` ("A", "B"…) is written only when a second load is started while another one is still
// running, so the two can be told apart (see src/lib/concurrentLoads.js). A single load is never
// given a letter, so nothing about the ordinary session changes.
export function newLoadPayload(washMinutes, nowMs, plan, label) {
  const iso = isoAt(nowMs);
  return {
    ...planFields(plan),
    ...(label ? { load_label: label } : {}),
    load_type: "mixed",
    current_state: "washing",
    status: "active",
    stage_start_time: iso,
    wash_timer_minutes: clampMinutes(washMinutes),
    wash_complete_notified: false,
    dry_complete_notified: false,
    idle_notified: false,
    still_wet: false,
    state_history: [{ state: "washing", entered_at: iso }],
  };
}

// For an existing load that was created but never started (legacy `load_created`).
export function startWashUpdate(load, washMinutes, nowMs, plan) {
  const iso = isoAt(nowMs);
  return {
    ...planFields(plan),
    current_state: "washing",
    status: "active",
    stage_start_time: iso,
    wash_timer_minutes: clampMinutes(washMinutes),
    wash_complete_notified: false,
    idle_notified: false,
    still_wet: false,
    state_history: withHistory(load, "washing", iso),
  };
}

// User confirms they moved the clothes out of the washer.
export function confirmTransferUpdate(load, nowMs) {
  const iso = isoAt(nowMs);
  return {
    current_state: "wash_finished",
    stage_start_time: iso,
    idle_notified: false,
    // The washer step is over, so any "still wet" report has been dealt with.
    still_wet: false,
    state_history: withHistory(load, "wash_finished", iso),
  };
}

// The clothes came out of the washer soaking wet: run a short rinse and spin and go back to the wash
// step, so the ordinary timer, reminders and follow-ups all apply again with no special case.
export function rerinseUpdate(load, minutes = RERINSE_MINUTES, nowMs = Date.now()) {
  const iso = isoAt(nowMs);
  return {
    current_state: "washing",
    status: "active",
    stage_start_time: iso,
    wash_timer_minutes: clampMinutes(minutes),
    wash_complete_notified: false,
    idle_notified: false,
    still_wet: true,
    rerinse_count: (Number(load?.rerinse_count) || 0) + 1,
    state_history: withHistory(load, "washing", iso),
  };
}

// Whether the session should offer a re-rinse right now: the washer step has just ended and the
// person has not already told us the clothes are wet.
export function shouldOfferRerinse(load, phase) {
  return !!load && phase === "wash_elapsed" && load.still_wet !== true;
}

// A short, non-alarming line for the session screen while a re-rinse is running.
export function rerinseLine(load) {
  if (!load || load.still_wet !== true) return null;
  const count = Number(load.rerinse_count) || 1;
  return count > 1
    ? `Re-rinsing again (${count} times so far). If it is still soaking, the machine may need a service.`
    : "Re-rinsing. This is a short cycle — the usual timer and reminders apply.";
}

// User starts the dryer timer, or an air-dry check-in timer.
//
// `fabric` is only meaningful when air-drying: it is saved on the record so the check-in length, the
// reminder wording and the morning "still drying" line all agree, on any device. A machine dry
// clears it, because it no longer describes anything.
export function startDryUpdate(load, dryMinutes, airDry, nowMs, { fabric } = {}) {
  const iso = isoAt(nowMs);
  const keep = load?.dry_guidance && load.dry_guidance !== "hang_dry" ? load.dry_guidance : "tumble_medium";
  return {
    current_state: "drying",
    stage_start_time: iso,
    dry_timer_minutes: clampMinutes(dryMinutes),
    dry_guidance: airDry ? "hang_dry" : keep,
    dry_fabric: airDry ? fabric || load?.dry_fabric || "mixed" : null,
    dry_complete_notified: false,
    idle_notified: false,
    still_wet: false,
    state_history: withHistory(load, "drying", iso),
  };
}

// User says the dryer is done (possibly before the estimate): next they put clothes away.
export function confirmDryDoneUpdate(load, nowMs) {
  const iso = isoAt(nowMs);
  return {
    current_state: "dry_finished",
    stage_start_time: iso,
    idle_notified: false,
    state_history: withHistory(load, "dry_finished", iso),
  };
}

// User confirms clothes are put away.
export function completeUpdate(load, nowMs) {
  const iso = isoAt(nowMs);
  return {
    current_state: "completed",
    status: "completed",
    stage_start_time: iso,
    completed_at: iso,
    state_history: withHistory(load, "completed", iso),
  };
}

// Cancel without deleting anything: the record is kept as abandoned.
export function cancelUpdate(load, nowMs) {
  const iso = isoAt(nowMs);
  return {
    current_state: "abandoned",
    status: "abandoned",
    stage_start_time: iso,
    state_history: withHistory(load, "abandoned", iso),
  };
}

// Add time to the running stage. If the estimate has already passed, the extra time counts
// from NOW, not from the original end, so "+5 min" always means five minutes from the tap.
export function extendUpdate(load, extraMinutes, nowMs) {
  const extra = Math.max(1, Math.round(extraMinutes));
  const drying = load.current_state === "drying";
  const field = drying ? "dry_timer_minutes" : "wash_timer_minutes";
  const fallback = drying ? DEFAULTS.dryMinutes : DEFAULTS.washMinutes;
  const timer = getTimer(load, nowMs);
  const current = load[field] ?? fallback;
  const next = timer && timer.elapsed ? (nowMs - timer.startMs) / MINUTE + extra : current + extra;
  return {
    [field]: Math.ceil(next * 100) / 100,
    [drying ? "dry_complete_notified" : "wash_complete_notified"]: false,
  };
}

// ─── Formatting ────────────────────────────────────────────────────────────────

export function formatClock(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatSpokenDuration(ms) {
  const mins = Math.ceil(Math.max(0, ms) / MINUTE);
  if (mins <= 0) return "less than a minute";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"}`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h} hour${h === 1 ? "" : "s"}${m ? ` ${m} minute${m === 1 ? "" : "s"}` : ""}`;
}

export function formatMinutes(min) {
  const n = Math.round(min);
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}