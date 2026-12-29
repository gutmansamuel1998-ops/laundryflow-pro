import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// The daily ironing digest, sent as one email per person who has garments waiting.
//
// Called by the "Daily Ironing Reminder" workflow, so it runs with no browser involved: the handler
// shape below is the one the platform invokes, and the caller must be an admin (the workflow runs as
// the app owner).
//
// It follows the same queue rule as the app — a garment is waiting only when
// ClothingItem.needs_ironing_now is true — so an email can never name a garment that is already
// ironed, and never picks up a garment that merely "needs ironing when washed".
//
// A person can turn this email off with the "Ironing reminders" switch in Settings & Care. That
// switch lives on the device, which is not readable from here, so the app also saves it on the
// account as `ironing_email`. A missing value means on, so an account that has never touched the
// switch keeps receiving the digest.

const MAX_NAMES = 20;
const BATCH = 6;

function digestBody(owner, names) {
  const shown = names.slice(0, MAX_NAMES);
  const more = names.length - shown.length;
  const listed = shown.map((n) => `• ${n}`).join('\n') + (more > 0 ? `\n• and ${more} more` : '');
  const count = names.length;

  return {
    subject: count === 1 ? '1 item is waiting to be ironed' : `${count} items are waiting to be ironed`,
    body: [
      `Hi ${owner.full_name || 'there'},`,
      '',
      count === 1 ? 'One garment is waiting to be ironed:' : `${count} garments are waiting to be ironed:`,
      '',
      listed,
      '',
      "Whenever you're ready — no rush.",
      '',
      'You can turn this daily email off in Settings & Care, under Which reminders.',
    ].join('\n'),
  };
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const caller = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!caller || caller.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Only the outstanding task puts a garment in the queue.
    const queued = await base44.asServiceRole.entities.ClothingItem.filter({ needs_ironing_now: true });
    if (!queued.length) {
      return Response.json({ message: 'Nothing is waiting to be ironed.', sent: 0 });
    }

    const people = await base44.asServiceRole.entities.User.list();
    const byId = new Map(people.map((p) => [p.id, p]));
    const byEmail = new Map(people.map((p) => [String(p.email || '').toLowerCase(), p]));

    // One email per person, however many garments they have waiting.
    const byOwner = new Map();
    for (const item of queued) {
      const owner =
        byId.get(item.created_by_id) ||
        byEmail.get(String(item.created_by || '').toLowerCase());
      if (!owner || !owner.email) continue;
      if (owner.ironing_email === false) continue;

      const entry = byOwner.get(owner.email) || { owner, names: [] };
      if (item.name) entry.names.push(item.name);
      byOwner.set(owner.email, entry);
    }

    const targets = [...byOwner.values()].filter((t) => t.names.length > 0);
    if (!targets.length) {
      return Response.json({ message: 'Nobody has ironing waiting.', sent: 0 });
    }

    let sent = 0;
    const failed = [];

    // Independent sends run together in small batches rather than one await per person.
    for (let i = 0; i < targets.length; i += BATCH) {
      const batch = targets.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        batch.map(async ({ owner, names }) => {
          const { subject, body } = digestBody(owner, names);
          await base44.asServiceRole.integrations.Core.SendEmail({ to: owner.email, subject, body });
          return owner.email;
        })
      );
      results.forEach((r) => {
        if (r.status === 'fulfilled') sent++;
        else failed.push(r.reason?.message || 'send failed');
      });
    }

    return Response.json({
      message: `Sent ${sent} ironing reminder(s).`,
      sent,
      failed: failed.length,
    });
  } catch (error) {
    console.error('sendIroningReminder error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}