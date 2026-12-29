import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";

const SUMMARY_KEY = ["v1-calendar-summary"];
const SCHEDULES_KEY = ["laundry-schedules"];

// Marks a laundry pickup as collected, so the reminder clears and stays cleared.
//
// The date written is the day the pickup was due, not the day the button was pressed: a recurring
// pickup is stored once and repeated forward, so recording which occurrence was collected is what
// lets next week's pickup still remind. A failure restores the card instead of hiding it, because a
// reminder that disappears on a failed save is worse than one that lingers.
export function useMarkPickupCollected() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ recordId, date }) =>
      base44.entities.LaundrySchedule.update(recordId, { pickup_collected_on: date }),

    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: SUMMARY_KEY });
      const previous = queryClient.getQueriesData({ queryKey: SUMMARY_KEY });
      queryClient.setQueriesData({ queryKey: SUMMARY_KEY }, (old) =>
        old && old.pickup ? { ...old, pickup: { kind: "none" } } : old
      );
      return { previous };
    },

    onError: (_error, _vars, context) => {
      (context?.previous || []).forEach(([key, data]) => queryClient.setQueryData(key, data));
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
      queryClient.invalidateQueries({ queryKey: SCHEDULES_KEY });
    },
  });
}