import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// AI Routine Builder (premium). The prompt is built here from validated numbers so the
// browser cannot trigger paid model work without the server-side entitlement check below.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.has_premium && user.role !== 'admin') {
      return Response.json({ error: 'Premium subscription required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const householdSize = Number(body?.household_size);
    const loadsPerWeek = Number(body?.loads_per_week);
    const environment = body?.environment === 'shared' ? 'shared' : 'private';

    if (!Number.isFinite(householdSize) || householdSize < 1 || householdSize > 20 ||
        !Number.isFinite(loadsPerWeek) || loadsPerWeek < 1 || loadsPerWeek > 30) {
      return Response.json({ error: 'Household size (1-20) and loads per week (1-30) are required' }, { status: 400 });
    }

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `Create a simple weekly laundry routine suggestion for someone with:
- Household size: ${Math.round(householdSize)} person(s)
- Target loads per week: ${Math.round(loadsPerWeek)}
- Environment: ${environment === 'shared' ? 'shared laundry room' : 'in-unit laundry'}

Provide a suggested schedule with specific days and load types (e.g., "Monday — gym clothes", "Thursday — everyday clothes"). Keep it optional and flexible in tone. Format as a simple list.`,
      response_json_schema: {
        type: 'object',
        properties: {
          routine: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'string' },
                load_type: { type: 'string' },
              },
            },
          },
          note: { type: 'string' },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    console.error('aiRoutineBuilder error:', error && error.message ? error.message : String(error));
    return Response.json({ error: 'Routine generation failed' }, { status: 500 });
  }
}