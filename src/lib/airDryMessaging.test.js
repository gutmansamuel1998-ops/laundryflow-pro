// Static checks for the air-dry messaging patch (Phase 2A). The email copy and the screen wiring
// live in files that a browser test cannot execute, so these read the source text. They fail if a
// machine-dryer claim creeps back into an air-dry path, or if a channel loses a safety rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const emails = read("../../base44/functions/notifyLoadEvents/entry.ts");
const session = read("../pages/Session.jsx");
const timer = read("../components/session/SessionTimer.jsx");
const planner = read("./notificationPlan.js");
const engine = read("../components/notifications/SessionReminderEngine.jsx");

// ─── Automated email ──────────────────────────────────────────────────────────

test("the air-dry email is a check-in, chosen from the saved guidance", () => {
  assert.match(emails, /dry_guidance === 'hang_dry'/);
  assert.match(emails, /'Air-dry check-in — time to check your clothes'/);
  assert.match(emails, /Your air-dry check-in time has arrived/);
  assert.match(emails, /Check whether your clothes are dry/);
  assert.match(emails, /allow more drying time/);
});

test("the air-dry email never mentions a dryer or a finished machine", () => {
  const subject = emails.match(/'Air-dry check-in[^']*'/)[0];
  const body = emails.match(/`Hi \$\{firstName\}!\\n\\nYour air-dry check-in[^`]*`/)[0];
  assert.doesNotMatch(subject, /dryer|is done/i);
  assert.doesNotMatch(body, /dryer|fold|cycle is finished|is done/i);
  assert.match(body, /damp/); // it says the clothes may still be damp
});

test("machine-dryer emails keep their existing wording", () => {
  assert.match(emails, /✅ Dryer is done — fold now for best results!/);
  assert.match(emails, /Your drying cycle is finished\. Fold or hang your clothes soon/);
});

test("no email event was added and deduplication is unchanged", () => {
  // Three sends: wash complete, dry/air-dry, idle. Nothing new.
  assert.equal((emails.match(/integrations\.Core\.SendEmail/g) || []).length, 3);
  // The same per-load flag stops a second email for the same stage, air-dry included.
  assert.match(emails, /!load\.dry_complete_notified/);
  assert.match(emails, /Load\.update\(load\.id, \{ dry_complete_notified: true \}\)/);
});

test("the post-drying idle email stops calling an air-dried load a dryer load", () => {
  assert.match(emails, /finished air-drying but hasn't been put away/);
  assert.match(emails, /finished drying but hasn't been folded/);
  // The idle threshold list (and therefore its timing) is untouched.
  assert.match(emails, /dry_finished: 120/);
});

// ─── Laundry Session screen ───────────────────────────────────────────────────

test("the session screen follows the drying method", () => {
  assert.match(session, /isAirDry/);
  assert.match(session, /phaseInfo\(phase, \{ airDry: phase === "dryer_setup" \? airDry : airDrying \}\)/);
  assert.match(session, /nextAction\(phase, \{ airDry: airDrying \}\)/);
  assert.match(session, /Clothes dry already\?/);
  assert.match(session, /Still damp\?/);
  // Machine wording is still there for machine drying.
  assert.match(session, /Dryer finished early\?/);
  assert.match(session, /Dryer needs longer/);
});

test("the session keeps the same buttons and actions, with no new step", () => {
  assert.match(session, /actions\.confirmDryDone/);
  assert.match(session, /actions\.extend\(DEFAULTS\.extensionMinutes\)/);
  assert.match(session, /actions\.complete\(\)/);
  // Nothing marks clothes dry on its own.
  assert.doesNotMatch(session, /autoComplete|markDryAutomatically/);
});

test("Bubbles reads air-drying from the same saved record as the step guidance", () => {
  assert.match(session, /const airDrying = isAirDry\(load\)/);
  assert.match(session, /bubblesLine\(phase, timer, \{ airDry: phase === "dryer_setup" \? airDry : airDrying \}\)/);
});

test("the timer is labeled as a check-in when air-drying", () => {
  assert.match(timer, /airDry \? "Check-in timer" : "Dry timer"/);
  assert.match(timer, /Check whether your clothes are dry before you move on/);
  assert.match(timer, /Check that your machine has actually stopped/);
});

// ─── One definition of air-drying ────────────────────────────────────────────

test("air-drying has exactly one definition, shared by every surface", () => {
  assert.match(planner, /import \{[^}]*isAirDry[^}]*\} from "\.\/laundrySession\.js"/);
  assert.doesNotMatch(planner, /export function isAirDry/);
  assert.match(planner, /nudgeLine\(stage, k, \{ airDry \}\)/);
});

// ─── Notification safety ─────────────────────────────────────────────────────

test("the browser reminder engine keeps its preferences and dedup", () => {
  assert.match(engine, /prefs\.reminderLevel/);
  assert.match(engine, /prefs\.notificationsEnabled/);
  assert.match(engine, /readFired\(load\)/);
  assert.match(engine, /writeFired\(load/);
  // Only a running stage of an active load is timed, so completing or cancelling stops reminders.
  assert.match(engine, /load\.current_state === "washing" \|\| load\.current_state === "drying"/);
  // No second engine, and no new notification channel.
  assert.doesNotMatch(engine, /setInterval/);
});