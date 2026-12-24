import React from "react";
import { CalendarClock } from "lucide-react";
import { BigButton, Panel } from "@/components/session/ui";

// One attention card, never a feed. The text is announced politely so a screen reader hears the
// state change (e.g. a timer ending) without interrupting what the person is doing.
export default function AttentionCard({ attention, onAction }) {
  const { kind, title, detail, action, pickupWhen } = attention;
  const prominent = kind === "action" || kind === "scheduled" || kind === "pickup_today";

  return (
    <Panel className={prominent ? "space-y-4 border-primary" : "space-y-4"}>
      <div className="space-y-2">
        {/* Only the headline is a live region, so a ticking estimate never interrupts a reader. */}
        <p role="status" aria-live="polite" className="text-2xl font-semibold leading-snug">
          {title}
        </p>
        {detail && <p className="text-base text-muted-foreground">{detail}</p>}

        {/* The pickup's own date and time, so the answer is on the card instead of behind a tap.
            It is ordinary text, not a live region, so it is read once with the rest of the card. */}
        {pickupWhen && (
          <p className="flex items-start gap-2 rounded-xl bg-secondary px-3 py-2 text-sm font-medium">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="text-muted-foreground">Pickup </span>
              {pickupWhen}
            </span>
          </p>
        )}
      </div>
      {action && onAction && (
        <BigButton variant={prominent ? "primary" : "secondary"} onClick={onAction}>
          {action}
        </BigButton>
      )}
    </Panel>
  );
}