import React from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Moon } from "lucide-react";
import { createPageUrl } from "@/utils";
import PullToRefresh from "@/components/PullToRefresh";
import { useLaundrySession } from "@/hooks/useLaundrySession";
import { useHomeContext } from "@/hooks/useHomeContext";
import { useNow } from "@/hooks/useNow";
import { getPhase, getTimer, isAirDry } from "@/lib/laundrySession";
import { mostUrgentLoad } from "@/lib/concurrentLoads";
import { getAttention } from "@/lib/homeAttention";
import { morningStillDryingLine } from "@/lib/airDryTimes";
import AttentionCard from "@/components/home/AttentionCard";
import RunningLoadsCard from "@/components/home/RunningLoadsCard";
import CalendarCard from "@/components/home/CalendarCard";
import IroningQueueCard from "@/components/home/IroningQueueCard";
import { IRONING_QUEUE_KEY } from "@/hooks/useIroningQueue";
import CarePanel from "@/components/session/CarePanel";
import { useCalendarSummary } from "@/hooks/useCalendarSummary";
import { attentionDays } from "@/lib/calendarSchedule";
import ActiveLoads from "@/components/laundry/ActiveLoads";
import { useMarkPickupCollected } from "@/hooks/usePickupCollected";

// V1 Home: a single "Needs Your Attention" card built from the laundry session in progress and the
// Laundry Calendar. Starting and running laundry lives in the Laundry Session tab.
// The previous (feature-heavy) Home is preserved at /LegacyHome.
export default function Home() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { loads, isLoading, fetchFailed } = useLaundrySession();
  const context = useHomeContext();
  const {
    summary: calendarSummary,
    hasEntries,
    pickup,
    week: weekSummary,
    loading: calendarLoading,
    failed: calendarFailed,
  } = useCalendarSummary();
  const markPickupCollected = useMarkPickupCollected();

  // Two loads can be running at once, so the clock follows all of them. The attention card still
  // speaks about ONE load — the one that most deserves a mention — while the line below it answers
  // "how are both of them doing?".
  const timedEnds = loads
    .filter((l) => l.current_state === "washing" || l.current_state === "drying")
    .map((l) => getTimer(l, 0)?.endMs)
    .filter((ms) => Number.isFinite(ms));
  const anyTimed = timedEnds.length > 0;
  // A coarse tick: the remaining estimate stays useful without becoming a live countdown.
  const now = useNow(anyTimed, 30000, anyTimed ? Math.min(...timedEnds) : undefined);

  const load = mostUrgentLoad(loads, now);

  const attention = getAttention({
    sessionLoading: isLoading,
    sessionFailed: fetchFailed,
    load,
    phase: getPhase(load, now),
    timer: getTimer(load, now),
    contextLoading: context.completedLoading || !!calendarLoading,
    contextFailed: context.completedFailed || !!calendarFailed,
    // The calendar decides which day counts as laundry day as soon as it holds anything; the older
    // weekday preference only applies to an account with no calendar entries at all.
    preferredDays: attentionDays({
      hasEntries,
      scheduledToday: calendarSummary.kind === "today",
      preferredDays: [],
      todayIndex: new Date().getDay(),
    }),
    pickup,
    completedToday: context.completedToday,
    todayIndex: new Date().getDay(),
  });

  // Clothes that went on the rack before today and are still out. Only in the morning, and only
  // the calm reminder that overnight drying is normal — never a count of hours or a nudge. With two
  // loads running, it is whichever one is air-drying.
  const airDryLoad = loads.find((l) => isAirDry(l)) || null;
  const morningNote = morningStillDryingLine(airDryLoad, now);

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
    navigate(createPageUrl("Session") + (load ? `?load=${load.id}` : ""));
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

          {/* Two loads running at once: both, with their own time left. Shown only then. */}
          <RunningLoadsCard loads={loads} now={now} />

          {/* Plain text rather than a live region: nothing has changed, the clothes are simply
              still out, and that is worth saying once without interrupting. */}
          {morningNote && (
            <p className="flex items-start gap-2 rounded-2xl border-2 border-border bg-card px-4 py-3 text-sm text-muted-foreground">
              <Moon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{morningNote.detail}</span>
            </p>
          )}
        </section>

        <ActiveLoads
          loads={loads}
          onOpen={(id) => navigate(createPageUrl("Session") + `?load=${id}`)}
          onStartAnother={() => navigate(createPageUrl("Session") + "?new=1")}
        />

        <CalendarCard summary={calendarSummary} week={weekSummary} />

        {/* What is waiting to be ironed, named rather than counted. The whole card opens the queue,
            so nothing can be marked done by accident from Home. */}
        <IroningQueueCard />

        <CarePanel view="all" label="Laundry Care Guide" headingLevel={2} />
      </div>
    </>
  );
}