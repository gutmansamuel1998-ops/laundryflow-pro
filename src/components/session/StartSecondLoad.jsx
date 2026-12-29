import React, { useState } from "react";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { usePrefs } from "@/lib/sessionPrefs";
import { canStartIn, nextLoadLabel } from "@/lib/concurrentLoads";
import { BigButton, MinutesStepper } from "@/components/session/ui";

// Starting a SECOND load while the first one is still running — the usual case being clothes already
// in the dryer while the washer is free again.
//
// It is always optional and never suggested in a way that implies anyone should hurry: the washer
// being free is a fact, not an instruction. It hides itself the moment the washer is busy, so two
// loads can never both claim the same machine.
export default function StartSecondLoad() {
  const prefs = usePrefs();
  const { actions, pending, loads } = useLaundrySession();
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState(prefs.defaultWashMinutes);
  const [failed, setFailed] = useState(false);

  const free = canStartIn(loads, "washer");
  if (!free.ok) return null;

  const letter = nextLoadLabel(loads);
  const name = letter ? `Load ${letter}` : "another load";

  const start = async () => {
    setFailed(false);
    try {
      await actions.startAnotherLoad(minutes);
      setOpen(false);
    } catch {
      setFailed(true);
    }
  };

  if (!open) {
    return (
      <BigButton variant="secondary" aria-expanded={false} onClick={() => setOpen(true)}>
        Washer free? Start {name}
      </BigButton>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border-2 border-border p-4">
      <div>
        <h2 className="text-lg font-semibold">Start {name} in the washer</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Both loads will then show side by side, each with its own time left. Nothing about the load
          already running changes.
        </p>
      </div>

      <MinutesStepper
        id="second-wash-minutes"
        label="Wash cycle length"
        value={minutes}
        onChange={setMinutes}
        min={5}
        max={240}
        hint="An estimate is fine. You can add more time later."
      />

      {failed && (
        <p role="alert" className="rounded-2xl border-2 border-destructive p-3 text-base">
          That didn't save. Check your connection and try again.
        </p>
      )}

      <BigButton disabled={pending} onClick={start}>
        {pending ? "Starting…" : `I started ${name} in the washer`}
      </BigButton>
      <BigButton variant="ghost" onClick={() => setOpen(false)}>
        Not now
      </BigButton>
    </div>
  );
}