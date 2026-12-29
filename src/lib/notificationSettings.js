// Notification settings: quiet hours, one switch per reminder type, and whether a reminder repeats.
//
// Kept apart from sessionPrefs.js because these values are nested (a quiet-hours window and a switch
// per type), and because the quiet-hours logic is clock arithmetic that every reminder path needs to
// share. Everything that decides *when* a reminder may arrive lives here, so the in-app engine, the
// native planner and the settings screen can never disagree.
//
// The defaults are chosen so an app that has never opened this screen behaves exactly as it did
// before: quiet hours off, every type on, and a few gentle repeats.
import { useSyncExternalStore } from "react";

const KEY = "lf_notify_settings_v1";

// Every reminder type the app can send. `id` is what the planner and the engine check; the label and
// hint are the only wording the settings screen needs.
export const REMINDER_TYPES = [
  {
    id: "timer",
    label: "Washer and dryer timers",
    hint: "The heads-up before a cycle ends, and the reminder when it ends.",
  },
  {
    id: "idle",
    label: "Follow-ups after the timer",
    hint: "The escalating nudges at 10, 30 and 60 minutes while clothes are still waiting.",
  },
  {
    id: "airDry",
    label: "Air-dry check-ins",
    hint: "Check-ins that keep returning until you mark the clothes done.",
  },
  {
    id: "ironing",
    label: "Ironing reminders",
    hint: "How many items are waiting, and which ones.",
  },
  {
    id: "newIroningItem",
    label: "A new item for ironing",
    hint: "A quiet note when a garment joins the ironing queue.",
  },
  {
    id: "calendar",
    label: "Laundry day lead time",
    hint: "The reminder before a scheduled laundry day starts.",
  },
  {
    id: "pickup",
    label: "Laundry pickups",
    hint: "The heads-up the day before, and the reminder on the day.",
  },
];

export const TYPE_IDS = REMINDER_TYPES.map((t) => t.id);

// "once"      -> the timer ending is the only reminder; nothing follows it up.
// "few"       -> the default ladder (10, 30 and 60 minutes for the washer and dryer).
// "until_done"-> the ladder keeps going for hours, so a reminder is never a single one-shot flag.
export const REPEAT_OPTIONS = [
  { value: "once", label: "Once", hint: "One reminder when the timer ends, then nothing more." },
  {
    value: "few",
    label: "A few times (recommended)",
    hint: "Follow-ups at 10, 30 and 60 minutes, then it stops.",
  },
  {
    value: "until_done",
    label: "Until I handle it",
    hint: "Keeps coming back, more spaced out, until you confirm the step.",
  },
];

export const DEFAULT_NOTIFICATION_SETTINGS = {
  quietHours: { enabled: false, start: "22:00", end: "07:00" },
  types: Object.fromEntries(TYPE_IDS.map((id) => [id, true])),
  repeat: "few",
};

// ─── Clock helpers (pure) ─────────────────────────────────────────────────────

// "22:00" -> 1320 minutes past midnight. Anything unparseable returns null, so a corrupt value can
// never silently move the quiet window.
export function parseClock(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null;
  return h * 60 + m;
}

export function formatClock(minutes) {
  const total = Math.max(0, Math.round(minutes)) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function minutesOfDay(ms) {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
}

// Local midnight at the start of the day `ms` falls on.
function startOfLocalDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// The quiet window as minutes past midnight, or null when it is off or unusable. A window whose
// start equals its end is treated as off: it would otherwise silence the app for a whole day.
export function quietWindow(settings) {
  const q = settings && settings.quietHours;
  if (!q || q.enabled !== true) return null;
  const start = parseClock(q.start);
  const end = parseClock(q.end);
  if (start === null || end === null || start === end) return null;
  return { start, end };
}

// Is this moment inside quiet hours? Handles the ordinary overnight case (22:00 -> 07:00) as well as
// a same-day window (13:00 -> 14:00).
export function isQuiet(settings, nowMs) {
  const window = quietWindow(settings);
  if (!window) return false;
  const m = minutesOfDay(nowMs);
  return window.start < window.end
    ? m >= window.start && m < window.end
    : m >= window.start || m < window.end;
}

// When quiet hours end, at or after `ms`. Used both to describe the setting and to move a reminder.
export function quietHoursEndAfter(settings, ms) {
  const window = quietWindow(settings);
  if (!window) return ms;
  const dayStart = startOfLocalDay(ms);
  const endToday = dayStart + window.end * 60000;
  // A window that runs past midnight ends on the following day.
  return endToday > ms ? endToday : endToday + 24 * 60 * 60000;
}

// Move a reminder out of quiet hours instead of dropping it.
//
// Silence would be the literal meaning of quiet hours, but a washer that finished at 23:00 still has
// clothes in it, so the reminder is held and delivered when the window closes. Outside the window
// this returns the moment unchanged, which is why the default (quiet hours off) changes nothing.
export function deferPastQuietHours(settings, atMs) {
  if (!isQuiet(settings, atMs)) return atMs;
  return quietHoursEndAfter(settings, atMs);
}

// A plain sentence for the settings screen: "Nothing will arrive between 10:00 PM and 7:00 AM."
export function describeQuietHours(settings) {
  const window = quietWindow(settings);
  if (!window) return "Reminders can arrive at any time.";
  return `Nothing will arrive between ${formatClock(window.start)} and ${formatClock(window.end)}. Anything due then arrives when quiet hours end.`;
}

// ─── Type switches and repeats ────────────────────────────────────────────────

// An unknown or missing setting means "on": a reminder type is never silently lost because a stored
// value was written by an older version of the app.
export function isTypeOn(settings, type) {
  const types = settings && settings.types;
  if (!types || !(type in types)) return true;
  return types[type] !== false;
}

export function repeatMode(settings) {
  const mode = settings && settings.repeat;
  return mode === "once" || mode === "until_done" ? mode : "few";
}

// How many times a follow-up ladder may run. `once` means none, so the reminder really is a single
// one-shot flag — but only because the person asked for that.
export function repeatScale(settings) {
  const mode = repeatMode(settings);
  if (mode === "once") return 0;
  return mode === "until_done" ? 2 : 1;
}

// ─── Store ────────────────────────────────────────────────────────────────────

const listeners = new Set();
let cache = null;

function merge(base, patch) {
  const next = { ...base, ...patch };
  // The two nested groups are merged key by key so a single switch never wipes its neighbours.
  next.quietHours = { ...base.quietHours, ...(patch && patch.quietHours) };
  next.types = { ...base.types, ...(patch && patch.types) };
  return next;
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? merge(DEFAULT_NOTIFICATION_SETTINGS, JSON.parse(raw)) : { ...DEFAULT_NOTIFICATION_SETTINGS };
  } catch {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
}

export function getNotificationSettings() {
  if (!cache) cache = read();
  return cache;
}

export function setNotificationSettings(patch) {
  cache = merge(getNotificationSettings(), patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // storage unavailable (private mode): the change still applies for this visit
  }
  listeners.forEach((l) => l());
  return cache;
}

// Forget the settings with the rest of the device state (account deletion / sign-out).
export function clearNotificationSettings() {
  cache = { ...DEFAULT_NOTIFICATION_SETTINGS };
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing stored
  }
  listeners.forEach((l) => l());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useNotificationSettings() {
  return useSyncExternalStore(subscribe, getNotificationSettings, getNotificationSettings);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    cache = read();
    listeners.forEach((l) => l());
  });
}