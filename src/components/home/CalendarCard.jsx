import React from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight } from "lucide-react";
import { createPageUrl } from "@/utils";

// One card, one target: the whole card opens the existing Laundry Calendar. No nested controls and
// no scheduling here, so nothing on Home can disagree with the calendar itself.
export default function CalendarCard({ summary, week }) {
  const text = summary?.text || "Checking your calendar…";
  const weekText = typeof week === "string" ? week : week?.text;
  // An empty week ("Nothing scheduled in the next 7 days.") would only repeat the summary line, so
  // it is left out rather than said twice.
  const showWeek = !!weekText && !(summary?.kind === "empty" && /^Nothing scheduled/.test(weekText));

  return (
    <section aria-labelledby="calendar-card-heading">
      <Link
        to={createPageUrl("LaundryCalendar")}
        className="flex min-h-[88px] items-center gap-4 rounded-3xl border-2 border-border bg-card p-5 transition-colors hover:bg-muted"
      >
        <CalendarDays className="h-6 w-6 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="calendar-card-heading" className="text-xl font-semibold">
            Laundry Calendar
          </h2>
          <p role="status" aria-live="polite" className="mt-1 text-base text-muted-foreground">
            {text}
          </p>
          {/* Ordinary text, not a live region: the week ahead is context, not an announcement. */}
          {showWeek && <p className="mt-1 text-sm text-muted-foreground">{weekText}</p>}
        </div>
        <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}