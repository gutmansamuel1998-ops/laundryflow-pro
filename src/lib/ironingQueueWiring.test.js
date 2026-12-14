// Static checks that every surface keeps using the shared ironing-queue rule. These read source
// text, so an accidental return to the old "requires_ironing || needs_ironing_now" test — or to a
// completion write that clears the care characteristic — fails here instead of reaching a person.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const home = read("../pages/Home.jsx");
const queuePage = read("../pages/IroningQueue.jsx");
const dashboard = read("../pages/IroningDashboard.jsx");
const legacySection = read("../components/home/IroningQueueSection.jsx");
const card = read("../components/home/IroningQueueCard.jsx");
const hook = read("../hooks/useIroningQueue.js");
const rule = read("./ironingQueue.js");

test("the queue rule lives in exactly one module", () => {
  assert.match(rule, /needs_ironing_now === true/);
  // No surface keeps its own copy of the rule.
  for (const [name, source] of [
    ["IroningQueue page", queuePage],
    ["Ironing dashboard", dashboard],
    ["earlier Home section", legacySection],
    ["Home card", card],
  ]) {
    assert.doesNotMatch(source, /needs_ironing_now\s*\|\|/, `${name} still ORs the two flags`);
    assert.doesNotMatch(source, /requires_ironing\s*\|\|/, `${name} still ORs the two flags`);
    assert.doesNotMatch(source, /requires_ironing:\s*true/, `${name} still filters on the care flag`);
  }
});

test("every surface goes through the shared helpers", () => {
  assert.match(queuePage, /useIroningQueue\(\)/);
  assert.match(queuePage, /ironingDonePatch/);
  assert.match(dashboard, /useIroningQueue\(\)/);
  assert.match(legacySection, /useIroningQueue\(\)/);
  assert.match(legacySection, /ironingDonePatch/);
  assert.match(card, /useIroningQueue\(\)/);
  assert.match(hook, /queueItems\(all\)/);

  // Only the shared hook reads garments, so no surface can drift onto its own query or cache.
  for (const [name, source] of [
    ["IroningQueue page", queuePage],
    ["Ironing dashboard", dashboard],
    ["earlier Home section", legacySection],
    ["Home card", card],
  ]) {
    assert.doesNotMatch(source, /entities\.ClothingItem\.list/, `${name} runs its own garment query`);
  }
  assert.equal((hook.match(/entities\.ClothingItem\.list\(\)/g) || []).length, 1);
});

test("the queue is read per account, so switching accounts cannot show a stale count", () => {
  assert.match(hook, /user\?\.id/);
  assert.match(hook, /queryKey: \[\.\.\.IRONING_QUEUE_KEY, account\]/);
});

test("completing ironing only clears the task and records the date", () => {
  // The old Home section cleared requires_ironing, which erased a garment's care information.
  assert.doesNotMatch(legacySection, /requires_ironing:\s*false/);
  // No completion path writes the care flag at all (comments may still name it).
  assert.doesNotMatch(queuePage, /requires_ironing:\s/);
  assert.doesNotMatch(legacySection, /requires_ironing:\s/);
  assert.equal((queuePage.match(/ironingDonePatch\(\)/g) || []).length, 1);
});

test("V1 Home hides the ironing card while the feature stays intact for V2", () => {
  // Postponed to V2, so Home no longer renders it. The card component, the queue page, its route
  // and the shared rule all stay in place for when it returns.
  assert.doesNotMatch(home, /<IroningQueueCard/);
  assert.doesNotMatch(home, /IroningQueueCard/);
  assert.doesNotMatch(home, /ironing-queue-items/);

  const calendar = home.indexOf("<CalendarCard");
  const care = home.indexOf('label="Laundry Care Guide"');
  assert.ok(calendar > -1 && care > -1, "the calendar and the care guide are still on Home");
  assert.ok(calendar < care, "the care guide still follows the calendar");

  assert.match(card, /export default function IroningQueueCard/);
  assert.match(rule, /export function isInIroningQueue/);
});

test("the Home card navigates and never runs the ironing workflow", () => {
  assert.match(card, /to=\{createPageUrl\("IroningQueue"\)\}/);
  assert.doesNotMatch(card, /IroningTimerModal|useIroningTimer|onDone|entities\.ClothingItem/);
  assert.match(card, /min-h-\[44px\]/);
});

test("a failed read is reported instead of an empty queue", () => {
  const errorBranch = card.slice(card.indexOf("if (isError)"), card.indexOf("const text ="));
  assert.ok(errorBranch.length > 0, "the card has an error branch");
  assert.match(errorBranch, /couldn&apos;t check your ironing queue/);
  // The empty-queue wording is only reachable after the error branch has been returned from.
  assert.doesNotMatch(errorBranch, /ironingQueueStatus/);
  assert.ok(card.indexOf("if (isError)") < card.indexOf("ironingQueueStatus("));
  assert.match(card, /isLoading \?/);
});

test("the shared query is re-checked so a finished item cannot linger", () => {
  assert.match(hook, /staleTime: 0/);
  assert.match(queuePage, /invalidateQueries\(\{ queryKey: IRONING_QUEUE_KEY \}\)/);
  assert.match(legacySection, /invalidateQueries\(\{ queryKey: IRONING_QUEUE_KEY \}\)/);
});