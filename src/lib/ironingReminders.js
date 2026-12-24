// Ironing reminders: the digest of what is waiting, the item list that goes into the reminder itself,
// and the detection of a garment that has just joined the queue.
//
// The queue rule itself lives in ironingQueue.js. This module only turns the queue into words, so the
// Home card, the digest and the notification can never disagree about the count.
import { queueItems } from "./ironingQueue.js";

const SEEN_KEY = "lf_ironing_seen_v1";

// How many names a reminder spells out before summarising the rest. A notification body has to stay
// readable on a lock screen.
const NAMES_IN_REMINDER = 3;
const NAMES_IN_DIGEST = 5;

export function ironingNames(items) {
  return queueItems(items)
    .map((i) => (i && i.name ? String(i.name) : "Unnamed item"))
    .filter(Boolean);
}

// "3 items waiting to be ironed: Blue shirt, Grey trousers and 1 more."
export function ironingDigest(items) {
  const names = ironingNames(items);
  const count = names.length;

  if (count === 0) {
    return { count: 0, names: [], text: "Nothing waiting to be ironed.", detail: "" };
  }
  if (count === 1) {
    return { count, names, text: "1 item waiting to be ironed.", detail: names[0] };
  }

  const shown = names.slice(0, NAMES_IN_DIGEST);
  const more = count - shown.length;
  const listed = more > 0 ? `${shown.join(", ")} and ${more} more` : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;

  return {
    count,
    names,
    text: `${count} items waiting to be ironed.`,
    detail: listed,
  };
}

// The body of the ironing reminder. It names the garments, because "you have items waiting" is much
// easier to act on when you can see which ones.
export function ironingReminderText(items) {
  const names = ironingNames(items);
  if (names.length === 0) return null;

  const shown = names.slice(0, NAMES_IN_REMINDER);
  const more = names.length - shown.length;
  const listed = more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");

  return {
    title: names.length === 1 ? "1 item is waiting to be ironed" : `${names.length} items are waiting to be ironed`,
    body: `${listed}. Whenever you're ready — no rush.`,
    names,
    count: names.length,
  };
}

// ─── A garment joining the queue ─────────────────────────────────────────────
//
// Detection is by remembering the ids that were already in the queue the last time the app looked, so
// an item that was ironed and then re-queued counts as new, while a page refresh never re-announces
// the whole queue.

export function queueIds(items) {
  return queueItems(items)
    .map((i) => i && i.id)
    .filter(Boolean);
}

export function newlyQueued(items, seenIds) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  return queueItems(items).filter((i) => i && i.id && !seen.has(i.id));
}

// One calm line for a single new garment.
export function newIroningItemLine(item) {
  const name = item && item.name ? String(item.name) : "A garment";
  return {
    title: "Added to your ironing queue",
    body: `${name} is waiting whenever you're ready.`,
    name,
  };
}

// One calm line for several garments joining at once (for example after a load is put away).
export function newIroningItemsLine(items) {
  const queued = queueItems(items);
  const names = ironingNames(queued);
  if (names.length === 0) return null;
  if (names.length === 1) return newIroningItemLine(queued[0]);

  const shown = names.slice(0, NAMES_IN_REMINDER);
  const more = names.length - shown.length;
  const listed = more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");

  return {
    title: `${names.length} items added to your ironing queue`,
    body: `${listed}. Whenever you're ready.`,
    names,
    count: names.length,
  };
}

// ─── The daily digest ────────────────────────────────────────────────────────
//
// One calm note a day while anything is waiting. It fires on the first look after DIGEST_HOUR, so a
// person who opens the app in the evening still gets today's digest rather than a burst of missed
// ones, and it never fires twice in one day.

export const DIGEST_HOUR = 9;

const DIGEST_KEY = "lf_ironing_digest_v1";

// Today in the person's own time zone, the form the digest date is remembered in.
export function localDateKey(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// True when today's digest is still owed: something is waiting, the day has reached the digest hour,
// and no digest has gone out today yet.
export function digestDue({ lastDate, now = new Date(), count = 0 } = {}) {
  const waiting = Number(count);
  if (!Number.isFinite(waiting) || waiting <= 0) return false;
  if (now.getHours() < DIGEST_HOUR) return false;
  return lastDate !== localDateKey(now);
}

export function readLastDigestDate(storage = defaultStorage()) {
  try {
    const raw = storage && storage.getItem(DIGEST_KEY);
    return typeof raw === "string" && raw ? raw : null;
  } catch {
    return null;
  }
}

export function writeLastDigestDate(date, storage = defaultStorage()) {
  try {
    if (storage && date) storage.setItem(DIGEST_KEY, String(date));
  } catch {
    // storage unavailable: the next look may repeat today's digest, which is harmless
  }
}

// ─── Storage ─────────────────────────────────────────────────────────────────

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

// Whether this device has ever looked at the queue before. An empty list is not the same as never
// having looked: the first look seeds silently, so opening the app for the first time never
// announces a queue that was already there.
export function hasSeenIroningIds(storage = defaultStorage()) {
  try {
    return storage ? storage.getItem(SEEN_KEY) !== null : false;
  } catch {
    return false;
  }
}

export function readSeenIroningIds(storage = defaultStorage()) {
  try {
    const raw = storage && storage.getItem(SEEN_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function writeSeenIroningIds(ids, storage = defaultStorage()) {
  try {
    if (storage) storage.setItem(SEEN_KEY, JSON.stringify([...new Set(ids.filter(Boolean))]));
  } catch {
    // storage unavailable: the next look simply treats the queue as already seen
  }
}