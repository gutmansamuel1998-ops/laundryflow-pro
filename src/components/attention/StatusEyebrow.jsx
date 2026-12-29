import React from "react";
import { Bell, CheckCircle2, Clock, Info } from "lucide-react";
import { cn } from "@/lib/utils";

// The colour language of the Home status card. Each state has a pale tint, an edge and a strong text colour (all in
// index.css, checked for contrast by themeContrast.test.js), PLUS a small icon and a short word, so the state is never
// shown by colour alone (WCAG 1.4.1). Nothing here moves or animates.
//
// Class names are written out in full on purpose: Tailwind only builds classes it can find as whole strings.
export const STATUS_PANEL = {
  none: "",
  needs: "border-status-needs-edge bg-status-needs",
  running: "border-status-running-edge bg-status-running",
  done: "border-status-done-edge bg-status-done",
  notice: "border-status-notice-edge bg-status-notice",
};

const STATUS_TEXT = {
  needs: "text-status-needs-strong",
  running: "text-status-running-strong",
  done: "text-status-done-strong",
  notice: "text-status-notice-strong",
};

const STATUS_ICON = { needs: Bell, running: Clock, done: CheckCircle2, notice: Info };

/** The classes that colour a Panel for a status ("" for none or unknown). */
export const statusPanelClass = (status) => STATUS_PANEL[status] || "";

/** A small icon and word at the top of a status card. Renders nothing for "none". */
export default function StatusEyebrow({ status, label, className = "" }) {
  const Icon = STATUS_ICON[status];
  if (!Icon || !label) return null;
  return (
    <p className={cn("flex items-center gap-2 text-sm font-semibold uppercase tracking-wide", STATUS_TEXT[status], className)}>
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" strokeWidth={2.25} />
      <span>{label}</span>
    </p>
  );
}
