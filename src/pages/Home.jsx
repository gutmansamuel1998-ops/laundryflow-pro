import React from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Moon } from "lucide-react";
import { createPageUrl } from "@/utils";
import PullToRefresh from "@/components/PullToRefresh";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useHomeContext } from "@/hooks/useHomeContext";
import { useNow } from "@/hooks/useNow";
import { getPhase, getTimer, isTimedPhase } from "@/lib/laundrySession";
import { getAttention } from "@/lib/homeAttention";
import { morningStillDryingLine } from "@/lib/airDryTimes";
import AttentionCard from "@/components/home/AttentionCard";
import CalendarCard from "@/components/home/CalendarCard";
import IroningQueueCard from "@/components/home/IroningQueueCard";
import { IRONING_QUEUE_KEY } from "@/hooks/useIroningQueue";
import CarePanel from "@/components/session/CarePanel";
import { useCalendarSummary } from "@/hooks/useCalendarSummary";
import { useMarkPickupCollected } from "@/hooks/usePickupCollected";

// V1 Home: a single "Needs Your Attention" card built from the existing laundry session and
// laundry-day preferences. Starting and running laundry lives in the Laundry Session tab.
// The previous (feature-heavy) Home is preserved at /LegacyHome.
export default function Home() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { load, isLoading, fetchFailed } = useLaundrySession();
  const context = useHomeContext();
  const { summary: calendarSummary, pickup, week: weekSummary } = useCalendarSummary();
  const markPickupCollected = useMarkPickupCollected();

  const timedStage = !!load && isTimedPhase(getPhase(load, 0));
  const endMs = timedStage ? getTimer(load, 0)?.endMs : undefined;
  // A coarse tick: the remaining estimate stays useful without becoming a live countdown.
  const now = useNow(timedStage, 30000, endMs);

  const attention = getAttention({
    sessionLoading: isLoading,
    sessionFailed: fetchFailed,
    load,
    phase: getPhase(load, now),
    timer: getTimer(load, now),
    contextLoading: context.daysLoading || context.completedLoading,
    contextFailed: context.daysFailed || context.completedFailed,
    preferredDays: context.preferredDays,
    pickup,
    completedToday: context.completedToday,
    todayIndex: new Date().getDay(),
  });

  // Clothes that went on the rack before today and are still out. Only in the morning, and only
  // the calm reminder that overnight drying is normal — never a count of hours or a nudge.
  const morningNote = morningStillDryingLine(load, now);

  // The card's one button does whatever its state calls for: finish the laundry, clear the pickup,
  // or open the calendar to look at the day it is reminding about.
  const handleAttentionAction = () => {
    if (attention.kind === "pickup_today") {
      markPickupCollected.mutate({ recordId: attention.pickupId, date: attention.pickupDate });
      return;
    }
    if (attention.kind === "pickup_tomorrow") {
      navigate(createPageUrl("LaundryCalendar"));
      return;
    }
    navigate(createPageUrl("Session"));
  };

  return (
    <>
      <PullToRefresh
        onRefresh={() =>
          Promise.all([
            queryClient.invalidateQueries({ queryKey: ["v1-session"] }),
            queryClient.invalidateQueries({ queryKey: ["v1-laundry-days"] }),
            queryClient.invalidateQueries({ queryKey: ["v1-completed-today"] }),
            queryClient.invalidateQueries({ queryKey: ["v1-calendar-summary"] }),
            // The same cache entry the queue page writes to, so a pull can never leave a stale
            // count on Home after something was ironed elsewhere.
            queryClient.invalidateQueries({ queryKey: IRONING_QUEUE_KEY }),
          ])
        }
      />
      <div className="mx-auto max-w-lg space-y-5 px-5 pb-32 pt-10">
        <header>
          <h1 className="text-3xl font-semibold">Your Laundry</h1>
        </header>

        <section aria-labelledby="attention-heading" className="space-y-3">
          <h2 id="attention-heading" className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Needs Your Attention
          </h2>
          <AttentionCard attention={attention} onAction={handleAttentionAction} />

          {/* Plain text rather than a live region: nothing has changed, the clothes are simply
              still out, and that is worth saying once without interrupting. */}
          {morningNote && (
            <p className="flex items-start gap-2 rounded-2xl border-2 border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <Moon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{morningNote.detail}</span>
            </p>
          )}
        </section>

        <CalendarCard summary={calendarSummary} week={weekSummary} />

        {/* What is waiting to be ironed, named rather than counted. The whole card opens the queue,
            so nothing can be marked done by accident from Home. */}
        <IroningQueueCard />

        <CarePanel view="all" label="Laundry Care Guide" />
      </div>
    </>
  );
}