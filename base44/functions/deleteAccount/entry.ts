import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Everything a person owns in this app. The User record is removed last, so a failure part-way
// through can still be retried while they are signed in.
const OWNED_ENTITIES = [
  'Load',
  'ClothingItem',
  'BasketItem',
  'Supply',
  'ShoppingItem',
  'LaundrySchedule',
  'HouseholdMember',
  'HouseholdNote',
  'HouseholdCategory',
  'LaundryFund',
  'PlannerHistory',
  'AirDrySession',
  'IroningSession',
  'TripChecklistItem',
  'LaundryRoomInfo',
];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    if (body.confirm !== true) {
      return Response.json({ error: 'Deletion must be confirmed.' }, { status: 400 });
    }

    // Only ever the caller's own records: the id comes from the verified session, never the request.
    const owned = { created_by_id: user.id };
    let removed = 0;
    const failed = [];

    for (let i = 0; i < OWNED_ENTITIES.length; i += 6) {
      const batch = OWNED_ENTITIES.slice(i, i + 6);
      const settled = await Promise.allSettled(
        batch.map((name) => base44.asServiceRole.entities[name].deleteMany(owned))
      );
      settled.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          removed += Number(result.value?.deleted ?? result.value?.count ?? 0) || 0;
        } else {
          failed.push(batch[index]);
        }
      });
    }

    if (failed.length > 0) {
      return Response.json({ error: 'incomplete', failed, removed }, { status: 500 });
    }

    // The profile goes last. The app owner's account cannot be removed from inside the app.
    try {
      await base44.asServiceRole.entities.User.delete(user.id);
    } catch (error) {
      return Response.json(
        { error: 'account_not_removed', detail: error.message, removed },
        { status: 409 }
      );
    }

    return Response.json({ success: true, removed });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}