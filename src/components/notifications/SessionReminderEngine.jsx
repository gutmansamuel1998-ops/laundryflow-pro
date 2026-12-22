import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { loadName } from "@/lib/loads";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useNow } from "@/hooks/useNow";
import { usePrefs, getPrefs } from "@/lib/sessionPrefs";
import { getDueEvents, getTimer } from "@/lib/laundrySession";
import { readFired, writeFired } from "@/lib/reminderStore";
import { ensureServiceWorker, isNativePlatform, showLaundryNotification } from "@/lib/notify";
import { gameAudio, attachGestureUnlock, TIMER_CUES, TIMER_VOLUME } from "@/lib/gameAudio";

// Mounted once in the Layout so reminders keep working on every page (and while the tab is in
// the background). It only ever shows a notification or plays a tone. It never changes the
// laundry state.
export default function SessionReminderEngine({ currentPageName }) {
  const { loads } = useLaundrySession();
  const viewedId = new URLSearchParams(useLocation().search).get("load");
  const prefs = usePrefs();
  const timedLoads = loads.filter((load) => load.current_state === "washing" || load.current_state === "drying");
  const timed = timedLoads.length > 0;
  // The next timer still to finish, so the clock wakes exactly then.
  const endMs = timedLoads.map((l) => getTimer(l, 0)?.endMs).filter((end) => end > Date.now()).sort((a, b) => a - b)[0];
  const now = useNow(timed, 1000, endMs);
  // In the native app the operating system already has these reminders scheduled (see
  // NativeNotificationSync), so in-page pop-ups are skipped there to avoid duplicates.
  const native = isNativePlatform();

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
    timedLoads.forEach((load) => {
      const fired = readFired(load);
      const due = getDueEvents({ load, now, level: prefs.reminderLevel, fired });
      if (due.markFired.length) writeFired(load, [...fired, ...due.markFired]);
      if (due.notify && prefs.notificationsEnabled && !native) {
        // Home lists every load and Session shows the chosen one; avoid a duplicate popup there.
        const watching =
          document.visibilityState === "visible" &&
          (currentPageName === "Home" || (currentPageName === "Session" && viewedId === load.id));
        const which = loads.length > 1 ? `${loadName(load, loads)}: ` : "";
        if (!watching) showLaundryNotification(due.notify.title, which + due.notify.body, `laundry-${load.id}-${due.notify.id}`);
      }
    });
  }, [loads, now, prefs.reminderLevel, prefs.notificationsEnabled, currentPageName, viewedId, native]);

  // Timer alert tones (5 minutes, 1 minute, finished). Tracked separately from notifications, always at
  // the standard schedule, on their own audio channel so game sounds can never mask or cancel them.
  useEffect(() => {
    if (!prefs.timerSound) return;
    timedLoads.forEach((load) => {
      const fired = readFired(load, "snd");
      const due = getDueEvents({ load, now, level: "standard", fired });
      if (due.markFired.length) writeFired(load, [...fired, ...due.markFired], "snd");
      const cue = due.notify ? TIMER_CUES[due.notify.id] : null; // follow-up nudges stay silent
      if (cue) gameAudio.play(cue, { channel: "timer", volume: TIMER_VOLUME });
    });
  }, [loads, now, prefs.timerSound]);

  return null;
}
