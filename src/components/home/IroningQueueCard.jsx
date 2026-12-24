import React from "react";
import { Link } from "react-router-dom";
import { Shirt, ChevronRight } from "lucide-react";
import { createPageUrl } from "@/utils";
import { useIroningQueue } from "@/hooks/useIroningQueue";
import { ironingDigest } from "@/lib/ironingReminders";

// One card, one target: the whole card opens the existing Ironing Queue. There is no timer and no
// per-item control here, so Home can only report the queue, never change it. Loading, empty and
// failed reads each say something different — a failed read never claims the queue is empty.
export default function IroningQueueCard() {
  const { queue, isLoading, isError, refetch } = useIroningQueue();

  const heading = (
    <h2 id="ironing-card-heading" className="text-xl font-semibold">
      Ironing Queue
    </h2>
  );
  const icon = <Shirt className="h-6 w-6 shrink-0" aria-hidden="true" />;

  if (isError) {
    return (
      <section aria-labelledby="ironing-card-heading">
        <div className="flex min-h-[88px] flex-col gap-3 rounded-3xl border-2 border-border bg-card p-5">
          <div className="flex items-center gap-4">
            {icon}
            <div className="min-w-0 flex-1">
              {heading}
              <p className="mt-1 text-base text-muted-foreground">
                We couldn&apos;t check your ironing queue just now. Your garments are safe.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            className="min-h-[44px] w-full rounded-xl border-2 border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted"
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  // The digest says which garments are waiting, not only how many, so the card is actionable
  // without opening the queue. It uses the same rule and the same cache entry as the queue page.
  const digest = ironingDigest(queue);
  const text = isLoading ? "Checking your ironing queue…" : digest.text;
  const detail = isLoading ? "" : digest.detail;

  return (
    <section aria-labelledby="ironing-card-heading">
      <Link
        to={createPageUrl("IroningQueue")}
        className="flex min-h-[88px] items-center gap-4 rounded-3xl border-2 border-border bg-card p-5 transition-colors hover:bg-muted"
      >
        {icon}
        <div className="min-w-0 flex-1">
          {heading}
          <p role="status" aria-live="polite" className="mt-1 text-base text-muted-foreground">
            {text}
          </p>
          {/* Ordinary text, not a live region: the item names are context, not an announcement. */}
          {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
        </div>
        <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}