// Pure logic for the V1 Home "Needs Your Attention" card.
// No React, no network: the caller passes the current session, timer and account context.
//
// Priority (highest first):
//   1. session loading / unknown      -> neutral loading state
//   2. active session needing action  -> Continue / Resume Laundry
//   3. active session with a timer    -> calm informational status (no countdown)
//   4. session retrieval failure      -> unavailable (never a false all-clear)
//   5. context still loading          -> neutral loading state
//   6. context failed                 -> unavailable (never a false all-clear)
//   7. laundry pickup today            -> Mark picked up, and it stays until it is marked
//   8. laundry already completed today -> no start prompt, even on a scheduled day
//   9. scheduled laundry day today     -> Start Laundry
//  10. laundry pickup tomorrow         -> gentle heads-up the day before
//  11. nothing needs attention
//
// A pickup today outranks a finished-laundry message because it is the one thing still left to do.
// The heads-up for tomorrow sits below today's information: it is not urgent, and it is never lost,
// because tomorrow it becomes the reminder itself.
//
// A saved session shown offline is still this person's own data, so it is shown rather than
// replaced by the unavailable state.

import { formatSpokenDuration, isAirDry, wasAirDried } from "./laundrySession.js";

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// The pickup's own date and time, written out so the card answers "when is it?" without the person
// having to open the calendar. Example: "Thursday, December 24 · 8–10 AM". A day with no window
// saved says "Time not set" instead of leaving a blank that looks like a missing answer.
export function formatPickupWhen(date, window) {
  const day = new Date(`${date}T00:00:00`);
  let dateLabel = "";
  if (date && !Number.isNaN(day.getTime())) {
    dateLabel = new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(day);
  }
  const timeLabel = window && String(window).trim() ? String(window).trim() : "Time not set";
  return dateLabel ? `${dateLabel} · ${timeLabel}` : timeLabel;
}

const UNAVAILABLE = {
  title: "We can't check your laundry right now.",
  detail: "Check your connection, then open this screen again. Nothing has been changed.",
};

// Every phase where the user has something to do next.
const ACTION_COPY = {
  wash_elapsed: {
    title: "Your wash timer has ended.",
    detail: "Ready to move your clothes? Check your washer first. The timer is only an estimate.",
    action: "Continue Laundry",
  },
  dryer_setup: {
    title: "Your clothes are ready for the dryer.",
    detail: "Check your washer, then start the dryer whenever you're ready.",
    action: "Continue Laundry",
  },
  dry_elapsed: {
    title: "Your dry timer has ended.",
    detail: "Ready to put your clothes away? Check your dryer first. The timer is only an estimate.",
    action: "Continue Laundry",
  },
  put_away: {
    title: "Your clothes are ready to put away.",
    detail: "You're on the last step. Finish whenever you're ready.",
    action: "Continue Laundry",
  },
  ready: {
    title: "You have laundry waiting for you.",
    detail: "Pick up where you left off.",
    action: "Resume Laundry",
  },
};

// Air-drying: the same steps, but the timer is a check-in, so the wording never mentions a machine
// dryer and never says the clothes are dry before the person has looked at them.
const AIR_DRY_CHECK_IN = {
  title: "Time to check your clothes.",
  detail: "See whether they're dry. If they're still damp, give them more time. The check-in time is only an estimate.",
  action: "Continue Laundry",
};

const AIR_DRY_PUT_AWAY = {
  title: "Time to put your clothes away.",
  detail: "You're on the last step. Finish whenever you're ready.",
  action: "Continue Laundry",
};

export function getAttention({
  sessionLoading = false,
  sessionFailed = false,
  load = null,
  phase = "none",
  timer = null,
  contextLoading = false,
  contextFailed = false,
  preferredDays = [],
  pickup = null,
  completedToday = false,
  todayIndex = new Date().getDay(),
} = {}) {
  if (sessionLoading) return { kind: "loading", title: "Checking your laundry…" };

  if (load) {
    // Air-drying reuses the ordinary drying steps. Only the wording changes, so the priorities
    // below stay exactly as they were for machine drying.
    const airDry = isAirDry(load);

    if (airDry && phase === "dry_elapsed") return { kind: "action", ...AIR_DRY_CHECK_IN };
    if (wasAirDried(load) && phase === "put_away") return { kind: "action", ...AIR_DRY_PUT_AWAY };

    if (ACTION_COPY[phase]) return { kind: "action", ...ACTION_COPY[phase] };
    if (phase === "wash_running" || phase === "dry_running") {
      const left = timer ? formatSpokenDuration(timer.remainingMs) : "";
      if (phase === "dry_running" && airDry) {
        return {
          kind: "running",
          title: "Your clothes are air-drying.",
          detail: left ? `About ${left} until your check-in (estimate).` : "The check-in timer is running.",
        };
      }
      return {
        kind: "running",
        title: phase === "wash_running" ? "Your wash is in progress." : "Your clothes are drying.",
        detail: left ? `About ${left} remaining (estimate).` : "The timer is running.",
      };
    }
  }

  if (sessionFailed) return { kind: "unavailable", ...UNAVAILABLE };

  if (contextLoading) return { kind: "loading", title: "Checking your laundry days…" };
  if (contextFailed) return { kind: "unavailable", ...UNAVAILABLE };

  // A pickup happening today stays on the card until it is marked, so nothing can quietly drop it.
  if (pickup && pickup.kind === "today") {
    return {
      kind: "pickup_today",
      title: "Laundry pickup today.",
      detail: "Have your laundry ready where it can be seen.",
      pickupWhen: formatPickupWhen(pickup.date, pickup.window),
      action: "Mark picked up",
      pickupId: pickup.recordId,
      pickupDate: pickup.date,
    };
  }

  // Finishing laundry today wins over the scheduled-day reminder, so the app never keeps
  // prompting someone to start laundry they already did.
  if (completedToday) {
    return {
      kind: "completed",
      title: "You finished your laundry today.",
      detail: "Nothing needs your attention right now.",
    };
  }

  const days = Array.isArray(preferredDays) ? preferredDays : [];
  if (days.includes(todayIndex)) {
    return {
      kind: "scheduled",
      title: "It's laundry day!",
      detail: `You scheduled ${DAY_NAMES[todayIndex] || "today"} for laundry.`,
      action: "Start Laundry",
    };
  }

  // The heads-up for tomorrow comes last among the reminders: today's information matters more,
  // and tomorrow this same pickup becomes the reminder itself.
  if (pickup && pickup.kind === "tomorrow") {
    return {
      kind: "pickup_tomorrow",
      title: "Laundry pickup tomorrow.",
      detail: "A heads-up so you can have it ready.",
      pickupWhen: formatPickupWhen(pickup.date, pickup.window),
      action: "View calendar",
    };
  }

  return {
    kind: "clear",
    title: "Nothing needs your attention right now!",
    detail: "You're all caught up.",
  };
}