import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { base44 } from "@/api/base44Client";
import { useOwnerKey } from "@/hooks/useOwnerKey";
import { plannedLoadsOn } from "@/lib/calendarSchedule";

// How many loads today's calendar day plans, offered as a starting suggestion on the session screen.
//
// Read-only and optional: it answers null whenever nothing is planned, and the session works exactly
// the same without it. The cache key carries the signed-in person, so a shared device or the native
// shell can never show the previous account's plan as today's suggestion. The calendar invalidates
// the "laundry-schedules" prefix, which still refreshes this entry.
export function useTodayPlannedLoads() {
  const owner = useOwnerKey();

  const query = useQuery({
    queryKey: ["laundry-schedules", owner],
    queryFn: () => base44.entities.LaundrySchedule.list("-date", 200),
    enabled: Boolean(owner),
    staleTime: 60000,
  });

  const todayKey = format(new Date(), "yyyy-MM-dd");

  return useMemo(() => {
    const list = Array.isArray(query.data) ? query.data : query.data?.items || [];
    return plannedLoadsOn(list, todayKey);
  }, [query.data, todayKey]);
}