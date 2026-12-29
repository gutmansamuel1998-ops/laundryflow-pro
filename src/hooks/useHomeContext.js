import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

const COMPLETED_TODAY_KEY = ["v1-completed-today"];

// Local start of today, sent to the server so "completed today" follows this person's day.
function startOfTodayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

const asItems = (result) => (Array.isArray(result) ? result : result?.items || []);

// Read-only context for Home: whether the signed-in person already
// finished laundry today. The read is scoped to the account by the existing access rules.
export function useHomeContext() {
  const completed = useQuery({
    queryKey: COMPLETED_TODAY_KEY,
    queryFn: async () => {
      const result = await base44.entities.Load.filter(
        { status: "completed", completed_at: { $gte: startOfTodayIso() } },
        "-completed_at",
        1
      );
      return asItems(result).length > 0;
    },
    // Always re-check on returning to Home, so finishing laundry elsewhere clears the prompt at once.
    staleTime: 0,
  });

  return {
    completedToday: completed.data === true,
    completedLoading: completed.isLoading,
    completedFailed: completed.isError,
  };
}