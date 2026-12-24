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

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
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