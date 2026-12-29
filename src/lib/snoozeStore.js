// Snooze: hold every reminder of one kind (or every reminder at all) for a while.
//
// A snooze is a deadline, not a switch, so it always ends on its own — nothing can be left silenced
// by accident. Reminders are never lost while snoozed: the in-app engine and the native planner both
// keep their normal schedule and simply stop sending until the deadline passes.
//
// The store is a factory so the tests can run it against memory instead of localStorage.

const KEY = "lf_snooze_v1";

// Snoozing "all" covers every type at once (the Settings button). A type id snoozes just that one.
export const SNOOZE_ALL = "all";

export const SNOOZE_CHOICES = [
  { minutes: 15, label: "15 minutes" },
  { minutes: 30, label: "30 minutes" },
  { minutes: 60, label: "1 hour" },
  { minutes: 120, label: "2 hours" },
];

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function createSnoozeStore({ storage = defaultStorage() } = {}) {
  // Deadlines are pruned against the same clock the caller asks with, so a query about a given
  // moment never answers from a differently-pruned map. A stale entry is dropped, so one can never
  // silence a reminder forever if the clock was wrong when it was written.
  const read = (nowMs = Date.now()) => {
    try {
      const raw = storage && storage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return Object.fromEntries(Object.entries(parsed).filter(([, until]) => Number(until) > nowMs));
    } catch {
      return {};
    }
  };

  const write = (map) => {
    try {
      if (storage) storage.setItem(KEY, JSON.stringify(map));
    } catch {
      // storage unavailable: the snooze simply does not persist
    }
  };

  // Hold one scope (a type id, or SNOOZE_ALL) until `minutes` from `nowMs`.
  const snooze = (scope, minutes, nowMs = Date.now()) => {
    const span = Math.max(1, Math.round(Number(minutes) || 0));
    const map = read(nowMs);
    map[scope] = nowMs + span * 60000;
    write(map);
    return map[scope];
  };

  // The deadline for one scope, or null. Does not consider SNOOZE_ALL — see isSnoozed for that.
  const until = (scope, nowMs = Date.now()) => {
    const map = read(nowMs);
    const at = Number(map[scope]);
    return Number.isFinite(at) && at > nowMs ? at : null;
  };

  return {
    snooze,
    // Hold everything at once.
    snoozeAll: (minutes, nowMs = Date.now()) => snooze(SNOOZE_ALL, minutes, nowMs),
    until,

    clear(scope, nowMs = Date.now()) {
      const map = read(nowMs);
      delete map[scope];
      write(map);
    },

    clearAll() {
      write({});
    },

    // True when this scope, or everything, is currently held.
    isSnoozed(scope, nowMs = Date.now()) {
      if (scope && scope !== SNOOZE_ALL && until(scope, nowMs)) return true;
      return !!until(SNOOZE_ALL, nowMs);
    },

    // The moment the hold ends for a scope, taking SNOOZE_ALL into account.
    resumeAt(scope, nowMs = Date.now()) {
      const own = scope && scope !== SNOOZE_ALL ? until(scope, nowMs) : null;
      const all = until(SNOOZE_ALL, nowMs);
      if (own && all) return Math.max(own, all);
      return own || all || null;
    },

    // Every active hold, for the settings screen.
    active(nowMs = Date.now()) {
      const map = read(nowMs);
      return Object.entries(map)
        .map(([scope, untilMs]) => ({ scope, until: Number(untilMs) }))
        .filter((s) => s.until > nowMs)
        .sort((a, b) => a.until - b.until);
    },
  };
}

export const snoozeStore = createSnoozeStore();

// A short, calm sentence for a button or a status line: "Snoozed for another 12 minutes."
export function describeSnooze(untilMs, nowMs = Date.now()) {
  const left = Math.max(0, untilMs - nowMs);
  const mins = Math.ceil(left / 60000);
  if (mins <= 1) return "Reminders start again in less than a minute.";
  if (mins < 60) return `Reminders start again in ${mins} minutes.`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `Reminders start again in ${h} hour${h === 1 ? "" : "s"}${m ? ` ${m} min` : ""}.`;
}