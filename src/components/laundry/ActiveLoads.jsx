import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { loadName, loadStatus } from "@/lib/loads";
import { BigButton, Panel } from "@/components/session/ui";

// Home's list of the loads in progress, the one that needs you first.
export default function ActiveLoads({ loads, now, onOpen, onStartAnother }) {
  return (
    <section aria-labelledby="loads-heading" className="space-y-3">
      <h2 id="loads-heading" className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Your Loads
      </h2>
      {loads.length > 0 && (
        <>
          <ul className="space-y-2">
            {loads.map((load) => (
              <li key={load.id}>
                <button type="button" onClick={() => onOpen(load.id)} className="block w-full text-left">
                  <Panel className="space-y-1">
                    <span className="block text-lg font-semibold">{loadName(load, loads)}</span>
                    <span className="block text-base text-muted-foreground">{loadStatus(load, now)}</span>
                  </Panel>
                </button>
              </li>
            ))}
          </ul>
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
