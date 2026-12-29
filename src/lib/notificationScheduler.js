// Keeps the operating system's scheduled notifications equal to the plan for the current session.
//
// - Declarative: every sync computes the full desired set and reconciles the device to it.
//   That makes it safe to call as often as needed (state change, extension, app resume, restart).
// - Idempotent: syncing twice with nothing changed schedules nothing new (no duplicates).
// - Self-healing: the device's own pending list is the source of truth when the adapter can
//   provide it, so notifications left over from a killed app or an old session are cancelled.
// - Independent: only touches notifications whose `extra.kind` is ours, and knows nothing about
//   Sock Match or advertising.
//
// The platform is hidden behind an adapter (see nativeNotifications.js), so everything here is
// testable without a phone.

import { CALENDAR_ALERT_TITLE, planCalendarAlerts } from "./calendarAlerts.js";
import { NOTIFICATION_KIND, planNotifications, routeForTap, signature } from "./notificationPlan.js";
import { isTypeOn } from "./notificationSettings.js";

const STORAGE_KEY = "lf_native_sched_v1";
// iOS keeps at most 64 pending notifications per app, so only the soonest are scheduled.
const MAX_PENDING = 60;
// Who the scheduled notifications on this device belong to (see `owner` in sync()).
const OWNER_KEY = "lf_native_owner_v1";

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function createNotificationScheduler({ adapter, storage = defaultStorage() } = {}) {
  let queue = Promise.resolve();

  const readTracked = () => {
    try {
      const raw = storage && storage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  };
  const writeTracked = (map) => {
    try {
      if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore: the device's pending list is still checked on the next sync
    }
  };

  const readOwner = () => {
    try {
      return (storage && storage.getItem(OWNER_KEY)) || null;
    } catch {
      return null;
    }
  };
  const writeOwner = (value) => {
    try {
      if (!storage) return;
      if (value) storage.setItem(OWNER_KEY, value);
      else storage.removeItem(OWNER_KEY);
    } catch {
      // ignore: an unknown owner is treated as a different owner next time, which is the safe direction
    }
  };

  async function ownPending() {
    if (typeof adapter.getPending !== "function") return null;
    try {
      const list = await adapter.getPending();
      return (list || []).filter((p) => p && p.extra && p.extra.kind === NOTIFICATION_KIND);
    } catch {
      return null;
    }
  }

  // `owner` is a stable id for the signed-in person. Reminders on the device belong to one person: when the
  // person changes (or the previous owner cannot be proven), every reminder we scheduled is cancelled before the
  // new person's are scheduled, so one person's laundry never alerts on another person's sign-in.
  // `calendar` is the person's Laundry Calendar entries; leave it undefined when it has not been read, and the
  // calendar alerts already on the phone are kept.
  //
  // `settings` (notification types, repeats, quiet hours) and `snoozed` are passed through to the planner.
  // A snooze cancels what is already scheduled and schedules nothing new; when it ends the next sync
  // rebuilds the ordinary plan, so nothing is lost. It holds the calendar alerts too, so a snooze is
  // never half-applied.
  // `loads` (an array) schedules every running load at once — one in the washer, one in the dryer —
  // because a second load must never lose its reminders. `load` (a single record, or null) is still
  // accepted, so every existing caller and test behaves exactly as before.
  async function reconcile({ load, loads, calendar, prefs, nowMs, owner, settings, snoozed = false }) {
    if (!adapter || !adapter.isNative()) return { skipped: "not_native", scheduled: 0, cancelled: 0 };

    const permission = await adapter.getPermission();
    const wanted =
      !snoozed && !!prefs && prefs.notificationsEnabled === true && prefs.reminderLevel !== "off" && permission === "granted";
    const sessionList = Array.isArray(loads) ? loads.filter(Boolean) : load ? [load] : [];
    const days =
      wanted && calendar && isTypeOn(settings, "calendar")
        ? planCalendarAlerts({
            schedules: calendar,
            now: nowMs,
            busy: sessionList.some((each) => each && each.status === "active"),
          })
        : [];
    // Reminder ids already include the load's own id (see notificationPlan.reminderKey), so two loads
    // can never overwrite each other's reminders. The map keeps that true even if that ever changes.
    const timers = wanted
      ? sessionList
          .flatMap((one) =>
            planNotifications({ load: one, level: prefs.reminderLevel, now: nowMs, settings, snoozed })
          )
          .sort((a, b) => a.at - b.at)
          .slice(0, MAX_PENDING - days.length)
      : [];
    const plan = [...timers, ...days];
    const desired = new Map(plan.map((p) => [p.id, p]));

    let tracked = readTracked();
    const onPhone = await ownPending();
    const pending = onPhone && onPhone.map((p) => p.id);
    const pendingSet = new Set(pending || []);
    const known = new Set([...Object.keys(tracked).map(Number), ...pendingSet]);

    const ownerGiven = typeof owner === "string" && owner.length > 0;
    const storedOwner = ownerGiven ? readOwner() : null;
    const ownerChanged = ownerGiven && known.size > 0 && storedOwner !== owner;
    // Calendar alerts to leave alone because the calendar was not read this time.
    const keep = new Set();
    if (wanted && calendar === undefined && !ownerChanged) {
      (onPhone || []).filter((p) => p.extra.event === "calendar").forEach((p) => keep.add(p.id));
      Object.entries(tracked)
        .filter(([, value]) => String(value).split("|")[1] === CALENDAR_ALERT_TITLE)
        .forEach(([id]) => keep.add(Number(id)));
    }
    if (ownerChanged) tracked = {}; // nothing tracked for the previous person may be trusted as already scheduled

    // Cancel anything we no longer want, and anything that changed (new time after an extension).
    const toSchedule = [];
    const toCancel = new Set();
    for (const id of known) {
      if (ownerChanged || (!desired.has(id) && !keep.has(id))) toCancel.add(id);
    }
    for (const item of desired.values()) {
      const same = tracked[item.id] === signature(item) && (pending === null || pendingSet.has(item.id));
      if (!same) {
        toSchedule.push(item);
        if (known.has(item.id)) toCancel.add(item.id); // replace, never duplicate
      }
    }

    if (toCancel.size) {
      await adapter.cancel([...toCancel]);
      for (const id of toCancel) delete tracked[id];
      writeTracked(tracked);
    }
    if (toSchedule.length) {
      await adapter.schedule(toSchedule);
      for (const item of toSchedule) tracked[item.id] = signature(item);
      writeTracked(tracked);
    }
    if (ownerGiven) writeOwner(owner);
    return { skipped: null, scheduled: toSchedule.length, cancelled: toCancel.size, permission, ownerChanged };
  }

  // Calls run one at a time, in order, so two quick state changes can never interleave.
  function sync(args) {
    const run = queue.then(() => reconcile(args));
    queue = run.catch(() => {});
    return run.catch((error) => ({ skipped: "error", error: String((error && error.message) || error), scheduled: 0, cancelled: 0 }));
  }

  // Remove every laundry notification (sign out, or the feature is switched off).
  async function cancelAll() {
    const result = await sync({ load: null, prefs: { notificationsEnabled: false, reminderLevel: "off" }, nowMs: Date.now() });
    if (!result.skipped || result.skipped === "not_native") writeOwner(null);
    return result;
  }

  return { sync, cancelAll, routeForTap };
}