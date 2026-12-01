import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

// Shared header for secondary screens: one labelled back control, then the page title.
//
// Back goes to the previous screen when there is real in-app history to return to, and to `fallback`
// when the page was opened from a link, a notification or a cold start.
export default function PageHeader({
  title,
  subtitle,
  icon = null,
  right = null,
  fallback = "/",
  compact = false,
  sticky = false,
  className = "",
}) {
  const navigate = useNavigate();

  const goBack = () => {
    const idx = typeof window !== "undefined" ? window.history.state?.idx : undefined;
    if (typeof idx === "number" && idx > 0) navigate(-1);
    else navigate(fallback);
  };

  return (
    <header
      className={cn(
        "flex items-start gap-3",
        sticky && "sticky top-0 z-10 safe-area-pt bg-background/80 px-4 py-3 backdrop-blur-xl border-b border-border/50",
        className
      )}
    >
      <button
        type="button"
        onClick={goBack}
        aria-label="Go back"
        className={cn(
          "shrink-0 inline-flex items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:bg-muted",
          compact ? "h-10 w-10" : "h-11 w-11"
        )}
      >
        <ArrowLeft aria-hidden="true" className={compact ? "h-4 w-4" : "h-5 w-5"} />
      </button>

      {icon ? <div className="shrink-0">{icon}</div> : null}

      <div className="min-w-0 flex-1">
        {title ? (
          <h1 className={cn("font-semibold tracking-tight", compact ? "text-lg leading-tight" : "text-2xl")}>{title}</h1>
        ) : null}
        {subtitle ? <p className={cn("text-muted-foreground", compact ? "text-xs" : "text-sm")}>{subtitle}</p> : null}
      </div>

      {right}
    </header>
  );
}