import React from "react";
import StatusEyebrow, { statusPanelClass } from "@/components/attention/StatusEyebrow";
import { BigButton, Panel } from "@/components/session/ui";
import { cn } from "@/lib/utils";

// Which colour, icon and short word each kind of card gets. Loading has none.
const STATUS = {
  action: ["needs", "Next step"],
  scheduled: ["needs", "Today"],
  running: ["running", "In progress"],
  completed: ["done", "All set"],
  clear: ["done", "All set"],
  unavailable: ["notice", "Heads up"],
};

// One attention card, never a feed. The text is announced politely so a screen reader hears the
// state change (e.g. a timer ending) without interrupting what the person is doing.
export default function AttentionCard({ attention, onAction }) {
  const { kind, title, detail, action } = attention;
  const prominent = kind === "action" || kind === "scheduled";

  const [status, statusLabel] = STATUS[kind] || [];

  return (
    <Panel className={cn("space-y-4", statusPanelClass(status))}>
      <StatusEyebrow status={status} label={statusLabel} />
      <div className="space-y-2">
        {/* Only the headline is a live region, so a ticking estimate never interrupts a reader. */}
        <p role="status" aria-live="polite" className="text-2xl font-semibold leading-snug">
          {title}
        </p>
        {detail && <p className="text-base text-muted-foreground">{detail}</p>}
      </div>
      {action && onAction && (
        <BigButton variant={prominent ? "primary" : "secondary"} onClick={onAction}>
          {action}
        </BigButton>
      )}
    </Panel>
  );
}