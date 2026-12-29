import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { usePrefs } from "@/lib/sessionPrefs";
import { nativeAdapter, nativeScheduler, isNativePlatform } from "@/lib/nativeNotifications";
import { isAirDry, routeForTap } from "@/lib/notificationPlan";
import { useNotificationSettings } from "@/lib/notificationSettings";
import { snoozeStore } from "@/lib/snoozeStore";
import { useOwnerKey } from "@/hooks/useOwnerKey";

// Mounted once in the Layout. In the native app it keeps the operating system's scheduled reminders
// equal to the loads in progress and the Laundry Calendar, and sends a tap on a reminder to the session screen.
// In a normal browser it does nothing at all.
//
// Safety rules:
// - It never changes the laundry state. Opening the app from a reminder only shows the session; the
//   user must still tap to confirm each physical step.
// - It does not touch Sock Match, so the game is never resumed or shown by a reminder.
// - It never cancels anything until the app has actually heard from the server, so opening the app
//   offline cannot wipe reminders that are already scheduled.
export default function NativeNotificationSync() {
  const { loads, load, known } = useLaundrySession();
  const prefs = usePrefs();
  const settings = useNotificationSettings();
  const navigate = useNavigate();
  // Reminders on a phone belong to one signed-in person; the scheduler cancels the previous person's when this changes.
  // The label is a one-way hash, so the phone never stores the raw account id or email for this.
  const owner = useOwnerKey();
  const native = isNativePlatform();
  const [resumes, setResumes] = useState(0);
  // The Laundry Calendar, for the morning-of alerts. The key starts like the calendar screen's, so saving or
  // removing a day there refreshes this too.
  const calendar = useQuery({
    queryKey: ["laundry-schedules", "alerts", owner],
    queryFn: () => base44.entities.LaundrySchedule.list("-date", 200),
    enabled: native && !!owner,
  });

  // A machine timer and an air-dry check-in are snoozed separately, because they are separate
  // switches on the settings screen. Whichever stage the session is in decides which one applies.
  const snoozeScope = isAirDry(load) ? "airDry" : "timer";
  const snoozeEnd = native ? snoozeStore.resumeAt(snoozeScope) : null;

  // Everything the schedule depends on. When it changes, the schedule is rebuilt.
  // Every running load is part of the key, so a second load never leaves the first one's reminders stale.
  const sessionKey = loads
    .map((l) => [l.id, l.status, l.current_state, l.stage_start_time, l.wash_timer_minutes, l.dry_timer_minutes, l.dry_guidance].join("|"))
    .sort()
    .join(";");
  // Quiet hours, the type switches and the repeat choice are part of the schedule too: changing any of
  // them must rewrite what the operating system already holds.
  const settingsKey = [
    JSON.stringify(settings.quietHours),
    JSON.stringify(settings.types),
    settings.repeat,
    snoozeEnd || "none",
  ].join("|");

  useEffect(() => {
    // Never schedule until we know who is signed in, so reminders can't be filed under the wrong person.
    if (!native || !known || !owner) return;
    nativeScheduler.sync({
      loads,
      calendar: calendar.data,
      prefs: { notificationsEnabled: prefs.notificationsEnabled, reminderLevel: prefs.reminderLevel },
      nowMs: Date.now(),
      owner,
      settings,
      // A snooze cancels what is already scheduled and schedules nothing new. It is a deadline, not a
      // switch, so the timer below brings the ordinary plan back the moment it ends.
      snoozed: snoozeStore.isSnoozed(snoozeScope),
    });
    // `loads` and `settings` are represented by their keys so unrelated changes do not trigger a rebuild.
    // `calendar.data` is a dependency of its own: saving a day in the calendar must rewrite the alerts.
  }, [
    native,
    known,
    owner,
    sessionKey,
    settingsKey,
    calendar.data,
    prefs.notificationsEnabled,
    prefs.reminderLevel,
    resumes,
  ]);

  // When a snooze ends, rebuild the schedule without waiting for the person to reopen the app.
  useEffect(() => {
    if (!native || !snoozeEnd) return undefined;
    const ms = Math.max(0, snoozeEnd - Date.now()) + 500;
    const timer = setTimeout(() => setResumes((n) => n + 1), ms);
    return () => clearTimeout(timer);
  }, [native, snoozeEnd]);

  // Coming back to the app: re-check that the schedule still exists (a restart or a system setting
  // change may have removed it), and notice a permission the user changed in system settings.
  useEffect(() => {
    if (!native) return undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setResumes((n) => n + 1);
      calendar.refetch(); // days may have been added on another device
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [native]);

  // Tapping a reminder: open the session screen. No stage is advanced and no game is started.
  useEffect(() => {
    if (!native) return undefined;
    let stop = () => {};
    let cancelled = false;
    nativeAdapter
      .onTap((extra) => {
        const route = routeForTap(extra);
        if (route) navigate(route);
      })
      .then((off) => {
        if (cancelled) off();
        else stop = off;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop();
    };
  }, [native, navigate]);

  return null;
}