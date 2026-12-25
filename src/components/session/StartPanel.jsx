import React, { useEffect, useState } from "react";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { usePrefs, setPrefs } from "@/lib/sessionPrefs";
import { useTodayPlannedLoads } from "@/hooks/useTodayPlannedLoads";
import LoadCountField from "@/components/laundry/LoadCountField";
import { BigButton, Chip, MinutesStepper } from "@/components/session/ui";

// Step 1: the user starts their washer, sets the estimated wash time, and we start counting.
//
// "How many loads today?" is offered here, not required: it can be answered in one tap, changed, or
// left blank, and starting the washer never waits for it. A number already planned on today's
// calendar is offered as a starting point, which is the only link between the two — the session
// works exactly the same with no calendar at all.
export default function StartPanel({ onStarted }) {
  const prefs = usePrefs();
  const { actions, pending } = useLaundrySession();
  const [minutes, setMinutes] = useState(prefs.defaultWashMinutes);
  const [failed, setFailed] = useState(false);

  const fromCalendar = useTodayPlannedLoads();
  const [plannedLoads, setPlannedLoads] = useState(null);
  // Once the person has answered for themselves, the calendar stops suggesting: their answer wins.
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    if (answered || !fromCalendar) return;
    setPlannedLoads(fromCalendar);
  }, [fromCalendar, answered]);

  const chooseLoads = (next) => {
    setAnswered(true);
    setPlannedLoads(next);
  };

  const start = async () => {
    setFailed(false);
    try {
      await actions.startWash(minutes, plannedLoads ? { planned_loads: plannedLoads } : undefined);
      setPrefs({ defaultWashMinutes: minutes });
      if (onStarted) onStarted();
    } catch {
      setFailed(true);
    }
  };

  const fromCalendarHint =
    fromCalendar && plannedLoads === fromCalendar
      ? "From your calendar. Change it or clear it if today turned out differently."
      : "Optional. Skip it if you'd rather decide as you go.";

  return (
    <div className="space-y-5">
      <p className="text-base">
        Put your clothes in the washer and start it. Then set about how long the cycle takes and tap the button so we can
        start counting.
      </p>

      <MinutesStepper
        id="wash-minutes"
        label="Wash cycle length"
        value={minutes}
        onChange={setMinutes}
        min={5}
        max={240}
        hint="An estimate is fine. You can add more time later."
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Common wash lengths">
        {[30, 45, 60].map((m) => (
          <Chip key={m} pressed={minutes === m} onClick={() => setMinutes(m)}>
            {m} min
          </Chip>
        ))}
      </div>

      <LoadCountField
        id="planned-loads"
        label="How many loads today? (optional)"
        value={plannedLoads}
        onChange={chooseLoads}
        hint={fromCalendarHint}
      />

      {failed && (
        <p role="alert" className="rounded-2xl border-2 border-destructive p-3 text-base">
          Something went wrong starting your timer. Check your connection and try again.
        </p>
      )}

      <BigButton onClick={start} disabled={pending}>
        {pending ? "Starting…" : "I started my washer"}
      </BigButton>
    </div>
  );
}