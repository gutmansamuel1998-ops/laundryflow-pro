import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { base44 } from "@/api/base44Client";
import { plannedLoadsOn } from "@/lib/calendarSchedule";

// How many loads today's calendar day plans, offered as a starting suggestion on the session screen.
//
// Read-only and optional: it answers null whenever nothing is planned, and the session works exactly
// the same without it. It shares the calendar's query key, so opening the calendar and then the
// session costs one read rather than two.
export function useTodayPlannedLoads() {
  const query = useQuery({
    queryKey: ["laundry-schedules"],
    queryFn: () => base44.entities.LaundrySchedule.list("-date", 200),
    staleTime: 60000,
  });

  const todayKey = format(new Date(), "yyyy-MM-dd");

  return useMemo(() => {
    const list = Array.isArray(query.data) ? query.data : query.data?.items || [];
    return plannedLoadsOn(list, todayKey);
  }, [query.data, todayKey]);
}