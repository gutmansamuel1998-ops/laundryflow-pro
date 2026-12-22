// Pure helpers for running several loads at once. No React, network or clock access.
import { formatSpokenDuration, getPhase, getTimer, isAirDry, phaseInfo } from "./laundrySession.js";

export const LOAD_TYPES = [
  { id: "mixed", label: "Mixed load", chip: "Mixed" },
  { id: "everyday_clothes", label: "Clothes", chip: "Clothes" },
  { id: "towels", label: "Towels", chip: "Towels" },
  { id: "bedding", label: "Bedding", chip: "Bedding" },
  { id: "delicates", label: "Delicates", chip: "Delicates" },
];

const WAITING_ON_YOU = ["wash_elapsed", "dry_elapsed", "put_away", "dryer_setup"];

const rank = (load, now) => {
  const phase = getPhase(load, now);
  if (WAITING_ON_YOU.includes(phase)) return [0, Date.parse(load.stage_start_time) || 0];
  if (phase === "wash_running" || phase === "dry_running") return [1, getTimer(load, now).endMs];
  return [2, 0];
};

// Active loads, the one that needs the person soonest first: waiting on them, then by timer end, then
// loads that were never started.
/** @param {any} loads @param {number} now @returns {any[]} */
export function sortByUrgency(loads, now) {
  return (loads || [])
    .filter((l) => l && l.status === "active")
    .map((load) => ({ load, key: rank(load, now) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1])
    .map((x) => x.load);
}

// "Towels", or "Towels 2" when more than one active load has the same type (numbered oldest first).
export function loadName(load, loads = []) {
  const type = LOAD_TYPES.find((t) => t.id === load.load_type) || LOAD_TYPES[0];
  const same = loads
    .filter((l) => (l.load_type || "mixed") === (load.load_type || "mixed"))
    .sort((a, b) => String(a.created_date || "").localeCompare(String(b.created_date || "")));
  const index = same.findIndex((l) => l.id === load.id);
  return same.length > 1 && index >= 0 ? `${type.label} ${index + 1}` : type.label;
}

export function loadStatus(load, now) {
  const phase = getPhase(load, now);
  if (phase === "ready") return "Not started";
  const { title } = phaseInfo(phase, { airDry: isAirDry(load) });
  if (phase !== "wash_running" && phase !== "dry_running") return title;
  const left = formatSpokenDuration(getTimer(load, now).remainingMs);
  return isAirDry(load) ? `${title}, check in about ${left}` : `${title}, about ${left} left`;
}
