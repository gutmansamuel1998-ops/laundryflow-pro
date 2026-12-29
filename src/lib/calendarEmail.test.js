import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { transformSync } from "esbuild";
import { expandSchedules } from "./calendarSchedule.js";

// Runs the real server function against an in-memory backend.
const source = readFileSync("base44/functions/sendLaundryReminder/entry.ts", "utf8")
  .replace(/^import .*npm:@base44\/sdk.*$/m, "const createClientFromRequest = () => globalThis.__base44;");
const file = join(mkdtempSync(join(tmpdir(), "reminder-")), "entry.mjs");
writeFileSync(file, transformSync(source, { loader: "ts", format: "esm" }).code);
const { default: run, fallsOn } = await import(pathToFileURL(file));
globalThis.Deno = { env: { get: () => "https://app.example" } };

function backend({ users, schedules, loads = [], role = "admin" }) {
  const mails = [];
  globalThis.__base44 = {
    auth: { me: async () => ({ role }) },
    asServiceRole: {
      entities: {
        User: { list: async () => users },
        LaundrySchedule: {
          list: async () => schedules,
          update: async (id, data) => Object.assign(schedules.find((s) => s.id === id), data),
        },
        Load: { filter: async (q) => loads.filter((l) => l.created_by_id === q.created_by_id && l.status === q.status) },
      },
      integrations: { Core: { SendEmail: async (m) => mails.push(m) } },
    },
  };
  return mails;
}
const runAt = async (t, iso) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(iso) });
  const res = await run(new Request("http://x"));
  t.mock.timers.reset();
  return res;
};
const user = (extra = {}) => ({ id: "u1", email: "a@example.com", timezone: "Asia/Jerusalem", ...extra });
const day = (extra = {}) => ({ id: "s1", created_by_id: "u1", date: "2026-01-05", reminder_enabled: true, ...extra });

test("one email on the morning of a calendar day, in the person's time zone, never twice", async (t) => {
  const mails = backend({ users: [user()], schedules: [day({ label: "Towels" })] });
  await runAt(t, "2026-01-05T05:00:00Z"); // 07:00 in Jerusalem: too early
  assert.equal(mails.length, 0);
  await runAt(t, "2026-01-05T06:00:00Z"); // 08:00
  await runAt(t, "2026-01-05T07:00:00Z");
  assert.equal(mails.length, 1);
  assert.match(mails[0].body, /Towels/);
  assert.match(mails[0].body, /SettingsCare/);
});

test("nothing is sent with the bell off, emails off, no time zone, or a load already running", async (t) => {
  for (const world of [
    { users: [user()], schedules: [day({ reminder_enabled: false })] },
    { users: [user({ enable_laundry_reminders: false })], schedules: [day()] },
    { users: [user({ timezone: undefined })], schedules: [day()] },
    { users: [user()], schedules: [day()], loads: [{ created_by_id: "u1", status: "active" }] },
    { users: [user()], schedules: [day({ created_by_id: "someone-else" })] },
  ]) {
    const mails = backend(world);
    await runAt(t, "2026-01-05T07:00:00Z");
    assert.equal(mails.length, 0);
  }
});

test("a weekly day emails again the next week, and only admins may run the job", async (t) => {
  const mails = backend({ users: [user()], schedules: [day({ recurring: "weekly" })] });
  await runAt(t, "2026-01-05T07:00:00Z");
  await runAt(t, "2026-01-12T07:00:00Z");
  assert.equal(mails.length, 2);
  backend({ users: [], schedules: [], role: "user" });
  assert.equal((await run(new Request("http://x"))).status, 403);
});

test("the night-before choice emails the evening before, once, even with a load running", async (t) => {
  const mails = backend({
    users: [user()],
    schedules: [day({ reminder_lead: "night_before" })],
    loads: [{ created_by_id: "u1", status: "active" }],
  });
  await runAt(t, "2026-01-04T17:00:00Z"); // 19:00 in Jerusalem the day before: too early
  assert.equal(mails.length, 0);
  await runAt(t, "2026-01-04T18:19:00Z"); // 20:19
  await runAt(t, "2026-01-04T19:19:00Z");
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /tomorrow/);
  backend({ users: [user()], schedules: [day({ reminder_lead: "night_before" })] });
  const morning = backend({ users: [user()], schedules: [day({ reminder_lead: "night_before" })] });
  await runAt(t, "2026-01-05T07:00:00Z"); // no second, morning email
  assert.equal(morning.length, 0);
});

test("the hour-before choice sends exactly one email 30 to 90 minutes ahead, at any time of day", async (t) => {
  for (const time of ["00:15", "06:00", "14:30", "23:45"]) {
    const mails = backend({ users: [user()], schedules: [day({ reminder_lead: "hour_before", reminder_time: time })] });
    const [h, m] = time.split(":").map(Number);
    const start = Date.parse("2026-01-05T00:00:00+02:00") + (h * 60 + m) * 60000;
    const sentAt = [];
    for (let at = Date.parse("2026-01-04T00:19:00+02:00"); at < start + 7200000; at += 3600000) {
      const before = mails.length;
      await runAt(t, new Date(at).toISOString());
      if (mails.length > before) sentAt.push((start - at) / 60000);
    }
    assert.equal(sentAt.length, 1, time);
    assert.ok(sentAt[0] > 30 && sentAt[0] <= 90, `${time}: ${sentAt[0]}`);
    assert.match(mails[0].subject, /hour/);
  }
});

test("the email job repeats days exactly as the calendar draws them", () => {
  for (const recurring of ["none", "weekly", "biweekly", "monthly"]) {
    for (const date of ["2026-01-05", "2026-01-31", "2028-02-29"]) {
      const entry = { id: "s", date, recurring };
      const from = new Date(`${date}T00:00:00`);
      const to = new Date(from.getFullYear() + 1, from.getMonth() + 2, 1);
      const drawn = new Set(expandSchedules([entry], { from, to }).map((s) => s.date));
      for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        assert.equal(fallsOn(entry, key), drawn.has(key), `${recurring} ${date} on ${key}`);
      }
    }
  }
});
