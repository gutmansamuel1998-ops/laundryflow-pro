import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { formatSpokenDuration } from "@/lib/laundrySession";
import { rowDetailText, timedRows } from "@/lib/concurrentLoads";

// Home's one-line answer to "how are both of my loads doing?" — shown only while two loads are
// actually running, so the ordinary single-load Home is untouched.
//
// It is plain text, not a live region, and it uses whole minutes: Home refreshes on a coarse tick,
// and a ticking clock here would compete with the one calm card above it.
export default function RunningLoadsCard({ loads, now }) {
  const rows = timedRows(loads, now);
  if (rows.length < 2) return null;

  return (
    <Link
      to={createPageUrl("Session")}
      className="block rounded-2xl border-2 border-border bg-card p-4 hover:border-primary/60"
    >
      <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Both loads right now</p>
      <ul className="mt-2 space-y-1">
        {rows.map((row) => (
          <li key={row.id} className="flex items-baseline justify-between gap-3 text-base">
            <span>
              {row.label}
              <span className="text-muted-foreground"> · {row.placeLabel || rowDetailText(row)}</span>
            </span>
            <span className="text-right">
              {row.elapsed
                ? row.airDry
                  ? "Check-in time"
                  : "Time's up"
                : `about ${formatSpokenDuration(row.remainingMs)} left`}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted-foreground">Open the session to see both timers.</p>
    </Link>
  );
}