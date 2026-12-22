import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { summarizeCalendar } from "@/lib/calendarSchedule";

const asItems = (result) => (Array.isArray(result) ? result : result?.items || []);

const UNAVAILABLE = {
  kind: "unavailable",
  text: "We can't check your calendar right now. Open it to try again.",
};

const LOADING = { kind: "loading", text: "Checking your calendar…" };

// Read-only summary of this person's own saved laundry days for the Home card.
// Access rules scope the records to the account; the signed-in id is part of the second query's
// key, so a different account can never be shown a previous account's cached summary.
export function useCalendarSummary() {
  const me = useQuery({
    queryKey: ["v1-calendar-user"],
    queryFn: () => base44.auth.me(),
    staleTime: 5 * 60 * 1000,
  });

  const schedules = useQuery({
    queryKey: ["v1-calendar-summary", me.data?.id],
    queryFn: async () => {
      const items = asItems(await base44.entities.LaundrySchedule.list("-date", 200));
      return { summary: summarizeCalendar(items), hasEntries: items.length > 0 };
    },
    enabled: !!me.data?.id,
    // Re-read on every return to Home, so a day just added in the calendar counts at once.
    staleTime: 0,
  });

  if (me.isError || schedules.isError) return { summary: UNAVAILABLE, failed: true };
  if (!me.data || !schedules.data) return { summary: LOADING, loading: true };
  return { summary: schedules.data.summary, hasEntries: schedules.data.hasEntries };
}