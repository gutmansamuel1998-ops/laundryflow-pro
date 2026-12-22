import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { runPremiumAi } from "@/lib/premiumAi";
import { usePremium } from "@/hooks/usePremium";

/**
 * Fetches an AI-powered load recommendation based on the user's
 * environmental anchors and recent laundry history.
 *
 * Returns: { recommendation, isLoading }
 * recommendation shape: { load_type, wash_temp, dry_method, wash_minutes, dry_minutes, reason }
 */
export function useLoadRecommendation() {
  const [recommendation, setRecommendation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const { isPremium } = usePremium();

  useEffect(() => {
    // AI suggestion only for premium users
    if (isPremium === null) return; // still loading premium status
    if (!isPremium) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    async function fetch() {
      try {
        const [user, recentLoads] = await Promise.all([
          base44.auth.me().catch(() => null),
          base44.entities.Load.list("-created_date", 10).catch(() => []),
        ]);

        const anchors = user?.environmental_anchors || [];
        const history = recentLoads.map(l => ({
          type: l.load_type,
          state: l.current_state,
          date: l.created_date,
        }));

        const result = await runPremiumAi("loadRecommendation", { anchors, history, today: new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) });

        if (!cancelled) setRecommendation(result);
      } catch (_) {
        // silently fail — the feature is additive
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    fetch();
    return () => { cancelled = true; };
  }, [isPremium]);

  return { recommendation, isLoading };
}