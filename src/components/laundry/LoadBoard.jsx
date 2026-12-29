import React from "react";
import { useNow } from "@/hooks/useNow";
import { getTimer, isTimedPhase, getPhase } from "@/lib/laundrySession";
import { loadName, loadTile } from "@/lib/loads";
import { loadLabel } from "@/lib/concurrentLoads";
import { cn } from "@/lib/utils";

// Every load in progress side by side, each with its own live countdown. It only reads the loads.
export default function LoadBoard({ loads, selectedId = null, onOpen }) {
  const current = Date.now();
  const running = loads.filter((l) => isTimedPhase(getPhase(l, current)));
  const nextEnd = running.map((l) => getTimer(l, current).endMs).sort((a, b) => a - b)[0];
  const now = useNow(running.length > 0, 1000, nextEnd);

  return (
    <ul aria-label="Your loads" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
      {loads.map((load) => {
        const tile = loadTile(load, now);
        const selected = load.id === selectedId;
        const type = loadName(load, loads);
        // With several loads, the heading is the same "Load A" / "Load B" the reminders use.
        const several = loads.length > 1;
        // How much of the estimate is left: a full bar at the start, empty when the time is up.
        const timer = getTimer(load, now); // null unless the load is washing or drying
        const left = timer ? Math.round(Math.min(1, Math.max(0, 1 - timer.progress)) * 100) : null;
        const name = several ? loadLabel(loads, load) : type;
        return (
          <li key={load.id} className="flex">
            <button
              type="button"
              onClick={() => onOpen(load.id)}
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full flex-col items-center gap-1 rounded-3xl border-2 bg-card p-3 text-center",
                selected ? "border-primary ring-4 ring-primary/30" : "border-border"
              )}
            >
              <span className="text-base font-semibold">{name}</span>
              {several && <span className="text-sm">{type}</span>}
              <span className="text-sm text-muted-foreground">{tile.place}</span>
              <span className="text-3xl font-bold tabular-nums">{tile.value}</span>
              <span className="text-sm text-muted-foreground">{tile.note}</span>
              {/* Hidden from screen readers: the time above already says it in words. */}
              {left !== null && (
                <span aria-hidden="true" className="mt-auto block h-3 w-full overflow-hidden rounded-full border-2 border-border bg-muted">
                  <span className="block h-full bg-primary" style={{ width: `${left}%` }} />
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
