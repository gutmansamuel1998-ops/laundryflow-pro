import React, { useState } from "react";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { usePrefs, setPrefs } from "@/lib/sessionPrefs";
import { LOAD_TYPES } from "@/lib/loads";
import { BigButton, Chip, MinutesStepper } from "@/components/session/ui";

// Step 1: the user starts their washer, sets the estimated wash time, and we start counting.
export default function StartPanel({ loadId = null, isNew = false, onStarted }) {
  const prefs = usePrefs();
  const { actions, pending } = useLaundrySession({ loadId, isNew });
  const [loadType, setLoadType] = useState("mixed");
  const [minutes, setMinutes] = useState(prefs.defaultWashMinutes);
  const [failed, setFailed] = useState(false);

  const start = async () => {
    setFailed(false);
    try {
      const saved = await actions.startWash(minutes, loadType);
      setPrefs({ defaultWashMinutes: minutes });
      if (onStarted) onStarted(saved);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="space-y-5">
      <p className="text-base">
        Put your clothes in the washer and start it. Then set about how long the cycle takes and tap the button so we can
        start counting.
      </p>

      <div className="flex flex-wrap gap-2" role="group" aria-label="What's in this load?">
        {LOAD_TYPES.map((t) => (
          <Chip key={t.id} pressed={loadType === t.id} onClick={() => setLoadType(t.id)}>
            {t.chip}
          </Chip>
        ))}
      </div>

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
