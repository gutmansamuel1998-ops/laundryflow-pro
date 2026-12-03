import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const clean = (value, max) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

// Smart Stain Assistant (premium). The prompt is built here from validated inputs so the
// browser cannot drive paid model work without the server-side entitlement check below.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.has_premium && user.role !== 'admin') {
      return Response.json({ error: 'Premium subscription required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const stain = clean(body?.stain, 120);
    const fabricType = clean(body?.fabricType, 120);
    const imageUrl = typeof body?.imageUrl === 'string' && /^https:\/\//i.test(body.imageUrl) && body.imageUrl.length <= 2048
      ? body.imageUrl
      : null;

    if (!stain && !imageUrl) {
      return Response.json({ error: 'A stain description or photo is required' }, { status: 400 });
    }

    const supplyNames = (Array.isArray(body?.supplyNames) ? body.supplyNames : [])
      .slice(0, 30)
      .map((s) => clean(s, 60))
      .filter(Boolean);

    const supplyList = supplyNames.length > 0 ? supplyNames.join(', ') : 'none listed';
    const stainContext = stain ? `The stain type is: "${stain}".` : 'Identify the stain type from the image.';
    const fabricContext = fabricType
      ? `The fabric is: "${fabricType}". Tailor ALL instructions specifically for this fabric, adjusting temperature, agitation, and chemical recommendations accordingly.`
      : '';
    const photoContext = imageUrl
      ? 'The user has uploaded a photo of the stain, use it to identify stain type, severity (fresh/set-in/dried), and fabric if possible.'
      : '';

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `You are a laundry expert. ${stainContext} ${fabricContext} ${photoContext}

Analyze the stain (and image if provided) and return a JSON object with:
- stain_identified: string (name of the stain you identified or confirmed)
- fabric_detected: string (use the provided fabric type if given, otherwise detect from image or say "Unknown")
- severity: "fresh" | "set-in" | "dried" (estimate based on image or description)
- confidence: "high" | "medium" | "low"
- success_likelihood: "high" | "medium" | "low" (chance of full removal)
- success_note: string (brief explanation of the likelihood)
- steps: array of objects with { step_number: number, title: string, instruction: string }
  (4-6 concrete, actionable steps covering pre-treatment, washing, and drying, tailored to the fabric)
- warnings: array of strings (e.g. avoid heat, test first, max 2)
- recommended_supplies: array of strings chosen ONLY from this list of supplies the user already owns: [${supplyList}]
  (return empty array if none are relevant)
- supply_tips: object mapping each recommended supply name to a short tip on how to use it for this stain

Be concise, calm, and practical.`,
      ...(imageUrl ? { file_urls: [imageUrl] } : {}),
      response_json_schema: {
        type: 'object',
        properties: {
          stain_identified: { type: 'string' },
          fabric_detected: { type: 'string' },
          severity: { type: 'string' },
          confidence: { type: 'string' },
          success_likelihood: { type: 'string' },
          success_note: { type: 'string' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step_number: { type: 'number' },
                title: { type: 'string' },
                instruction: { type: 'string' },
              },
            },
          },
          warnings: { type: 'array', items: { type: 'string' } },
          recommended_supplies: { type: 'array', items: { type: 'string' } },
          supply_tips: { type: 'object' },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    console.error('stainAssistant error:', error && error.message ? error.message : String(error));
    return Response.json({ error: 'Analysis failed' }, { status: 500 });
  }
}