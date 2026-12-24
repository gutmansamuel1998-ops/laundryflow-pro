import React, { useState } from "react";
import { base44 } from "@/api/base44Client";
import { useNow } from "@/hooks/useNow";
import { BigButton, OptionGroup, Panel, ToggleRow } from "@/components/session/ui";
import {
  REMINDER_TYPES,
  REPEAT_OPTIONS,
  describeQuietHours,
  isTypeOn,
  repeatMode,
  setNotificationSettings,
  useNotificationSettings,
} from "@/lib/notificationSettings";
import { SNOOZE_ALL, SNOOZE_CHOICES, describeSnooze, snoozeStore } from "@/lib/snoozeStore";

// Quiet hours, one switch per reminder type, how often a reminder repeats, and a snooze.
//
// Everything here is stored locally and read by the same two places that send reminders (the in-app
// engine and the phone's own scheduler), so a switch turned off here really does stop that reminder.
// The defaults are chosen so this panel can be ignored entirely: reminders behave exactly as before.
export default function NotificationSettingsPanel() {
  const settings = useNotificationSettings();
  const quiet = settings.quietHours;
  // A snooze has to expire on screen without a reload, so the panel ticks while one is active.
  const [holds, setHolds] = useState(() => snoozeStore.active());
  const anyHold = holds.length > 0;
  const tick = useNow(anyHold, 15000);

  // Re-read the holds on every tick, so a hold that has just ended stops being shown as active.
  React.useEffect(() => {
    setHolds(snoozeStore.active());
  }, [tick]);

  const refreshHolds = () => setHolds(snoozeStore.active());

  const quietEnds = holds.length ? Math.max(...holds.map((h) => h.until)) : null;

  return (
    <>
      <Panel aria-labelledby="quiet-heading" className="space-y-4">
        <h2 id="quiet-heading" className="text-xl font-semibold">
          Quiet hours
        </h2>
        <ToggleRow
          id="quiet-hours"
          label="Don't disturb me during these hours"
          hint="Reminders that come due are held, then arrive when quiet hours end. Nothing is lost."
          checked={quiet.enabled === true}
          onChange={(enabled) =>
            setNotificationSettings({ quietHours: { ...quiet, enabled } })
          }
        />
        {quiet.enabled && (
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-base">
              <span className="mb-1 block font-medium">From</span>
              <input
                type="time"
                value={quiet.start}
                onChange={(e) => setNotificationSettings({ quietHours: { ...quiet, start: e.target.value } })}
                className="min-h-[48px] rounded-xl border-2 border-border bg-background px-3 text-lg"
              />
            </label>
            <label className="text-base">
              <span className="mb-1 block font-medium">Until</span>
              <input
                type="time"
                value={quiet.end}
                onChange={(e) => setNotificationSettings({ quietHours: { ...quiet, end: e.target.value } })}
                className="min-h-[48px] rounded-xl border-2 border-border bg-background px-3 text-lg"
              />
            </label>
          </div>
        )}
        <p role="status" className="text-sm text-muted-foreground">
          {describeQuietHours(settings)}
        </p>
      </Panel>

      <Panel aria-labelledby="types-heading" className="space-y-3">
        <h2 id="types-heading" className="text-xl font-semibold">
          Which reminders
        </h2>
        <p className="text-sm text-muted-foreground">
          Turn off anything you don't want. Everything else keeps working — the app just stays quieter.
        </p>
        {REMINDER_TYPES.map((type) => (
          <ToggleRow
            key={type.id}
            id={`reminder-type-${type.id}`}
            label={type.label}
            hint={type.hint}
            checked={isTypeOn(settings, type.id)}
            onChange={(on) => {
              setNotificationSettings({ types: { [type.id]: on } });
              // The daily ironing digest is emailed by the server, which cannot read a switch stored
              // on this device, so this one switch is also saved to the account. Best effort: the
              // local switch is what the app itself obeys, and it applies even if this call fails.
              if (type.id === "ironing") {
                base44.auth.updateMe({ ironing_email: on }).catch(() => {});
              }
            }}
          />
        ))}
        <OptionGroup
          legend="When a reminder repeats"
          name="reminder-repeat"
          value={repeatMode(settings)}
          onChange={(repeat) => setNotificationSettings({ repeat })}
          options={REPEAT_OPTIONS}
        />
      </Panel>

      <Panel aria-labelledby="snooze-heading" className="space-y-3">
        <h2 id="snooze-heading" className="text-xl font-semibold">
          Snooze everything
        </h2>
        <p className="text-sm text-muted-foreground">
          Hold every reminder for a while. It always ends on its own — nothing stays silent by accident.
        </p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Snooze duration">
          {SNOOZE_CHOICES.map((choice) => (
            <button
              key={choice.minutes}
              type="button"
              onClick={() => {
                snoozeStore.snoozeAll(choice.minutes);
                refreshHolds();
              }}
              className="min-h-[48px] rounded-full border-2 border-border bg-background px-5 text-base font-medium hover:bg-muted"
            >
              {choice.label}
            </button>
          ))}
        </div>
        {anyHold ? (
          <div className="space-y-3">
            <p role="status" className="text-base">
              {describeSnooze(quietEnds)}
            </p>
            <BigButton
              variant="secondary"
              onClick={() => {
                snoozeStore.clearAll();
                refreshHolds();
              }}
            >
              Turn reminders back on now
            </BigButton>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing is snoozed right now.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Snoozing holds every kind of reminder at once ({SNOOZE_ALL === "all" ? "washer, dryer, air-dry, ironing and calendar" : "all types"}).
        </p>
      </Panel>
    </>
  );
}