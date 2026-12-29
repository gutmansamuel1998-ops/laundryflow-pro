import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { pickupStatus, summarizeCalendar } from "@/lib/calendarSchedule";
import { weeklySummary } from "@/lib/calendarReminders";

const asItems = (result) => (Array.isArray(result) ? result : result?.items || []);

const UNAVAILABLE = {
  kind: "unavailable",
  text: "We can't check your calendar right now. Open it to try again.",
};

const LOADING = { kind: "loading", text: "Checking your calendar…" };

// Read-only summary of this person's own saved laundry days for the Home card, plus whether a
// laundry pickup is due today or tomorrow.
// Access rules scope the records to the account; the signed-in id is part of the second query's
// key, so a different account can never be shown a previous account's cached summary.
export function useCalendarSummary() {
  const me = useQuery({
    queryKey: ["v1-calendar-user"],
    queryFn: () => base44.auth.me(),
    staleTime: 5 * 60 * 1000,
  });

  // Both answers come from one read, so the card and the pickup reminder can never disagree about
  // what is on the calendar.
  const schedules = useQuery({
    queryKey: ["v1-calendar-summary", me.data?.id],
    queryFn: async () => {
      const list = asItems(await base44.entities.LaundrySchedule.list("-date", 200));
      // One read answers every question Home asks, so the card, the pickup reminder, the week ahead
      // and the laundry-day decision can never disagree about what is on the calendar.
      return {
        summary: summarizeCalendar(list),
        hasEntries: list.length > 0,
        pickup: pickupStatus(list),
        week: weeklySummary(list),
      };
    },
    enabled: !!me.data?.id,
    // Re-read on every return to Home, so a day just added in the calendar counts at once.
    staleTime: 0,
  });

  // A failed read reports itself rather than claiming nothing is scheduled. The pickup is left
  // unknown in that case, so Home shows its usual state instead of inventing or dropping a reminder.
  if (me.isError || schedules.isError) {
    return { summary: UNAVAILABLE, hasEntries: false, pickup: null, week: null, failed: true };
  }
  if (!me.data || schedules.isLoading) {
    return { summary: LOADING, hasEntries: false, pickup: null, week: null, loading: true };
  }

  return {
    summary: schedules.data?.summary || LOADING,
    // Whether anything is on the calendar at all, so Home can let the calendar decide laundry day.
    hasEntries: !!schedules.data?.hasEntries,
    pickup: schedules.data?.pickup || null,
    // No week line is better than an invented one: the card simply shows its usual summary.
    week: schedules.data?.week || null,
    loading: false,
    failed: false,
  };
}