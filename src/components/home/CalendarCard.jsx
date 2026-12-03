import React from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight } from "lucide-react";
import { createPageUrl } from "@/utils";

// One card, one target: the whole card opens the existing Laundry Calendar. No nested controls and
// no scheduling here, so nothing on Home can disagree with the calendar itself.
export default function CalendarCard({ summary }) {
  const text = summary?.text || "Checking your calendar…";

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
        </div>
        <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}