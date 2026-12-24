import React from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { createPageUrl } from "@/utils";
import PullToRefresh from "@/components/PullToRefresh";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useHomeContext } from "@/hooks/useHomeContext";
import { useNow } from "@/hooks/useNow";
import { getPhase, getTimer, isTimedPhase } from "@/lib/laundrySession";
import { getAttention } from "@/lib/homeAttention";
import AttentionCard from "@/components/home/AttentionCard";
import CalendarCard from "@/components/home/CalendarCard";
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
  const { summary: calendarSummary, pickup } = useCalendarSummary();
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
        </section>

        <CalendarCard summary={calendarSummary} />

        <CarePanel view="all" label="Laundry Care Guide" />
      </div>
    </>
  );
}