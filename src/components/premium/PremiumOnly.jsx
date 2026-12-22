import React from "react";
import AIPremiumLock from "@/components/premium/AIPremiumLock";
import PageHeader from "@/components/PageHeader";
import { usePremium } from "@/hooks/usePremium";

// Shows its children only to Premium members. The server checks again for every AI request; this just avoids
// offering a feature that would be refused. Pass pageTitle when locking a whole page, so there is a way back.
export default function PremiumOnly({ featureName, pageTitle = undefined, children }) {
  const { isPremium, isLoading } = usePremium();
  if (isLoading) {
    return (
      <p role="status" className="px-5 py-10 text-center text-sm text-muted-foreground">
        Checking your plan…
      </p>
    );
  }
  if (isPremium) return children;
  const lock = <AIPremiumLock featureName={featureName} />;
  if (!pageTitle) return lock;
  return (
    <div className="max-w-lg mx-auto px-5 pt-6">
      <PageHeader title={pageTitle} subtitle="Premium feature" fallback="/" />
      {lock}
    </div>
  );
}
