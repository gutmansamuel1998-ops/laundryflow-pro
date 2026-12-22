import React from "react";
import AIPremiumLock from "@/components/premium/AIPremiumLock";
import { usePremium } from "@/hooks/usePremium";

// Shows its children only to Premium members. The server checks again for every AI request; this just avoids
// offering a feature that would be refused.
export default function PremiumOnly({ featureName, children }) {
  const { isPremium, isLoading } = usePremium();
  if (isLoading) {
    return (
      <p role="status" className="px-5 py-10 text-center text-sm text-muted-foreground">
        Checking your plan…
      </p>
    );
  }
  return isPremium ? children : <AIPremiumLock featureName={featureName} />;
}
