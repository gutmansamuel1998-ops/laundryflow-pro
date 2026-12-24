import { useEffect, useMemo } from "react";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useNow } from "@/hooks/useNow";
import { usePrefs, getPrefs } from "@/lib/sessionPrefs";
import { getDueEvents, getTimer, isAirDry } from "@/lib/laundrySession";
import { readFired, writeFired } from "@/lib/reminderStore";
import { ensureServiceWorker, isNativePlatform, showLaundryNotification } from "@/lib/notify";
import { gameAudio, attachGestureUnlock, TIMER_CUES, TIMER_VOLUME } from "@/lib/gameAudio";
import { isQuiet, isTypeOn, repeatMode, useNotificationSettings } from "@/lib/notificationSettings";
import { snoozeStore } from "@/lib/snoozeStore";

// Mounted once in the Layout so reminders keep working on every page (and while the tab is in
// the background). It only ever shows a notification or plays a tone. It never changes the
// laundry state.
//
// The notification settings decide what happens here, and nowhere else:
// - a type switch that is off suppresses that reminder entirely (it is still marked handled, so
//   turning it back on later cannot release a burst of old reminders),
// - quiet hours and a snooze HOLD a reminder instead of dropping it: nothing is marked handled, so
//   the moment the hold ends the ordinary catch-up rule delivers the most recent one,
// - `repeat` decides how long the follow-ups keep coming.
export default function SessionReminderEngine({ currentPageName }) {
  const { load } = useLaundrySession();
  const prefs = usePrefs();
  const settings = useNotificationSettings();
  const timed = !!load && (load.current_state === "washing" || load.current_state === "drying");
  const endMs = timed ? getTimer(load, 0)?.endMs : undefined;
  const now = useNow(timed, 1000, endMs);
  // In the native app the operating system already has these reminders scheduled (see
  // NativeNotificationSync), so in-page pop-ups are skipped there to avoid duplicates.
  const native = isNativePlatform();

  const airDry = isAirDry(load);
  // A machine timer and an air-dry check-in are snoozed separately, because they are separate
  // switches on the settings screen.
  const snoozeScope = airDry ? "airDry" : "timer";
  // Reading the hold on every animation frame would be wasteful; 15 seconds is far finer than any
  // reminder interval, and a hold is re-checked on the next tick anyway.
  const snoozeBucket = Math.floor(now / 15000);
  const snoozed = useMemo(
    () => snoozeStore.isSnoozed(snoozeScope, Date.now()),
    [snoozeScope, snoozeBucket]
  );

  // Which switch governs one event id. Follow-ups after a machine timer are their own type, so the
  // person can keep the timer heads-up and still turn off the nudges.
  const typeFor = (id) => {
    if (airDry) return "airDry";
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
    if (!timed) return;
    // Quiet hours and a snooze hold everything: nothing is marked handled, so it arrives later.
    if (isQuiet(settings, now) || snoozed) return;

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
    if (due.notify && prefs.notificationsEnabled && !native && isTypeOn(settings, typeFor(due.notify.id))) {
      // The Home and Session screens already show the same message; avoid a duplicate popup there.
      const watching =
        document.visibilityState === "visible" && (currentPageName === "Session" || currentPageName === "Home");
      if (!watching) showLaundryNotification(due.notify.title, due.notify.body, `laundry-${due.notify.id}`);
    }
  }, [
    timed,
    load,
    now,
    prefs.reminderLevel,
    prefs.notificationsEnabled,
    currentPageName,
    native,
    settings,
    snoozed,
  ]);

  // Timer alert tones (5 minutes, 1 minute, finished). Tracked separately from notifications, always at
  // the standard schedule, on their own audio channel so game sounds can never mask or cancel them.
  // Quiet hours and a snooze silence these too: they are the most likely thing to wake someone.
  useEffect(() => {
    if (!timed || !prefs.timerSound) return;
    if (isQuiet(settings, now) || snoozed) return;
    if (!isTypeOn(settings, typeFor("timer"))) return;
    const fired = readFired(load, "snd");
    const due = getDueEvents({ load, now, level: "standard", fired });
    if (due.markFired.length) writeFired(load, [...fired, ...due.markFired], "snd");
    const cue = due.notify ? TIMER_CUES[due.notify.id] : null; // follow-up nudges stay silent
    if (cue) gameAudio.play(cue, { channel: "timer", volume: TIMER_VOLUME });
  }, [timed, load, now, prefs.timerSound, settings, snoozed]);

  return null;
}