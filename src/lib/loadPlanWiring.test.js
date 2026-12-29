// Static checks that the optional load count stays optional everywhere it appears. These read source
// text, so a future edit that makes the number required — or that starts storing "0" for a person who
// simply did not answer — fails here instead of reaching someone as "you planned no laundry".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const drawer = read("../components/calendar/DayScheduleDrawer.jsx");
const startPanel = read("../components/session/StartPanel.jsx");
const calendarPage = read("../pages/LaundryCalendar.jsx");
const sessionPage = read("../pages/Session.jsx");
const plan = read("./loadPlan.js");

test("the calendar never blocks saving a day on the load count", () => {
  // The only required field in the add form is still the load types.
  assert.match(drawer, /if \(loadTypes\.length === 0\)/);
  assert.doesNotMatch(drawer, /loadCount\s*===\s*null\s*\)\s*\{\s*setSaveError/);
  // An unanswered count is left off the record entirely rather than written as a zero.
  assert.match(drawer, /\.\.\.\(loadCount \? \{ load_count: loadCount \} : \{\}\)/);
});

test("the session starts the same washer with or without an answer", () => {
  assert.match(startPanel, /startWash\(minutes, \{\s*\.\.\.\(plannedLoads \? \{ planned_loads: plannedLoads \} : \{\}\),\s*load_type: loadType,/);
  // The calendar only ever suggests a number; the person's own answer wins.
  assert.match(startPanel, /if \(answered \|\| !fromCalendar\) return;/);
  assert.match(startPanel, /Optional\. Skip it if you'd rather decide as you go\./);
});

test("one shared rule decides what 'not set' means", () => {
  assert.match(plan, /if \(value === null \|\| value === undefined \|\| value === ""\) return null;/);
  assert.match(plan, /if \(!Number\.isFinite\(n\) \|\| n < 1\) return null;/);
  // "Load 1 of 1" is never shown: a single load and no plan both stay silent.
  assert.match(plan, /return n !== null && n > 1;/);
  for (const [name, source] of [["calendar", calendarPage], ["session", sessionPage], ["drawer", drawer]]) {
    assert.doesNotMatch(source, /planned_loads\s*\|\|\s*1/, `${name} invents a plan of one load`);
  }
});