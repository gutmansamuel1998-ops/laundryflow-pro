import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const clean = (value, max) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const cleanList = (value, maxItems, max) =>
  (Array.isArray(value) ? value : []).slice(0, maxItems).map((v) => clean(v, max)).filter(Boolean);

// AI Cycle Recommender (premium). The prompt is built here so the browser cannot
// trigger paid model work without the server-side entitlement check below.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.has_premium && user.role !== 'admin') {
      return Response.json({ error: 'Premium subscription required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const items = cleanList(body?.items, 30, 60);
    const fabrics = cleanList(body?.fabrics, 30, 60);
    const stains = clean(body?.stains, 500);

    if (items.length === 0 && fabrics.length === 0) {
      return Response.json({ error: 'Add at least one item or fabric' }, { status: 400 });
    }

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `You are a laundry appliance expert. A user is loading their washing machine with the following:
Clothing items: ${items.length > 0 ? items.join(', ') : 'not specified'}
Fabric types: ${fabrics.length > 0 ? fabrics.join(', ') : 'not specified'}
Stains or concerns: ${stains || 'none mentioned'}

Recommend the optimal wash cycle settings. Consider fabric care AND stain removal together.
Return a JSON object with:
- cycle_name: string (e.g. "Gentle Warm", "Heavy Duty Cold")
- wash_temperature: string (e.g. "30°C / Cold", "40°C / Warm", "60°C / Hot")
- cycle_duration: string (e.g. "35–45 minutes")
- spin_speed: string (e.g. "800 RPM – Low", "1200 RPM – High")
- detergent_tip: string (short tip on detergent type/amount)
- dry_method: string (e.g. "Tumble dry low", "Hang dry", "Lay flat to dry")
- warnings: array of strings (max 3 short cautions, e.g. "Avoid fabric softener on wool")
- reasoning: string (1–2 sentences explaining why these settings were chosen)`,
      response_json_schema: {
        type: 'object',
        properties: {
          cycle_name: { type: 'string' },
          wash_temperature: { type: 'string' },
          cycle_duration: { type: 'string' },
          spin_speed: { type: 'string' },
          detergent_tip: { type: 'string' },
          dry_method: { type: 'string' },
          warnings: { type: 'array', items: { type: 'string' } },
          reasoning: { type: 'string' },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    console.error('aiCycleRecommendation error:', error && error.message ? error.message : String(error));
    return Response.json({ error: 'Recommendation failed' }, { status: 500 });
  }
}