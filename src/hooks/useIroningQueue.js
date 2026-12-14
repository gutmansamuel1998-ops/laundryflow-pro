import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { queueItems } from "@/lib/ironingQueue";

// One cache entry for every place that counts the ironing queue. Completing an item on the queue
// page invalidates this key, so Home can never show a count for an item that is already ironed.
export const IRONING_QUEUE_KEY = ["ironing-queue-items"];

const asItems = (result) => (Array.isArray(result) ? result : result?.items || []);

// Reads the signed-in person's own garments (the existing access rules scope every read to the
// creator) and applies the shared queue rule.
export function useIroningQueue() {
  const { user } = useAuth();
  // Keyed by account, so switching accounts can never show the previous person's cached count
  // while the new one loads. The server's access rules remain the real boundary.
  const account = user?.id || "signed-out";

  const query = useQuery({
    queryKey: [...IRONING_QUEUE_KEY, account],
    queryFn: () => base44.entities.ClothingItem.list(),
    // Always re-check when Home or the queue page is opened, so a finished item never lingers.
    staleTime: 0,
  });

  const all = asItems(query.data);

  return {
    all,
    queue: queueItems(all),
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}