// Air-drying: how long a fabric realistically takes, and the morning line that says clothes are
// still on the rack.
//
// These are estimates offered as a starting point, never a promise: the app never says clothes are
// dry, because only a person touching them can know that. The numbers exist so the check-in timer
// starts somewhere sensible instead of at one generic default for everything.
import { MINUTE, getTimer, isAirDry } from "./laundrySession.js";

// Hours on a rack or a line, in ordinary indoor conditions (roughly 20°C, some airflow).
export const FABRIC_DRY_HOURS = {
  synthetics: 2,
  delicates: 2,
  cotton: 3,
  mixed: 3,
  denim: 5,
  towels: 5,
  bedding: 5,
  wool: 6,
};

export const FABRIC_OPTIONS = [
  { value: "cotton", label: "Cotton", hint: "T-shirts, shirts, light cotton" },
  { value: "synthetics", label: "Synthetics", hint: "Sportswear, polyester blends" },
  { value: "delicates", label: "Delicates", hint: "Silk, fine knits, lingerie" },
  { value: "denim", label: "Denim", hint: "Jeans and heavy cotton" },
  { value: "towels", label: "Towels", hint: "Towels and bathrobes" },
  { value: "bedding", label: "Bedding", hint: "Sheets and duvet covers" },
  { value: "wool", label: "Wool", hint: "Sweaters and wool knits" },
  { value: "mixed", label: "Mixed load", hint: "A bit of everything" },
];

export const DEFAULT_FABRIC = "mixed";

export function fabricLabel(fabric) {
  const found = FABRIC_OPTIONS.find((f) => f.value === fabric);
  return found ? found.label : "Mixed load";
}

// The check-in length for a fabric, in minutes. An unknown fabric falls back to the mixed load, so a
// record written by an older version still gets a sensible timer.
export function fabricDryMinutes(fabric) {
  const hours = FABRIC_DRY_HOURS[fabric] ?? FABRIC_DRY_HOURS[DEFAULT_FABRIC];
  return Math.round(hours * 60);
}

export function fabricDryHint(fabric) {
  const hours = FABRIC_DRY_HOURS[fabric] ?? FABRIC_DRY_HOURS[DEFAULT_FABRIC];
  return `${fabricLabel(fabric)} usually takes about ${hours} hour${hours === 1 ? "" : "s"} to air-dry indoors. Adjust it if your room is warm or humid.`;
}

// ─── The morning line ────────────────────────────────────────────────────────

// Morning runs from 05:00 to 11:59 in the person's own time zone.
const MORNING_START_HOUR = 5;
const MORNING_END_HOUR = 12;

function startOfLocalDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

// A calm line for the first part of the day when clothes went on the rack before today and are still
// drying. Null at any other time, or when there is nothing air-drying.
//
// It deliberately does not count hours or say "almost dry": overnight air-drying is normal, and the
// person only needs to know the clothes are still out.
export function morningStillDryingLine(load, nowMs) {
  if (!isAirDry(load)) return null;
  const hour = new Date(nowMs).getHours();
  if (hour < MORNING_START_HOUR || hour >= MORNING_END_HOUR) return null;

  const timer = getTimer(load, nowMs);
  if (!timer) return null;
  // Only clothes that were already drying when the day began: a load started at 9 AM is not
  // "still drying" from last night.
  if (timer.startMs >= startOfLocalDay(nowMs)) return null;

  const fabric = load.dry_fabric;
  const detail = fabric
    ? `${fabricLabel(fabric)} can take a while overnight. Check whenever you're up — no rush.`
    : "Overnight air-drying is normal. Check whenever you're up — no rush.";

  return {
    kind: "still_drying",
    title: "Your clothes are still air-drying.",
    detail,
    // How long the clothes have been out, for the person's own context, in whole hours.
    hoursOut: Math.max(1, Math.floor((nowMs - timer.startMs) / (60 * MINUTE))),
  };
}