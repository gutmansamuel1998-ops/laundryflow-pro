import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import LoadBoard from "@/components/laundry/LoadBoard";
import { BigButton } from "@/components/session/ui";

// Home's view of the loads in progress, the one that needs you first.
export default function ActiveLoads({ loads, onOpen, onStartAnother }) {
  return (
    <section aria-labelledby="loads-heading" className="space-y-3">
      <h2 id="loads-heading" className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Your Loads
      </h2>
      {loads.length > 0 && (
        <>
          <LoadBoard loads={loads} onOpen={onOpen} />
          <BigButton variant="secondary" onClick={onStartAnother}>
            Start another load
          </BigButton>
        </>
      )}
      <Link
        to={createPageUrl("Loads")}
        className="block min-h-[48px] py-3 text-center text-base font-medium underline underline-offset-4"
      >
        Load history
      </Link>
    </section>
  );
}
