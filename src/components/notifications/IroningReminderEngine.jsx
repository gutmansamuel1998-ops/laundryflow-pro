import { useEffect, useRef } from "react";
import { useIroningQueue } from "@/hooks/useIroningQueue";
import { usePrefs } from "@/lib/sessionPrefs";
import { isQuiet, isTypeOn, useNotificationSettings } from "@/lib/notificationSettings";
import { snoozeStore } from "@/lib/snoozeStore";
import { ensureServiceWorker, showLaundryNotification } from "@/lib/notify";
import {
  digestDue,
  hasSeenIroningIds,
  ironingReminderText,
  localDateKey,
  newIroningItemLine,
  newIroningItemsLine,
  newlyQueued,
  queueIds,
  readLastDigestDate,
  readSeenIroningIds,
  writeLastDigestDate,
  writeSeenIroningIds,
} from "@/lib/ironingReminders";

// Two quiet notes about the ironing queue, and nothing else:
//
//   newIroningItem — a garment has just joined the queue.
//   ironing        — the once-a-day digest of what is waiting, and which garments.
//
// It reads the queue through the same shared hook and cache entry as the Home card and the queue
// page, so a reminder can never name a garment that is already ironed. It only ever shows a
// notification: marking a garment as ironed stays on the queue page and the Home card.
//
// The first look on a device seeds silently. Without that, opening the app for the first time would
// announce a queue that was already there as if it had just arrived.
export default function IroningReminderEngine({ currentPageName }) {
  const { all, queue, isLoading, isError } = useIroningQueue();
  const prefs = usePrefs();
  const settings = useNotificationSettings();

  // The effect depends on which garments are in the queue (a string), not on the array identity the
  // hook rebuilds each render, so it runs when the queue actually changes and not on every render.
  const latest = useRef({ all, queue });
  latest.current = { all, queue };
  const queueKey = queueIds(all).join("|");

  useEffect(() => {
    if (prefs.notificationsEnabled) ensureServiceWorker();
  }, [prefs.notificationsEnabled]);

  useEffect(() => {
    // A failed read says nothing about the queue, so nothing is announced and nothing is recorded.
    if (isLoading || isError) return;

    const { all: allItems, queue: queued } = latest.current;
    const nowMs = Date.now();
    const now = new Date(nowMs);

    // A held reminder is not lost: quiet hours and a snooze stop the send without recording it, so
    // the ordinary next look delivers it once the hold ends.
    const held = isQuiet(settings, nowMs) || snoozeStore.isSnoozed("ironing", nowMs);

    // The queue and the digest are both already on screen on these two pages, so a popup there would
    // only repeat what the person is looking at.
    const watching =
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      (currentPageName === "Home" || currentPageName === "IroningQueue");

    const canShow = prefs.notificationsEnabled && !watching;

    // ── A garment joining the queue ──
    if (!hasSeenIroningIds()) {
      // First look on this device: remember what is already waiting, announce nothing.
      writeSeenIroningIds(queueIds(allItems));
    } else if (!held) {
      const fresh = newlyQueued(allItems, readSeenIroningIds());
      if (fresh.length > 0) {
        if (canShow && isTypeOn(settings, "newIroningItem")) {
          const line = fresh.length === 1 ? newIroningItemLine(fresh[0]) : newIroningItemsLine(fresh);
          if (line) showLaundryNotification(line.title, line.body, "laundry-ironing-new");
        }
        // Recorded either way, so turning the switch back on cannot release a burst of old items.
        writeSeenIroningIds(queueIds(allItems));
      }
    }

    // ── The daily digest ──
    if (digestDue({ lastDate: readLastDigestDate(), now, count: queued.length })) {
      if (!held) {
        const text = ironingReminderText(queued);
        if (text && canShow && isTypeOn(settings, "ironing")) {
          showLaundryNotification(text.title, text.body, "laundry-ironing-digest");
        }
        writeLastDigestDate(localDateKey(now));
      }
    }
  }, [
    queueKey,
    isLoading,
    isError,
    settings,
    prefs.notificationsEnabled,
    currentPageName,
  ]);

  return null;
}