import React from "react";
import { cn } from "@/lib/utils";
import { formatSpokenDuration } from "@/lib/laundrySession";
import { bothLoadsSentence, loadRows, rowDetailText, rowTimeText, waitNote } from "@/lib/concurrentLoads";

// "Both loads right now": every active load with its own countdown, side by side, so a person running
// one load in the washer and another in the dryer can see both without switching between screens.
//
// Design rules this keeps:
// - Nothing here changes the laundry. A row is only a way to choose which load the rest of the screen
//   works on; the confirmation buttons below are still the only way a stage moves forward.
// - The countdown digits are hidden from screen readers (they would be re-announced every second);
//   each row carries a plain sentence instead, and the panel is never a live region.
// - A timer is labeled as an estimate, exactly as the main timer is.
export default function ConcurrentLoads({ loads, focusedId, now, onSelect }) {
  const rows = loadRows(loads, now);
  // With one load there is nothing to compare: the ordinary single-load screen says everything.
  if (rows.length < 2) return null;

  const note = waitNote(loads, rows.find((r) => r.id === focusedId)?.load, now);
  const summary = bothLoadsSentence(rows);

  return (
    <section aria-labelledby="both-loads-heading" className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="both-loads-heading" className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Both loads right now
        </h2>
        <p className="text-xs text-muted-foreground">Tap a load to work on it</p>
      </div>

      <ul className="space-y-2">
        {rows.map((row) => {
          const isFocused = row.id === focusedId;
          const detail = rowDetailText(row);
          const time = rowTimeText(row);
          return (
            <li key={row.id}>
              <button
                type="button"
                aria-current={isFocused ? "true" : undefined}
                onClick={() => onSelect(row.id)}
                className={cn(
                  "w-full rounded-2xl border-2 p-4 text-left",
                  isFocused ? "border-primary bg-secondary" : "border-border bg-card hover:border-primary/60",
                  row.needsAttention && !isFocused && "border-dashed"
                )}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-base font-semibold">
                    {row.label}
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      {row.placeLabel || detail}
                    </span>
                  </p>
                  <p className="text-2xl font-semibold tabular-nums" aria-hidden="true">
                    {time || "—"}
                  </p>
                </div>

                <p className="mt-1 text-sm text-muted-foreground">
                  {detail}
                  {row.timer && !row.elapsed ? " · estimate" : ""}
                  {isFocused ? " · showing below" : ""}
                </p>

                {/* The sentence a screen reader reads for this row, without the ticking digits. */}
                <span className="sr-only">
                  {row.label}, {row.placeLabel ? `${row.placeLabel}, ` : ""}
                  {row.timer
                    ? row.elapsed
                      ? row.airDry
                        ? "check-in time reached"
                        : "estimated time is up"
                      : `about ${formatSpokenDuration(row.remainingMs)} left`
                    : detail}
                  {isFocused ? ". Showing on this screen." : ""}
                </span>

                {row.timer && (
                  <div
                    role="progressbar"
                    aria-label={`${row.label} progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(row.timer.progress * 100)}
                    className="mt-2 h-2 overflow-hidden rounded-full border border-border bg-muted"
                  >
                    <div className="h-full bg-primary" style={{ width: `${Math.round(row.timer.progress * 100)}%` }} />
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {summary && <p className="sr-only">{summary}</p>}

      {/* The clothes are out of the washer but the dryer is still busy with the other load. */}
      {note && (
        <p role="status" className="rounded-2xl border-2 border-border p-4 text-base">
          {note}
        </p>
      )}
    </section>
  );
}