import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Emails for Laundry Calendar days with the reminder (the bell) on, at the time each day's "Remind me" asks for.
// The workflow runs this hourly. All times are worked out in each person's own time zone (User.timezone, saved
// by the app), and LaundrySchedule.last_reminded_on (the laundry day last emailed about) stops a second email.
// Each window is [from, to) in minutes counted from midnight at the start of the laundry day.
function sendWindow(entry) {
  // 8 PM the evening before.
  if (entry.reminder_lead === 'night_before') return [-4 * 60, -60];
  // An hour before the day's time. The job runs hourly, so it arrives 30 to 90 minutes before.
  if (entry.reminder_lead === 'hour_before') {
    const match = /^(\d{1,2}):(\d{2})$/.exec(entry.reminder_time || '');
    const time = match && Number(match[1]) < 24 && Number(match[2]) < 60 ? Number(match[1]) * 60 + Number(match[2]) : 9 * 60;
    return [time - 90, time - 30];
  }
  // The morning of the day.
  return [8 * 60, 12 * 60];
}

const SUBJECTS = {
  night_before: 'Laundry day tomorrow 🧺',
  hour_before: 'Laundry in about an hour 🧺',
  none: 'Laundry day today 🧺',
};
const OPENINGS = {
  night_before: 'Tomorrow is a laundry day on your Laundry Calendar',
  hour_before: 'Your laundry time is coming up in about an hour',
  none: 'Today is a laundry day on your Laundry Calendar',
};
const leadOf = (entry) => (entry.reminder_lead in SUBJECTS ? entry.reminder_lead : 'none');

const addDay = (date) => new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);

// The laundry day (today or tomorrow) this entry is due an email for right now, or null.
function dueDate(entry, local) {
  const [from, to] = sendWindow(entry);
  for (const [dayOffset, date] of [local.date, addDay(local.date)].entries()) {
    const minutes = local.minutes - dayOffset * 1440;
    if (minutes >= from && minutes < to && fallsOn(entry, date)) return date;
  }
  return null;
}

function localNow(now, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

// Same repeat rules as the calendar screen (src/lib/calendarSchedule.js); a test keeps the two equal.
export function fallsOn(entry, date) {
  if (!entry.date || date < entry.date) return false;
  // One skipped week of a repeating day.
  if (Array.isArray(entry.skipped_dates) && entry.skipped_dates.includes(date)) return false;
  if (date === entry.date) return !entry.completed;
  const [y1, m1, d1] = entry.date.split('-').map(Number);
  const [y2, m2, d2] = date.split('-').map(Number);
  if (entry.recurring === 'monthly') {
    // A day the month doesn't have (the 31st) moves to that month's last day.
    const lastDay = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
    return (y2 > y1 || m2 > m1) && d2 === Math.min(d1, lastDay);
  }
  const step = { weekly: 7, biweekly: 14 }[entry.recurring];
  if (!step) return false;
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000) % step === 0;
}

function emailBody(user, lead, entries) {
  const name = user.full_name ? ' ' + user.full_name.split(' ')[0] : '';
  const labels = entries.map((e) => e.label).filter(Boolean).join(', ');
  const url = (Deno.env.get('BASE44_APP_URL') || '').replace(/\/$/, '');
  return `Hi${name}!

${OPENINGS[lead]}${labels ? ` (${labels})` : ''}.
${url ? `\nStart when you're ready: ${url}\n` : ''}
---
To stop these emails, open Settings & Care${url ? ` (${url}/SettingsCare)` : ''} and turn off "Laundry day emails".`;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);

    // Scheduled/system job: only the platform automation (an app admin) may run it.
    const caller = await base44.auth.me().catch(() => null);
    if (!caller) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (caller.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { entities, integrations } = base44.asServiceRole;
    const byOwner = new Map();
    for (const entry of await entities.LaundrySchedule.list('-date', 5000)) {
      if (entry.reminder_enabled === false || !entry.created_by_id) continue;
      if (!byOwner.has(entry.created_by_id)) byOwner.set(entry.created_by_id, []);
      byOwner.get(entry.created_by_id).push(entry);
    }

    const now = new Date();
    let sent = 0;
    let failed = 0;
    for (const user of byOwner.size ? await entities.User.list(undefined, 5000) : []) {
      const entries = byOwner.get(user.id);
      // Without a saved time zone we cannot tell when their morning is, so nothing is sent.
      if (!entries || user.enable_laundry_reminders === false || !user.timezone) continue;
      try {
        const local = localNow(now, user.timezone);
        // Entries due now, grouped into one email per laundry day and kind of reminder.
        const due = new Map();
        for (const entry of entries) {
          const date = dueDate(entry, local);
          if (!date) continue;
          const key = `${date}|${leadOf(entry)}`;
          if (!due.has(key)) due.set(key, []);
          due.get(key).push(entry);
        }
        if (!due.size) continue;
        const active = await entities.Load.filter({ created_by_id: user.id, status: 'active' });

        for (const [key, group] of due) {
          const [date, lead] = key.split('|');
          if (group.some((e) => e.last_reminded_on === date)) continue;
          // Already doing laundry: no need to remind about today. Tomorrow's heads-up still goes.
          if (active.length && lead !== 'night_before') continue;

          // Mark first, so a failure to mark can never turn into an email every hour.
          const mark = (value) =>
            Promise.all(group.map((e) => entities.LaundrySchedule.update(e.id, { last_reminded_on: value })));
          await mark(date);
          try {
            await integrations.Core.SendEmail({ to: user.email, subject: SUBJECTS[lead], body: emailBody(user, lead, group) });
            sent += 1;
          } catch (error) {
            await mark('');
            throw error;
          }
        }
      } catch (error) {
        // One person's bad data or failed email must not stop everyone else's.
        failed += 1;
        console.error('sendLaundryReminder: one user failed:', error?.message || String(error));
      }
    }

    return Response.json({ sent, failed });
  } catch (error) {
    console.error('sendLaundryReminder error:', error?.message || String(error));
    return Response.json({ error: 'Job failed' }, { status: 500 });
  }
}
