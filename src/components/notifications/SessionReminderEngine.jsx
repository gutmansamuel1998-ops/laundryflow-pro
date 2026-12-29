import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useNow } from "@/hooks/useNow";
import { usePrefs, getPrefs } from "@/lib/sessionPrefs";
import { getDueEvents, getTimer, isAirDry } from "@/lib/laundrySession";
import { loadLabel } from "@/lib/concurrentLoads";
import { readFired, writeFired } from "@/lib/reminderStore";
import { ensureServiceWorker, isNativePlatform, showLaundryNotification } from "@/lib/notify";
import { gameAudio, attachGestureUnlock, TIMER_CUES, TIMER_VOLUME } from "@/lib/gameAudio";
import { isQuiet, isTypeOn, repeatMode, useNotificationSettings } from "@/lib/notificationSettings";
import { snoozeStore } from "@/lib/snoozeStore";

// Mounted once in the Layout so reminders keep working on every page (and while the tab is in the
// background). It only ever shows a notification or plays a tone. It never changes the
// laundry state.
//
// TWO LOADS AT ONCE: every active load with a timer is handled on its own, so a load in the dryer
// can never silence the reminders of a load in the washer. Each load keeps its own record of which
// reminders have already arrived (see reminderStore), and when both are running the message says
// which load it is about ("Load B: Washer timer finished").
//
// The notification settings decide what happens here, and nowhere else:
// - a type switch that is off suppresses that reminder entirely (it is still marked handled, so
//   turning it back on later cannot release a burst of old reminders),
// - quiet hours and a snooze HOLD a reminder instead of dropping it: nothing is marked handled, so
//   the moment the hold ends the ordinary catch-up rule delivers the most recent one,
// - `repeat` decides how long the follow-ups keep coming.
export default function SessionReminderEngine({ currentPageName }) {
  const { loads } = useLaundrySession();
  // Which load the Session screen is actually showing, so its own pop-up is never duplicated there.
  const viewedId = new URLSearchParams(useLocation().search).get("load");
  const prefs = usePrefs();
  const settings = useNotificationSettings();
  const native = isNativePlatform();

  // Every load that currently has a machine timer or an air-dry check-in running.
  const timedLoads = useMemo(
    () => (loads || []).filter((l) => l && (l.current_state === "washing" || l.current_state === "drying")),
    [loads]
  );
  const endMsList = timedLoads.map((l) => getTimer(l, 0)?.endMs).filter((ms) => Number.isFinite(ms));
  const now = useNow(timedLoads.length > 0, 1000, endMsList.length ? Math.min(...endMsList) : undefined);

  // In the native app the operating system already has these reminders scheduled (see
  // NativeNotificationSync), so in-page pop-ups are skipped there to avoid duplicates.

  // A machine timer and an air-dry check-in are snoozed separately, because they are separate
  // switches on the settings screen. With two loads running, each load answers to its own switch.
  // Reading the hold on every animation frame would be wasteful; 15 seconds is far finer than any
  // reminder interval, and a hold is re-checked on the next tick anyway.
  const snoozeBucket = Math.floor(now / 15000);
  const snoozed = useMemo(
    () => ({
      timer: snoozeStore.isSnoozed("timer", Date.now()),
      airDry: snoozeStore.isSnoozed("airDry", Date.now()),
    }),
    [snoozeBucket]
  );

  // Which switch governs one event id. Follow-ups after a machine timer are their own type, so the
  // person can keep the timer heads-up and still turn off the nudges.
  const typeFor = (load, id) => {
    if (isAirDry(load)) return "airDry";
    return String(id).startsWith("nudge_") ? "idle" : "timer";
  };

  // Notifications on mobile need the service worker registered before the first reminder.
  useEffect(() => {
    if (prefs.notificationsEnabled) ensureServiceWorker();
  }, [prefs.notificationsEnabled]);

  // Browsers keep audio blocked until a tap or key press. Prepare it on the first one (silently).
  useEffect(() => {
    const detach = attachGestureUnlock(() => {
      const p = getPrefs();
      return p.timerSound || p.gameSound;
    });
    return detach;
  }, []);

  useEffect(() => {
    if (!timedLoads.length) return;
    // Quiet hours hold everything: nothing is marked handled, so it arrives later.
    if (isQuiet(settings, now)) return;
    const several = timedLoads.length > 1;

    for (const load of timedLoads) {
      const scope = isAirDry(load) ? "airDry" : "timer";
      if (snoozed[scope]) continue;

      const fired = readFired(load);
      const due = getDueEvents({
        load,
        now,
        level: prefs.reminderLevel,
        fired,
        repeat: repeatMode(settings),
      });
      if (due.markFired.length) writeFired(load, [...fired, ...due.markFired]);

      // A reminder whose type is switched off is marked handled above but never shown.
      if (!due.notify || !prefs.notificationsEnabled || native) continue;
      if (!isTypeOn(settings, typeFor(load, due.notify.id))) continue;

      // Home lists every load and Session shows the chosen one; avoid a duplicate pop-up on either,
      // but never let one load's screen silence the other load's reminder.
      const watching =
        document.visibilityState === "visible" &&
        (currentPageName === "Home" || (currentPageName === "Session" && viewedId === load.id));
      if (watching) continue;

      // With both loads running the message says which one it is about; with one load the wording is
      // exactly what it always was.
      const label = several ? loadLabel(loads, load) : "";
      const title = label ? `${label}: ${due.notify.title}` : due.notify.title;
      showLaundryNotification(title, due.notify.body, `laundry-${load.id}-${due.notify.id}`);
    }
  }, [
    timedLoads,
    loads,
    now,
    prefs.reminderLevel,
    prefs.notificationsEnabled,
    currentPageName,
    viewedId,
    native,
    settings,
    snoozed,
  ]);

  // Timer alert tones (5 minutes, 1 minute, finished). Tracked separately from notifications, always at
  // the standard schedule, on their own audio channel so game sounds can never mask or cancel them.
  // Quiet hours and a snooze silence these too: they are the most likely thing to wake someone.
  useEffect(() => {
    if (!timedLoads.length || !prefs.timerSound) return;
    if (isQuiet(settings, now)) return;

    for (const load of timedLoads) {
      const scope = isAirDry(load) ? "airDry" : "timer";
      if (snoozed[scope]) continue;
      if (!isTypeOn(settings, typeFor(load, "timer"))) continue;

      const fired = readFired(load, "snd");
      const due = getDueEvents({ load, now, level: "standard", fired });
      if (due.markFired.length) writeFired(load, [...fired, ...due.markFired], "snd");
      const cue = due.notify ? TIMER_CUES[due.notify.id] : null; // follow-up nudges stay silent
      if (cue) gameAudio.play(cue, { channel: "timer", volume: TIMER_VOLUME });
    }
  }, [timedLoads, now, prefs.timerSound, settings, snoozed]);

  return null;
}