import React from "react";

// The same spinner the app already shows while it checks sign-in, reused for pages that load on demand.
export default function PageLoading({ label = "Loading" }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div
        role="status"
        aria-label={label}
        className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin"
      />
    </div>
  );
}