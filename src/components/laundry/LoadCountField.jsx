import React from "react";
import { Minus, Plus } from "lucide-react";
import { MAX_PLANNED_LOADS, parseLoadCount } from "@/lib/loadPlan";

// "How many loads?" — one optional stepper, used by both the Laundry Calendar (when a day is planned)
// and the Laundry Session (when the washer is actually started).
//
// Blank is a real answer: it is shown as "Not set" and never as zero, so nobody is told they planned
// no laundry. Pressing "−" below one clears the answer, which is the same as never having answered.
export default function LoadCountField({
  id,
  label = "How many loads?",
  value = null,
  onChange,
  hint,
  max = MAX_PLANNED_LOADS,
  className = "",
}) {
  const count = parseLoadCount(value);
  const set = (next) => onChange(parseLoadCount(next));

  return (
    <div className={className}>
      <p id={`${id}-label`} className="mb-1.5 text-xs text-muted-foreground">
        {label}
      </p>
      <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => set((count ?? 1) - 1)}
          disabled={count === null}
          aria-label="One fewer load"
          className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-border disabled:opacity-40"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <output
          id={id}
          aria-live="polite"
          className="min-w-[6.5rem] rounded-xl bg-secondary px-3 py-2.5 text-center text-sm font-medium tabular-nums"
        >
          {count === null ? "Not set" : `${count} ${count === 1 ? "load" : "loads"}`}
        </output>
        <button
          type="button"
          onClick={() => set((count ?? 0) + 1)}
          disabled={count !== null && count >= max}
          aria-label="One more load"
          className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-border disabled:opacity-40"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        {count !== null && (
          <button
            type="button"
            onClick={() => set(null)}
            className="min-h-[44px] px-1 text-xs underline underline-offset-2 text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>
      {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}