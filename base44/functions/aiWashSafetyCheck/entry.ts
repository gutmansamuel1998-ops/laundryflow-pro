import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const clean = (value, max) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

// Wash Safety Checker (premium). The prompt is built here from validated inputs so the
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
    const cycle = clean(body?.cycle, 80);
    if (!cycle) return Response.json({ error: 'A wash cycle is required' }, { status: 400 });

    const supplies = (Array.isArray(body?.supplies) ? body.supplies : [])
      .slice(0, 30)
      .map((s) => clean(s, 60))
      .filter(Boolean);

    const garments = (Array.isArray(body?.garments) ? body.garments : []).slice(0, 40).map((g) => ({
      name: clean(g?.name, 80),
      category: clean(g?.category, 40),
      fabric: clean(g?.fabric, 80),
      care: clean(g?.care, 200),
      color: clean(g?.color, 30),
    }));

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `You are a fabric care expert. Wash cycle: ${cycle}. Supplies: ${supplies.join(', ') || 'none'}. Garments: ${JSON.stringify(garments)}. Check each for cycle and supply safety. Return overall_safe, summary, garment_results (name, cycle_safety, supply_safety, cycle_warning, supply_warning, recommendation), and tips.`,
      response_json_schema: {
        type: 'object',
        properties: {
          overall_safe: { type: 'boolean' },
          summary: { type: 'string' },
          garment_results: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                cycle_safety: { type: 'string', enum: ['safe', 'risky', 'damaging'] },
                supply_safety: { type: 'string', enum: ['safe', 'risky', 'damaging'] },
                cycle_warning: { type: 'string' },
                supply_warning: { type: 'string' },
                recommendation: { type: 'string' },
              },
            },
          },
          tips: { type: 'array', items: { type: 'string' } },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    console.error('aiWashSafetyCheck error:', error && error.message ? error.message : String(error));
    return Response.json({ error: 'Safety check failed' }, { status: 500 });
  }
}