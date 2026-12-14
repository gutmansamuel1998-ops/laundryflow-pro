// The ironing queue rule, in one place.
//
// A garment carries two different fields that are easy to confuse:
//   requires_ironing  — a lasting care characteristic: "this garment needs ironing when washed".
//                       It describes the garment and stays true for its whole life.
//   needs_ironing_now — the outstanding task: "this garment is waiting to be ironed right now".
//
// Only the outstanding task puts a garment in the active queue. Completing ironing clears the task
// and must never touch the care characteristic, otherwise the garment either loses its care
// information or reappears in the queue the moment it is marked done.
//
// The Home card, the Ironing Queue page, the Ironing dashboard and the earlier Home screen all use
// these helpers, so their counts can never disagree with each other.

// True only when the garment has an outstanding ironing task. A missing or undefined flag means
// "no outstanding task" — an ambiguous record is never silently pulled into the queue.
export function isInIroningQueue(item) {
  return item?.needs_ironing_now === true;
}

// The active queue, in the order given. Never mutates the list it is handed.
export function queueItems(items) {
  return (Array.isArray(items) ? items : []).filter(isInIroningQueue);
}

// Today as YYYY-MM-DD in the person's own time zone, the format last_ironed is stored in.
export function todayDate(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// The only write that completes an ironing task. It deliberately says nothing about
// requires_ironing, so the garment keeps its care characteristic and leaves the queue for good.
export function ironingDonePatch(now = new Date()) {
  return { needs_ironing_now: false, last_ironed: todayDate(now) };
}

// Plain-language count for the Home card and screen readers. Never guilt-inducing.
export function ironingQueueStatus(count) {
  const n = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (n === 0) return "Nothing waiting to be ironed.";
  if (n === 1) return "1 item waiting to be ironed.";
  return `${n} items waiting to be ironed.`;
}