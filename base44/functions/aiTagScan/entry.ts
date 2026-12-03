import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// AI Tag Scanner (premium). The prompt and schema live here so the browser cannot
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
    const imageUrl = body?.imageUrl;
    if (typeof imageUrl !== 'string' || imageUrl.length > 2048 || !/^https:\/\//i.test(imageUrl)) {
      return Response.json({ error: 'A valid https imageUrl is required' }, { status: 400 });
    }

    const result = await base44.integrations.Core.InvokeLLM({
      prompt: `You are an expert clothing care analyst. Analyze this clothing care tag image and extract every care symbol/instruction visible. For each instruction, provide a plain-English description (e.g. 'Do not bleach', 'Tumble dry on low heat', 'Hand wash in cold water'). Categorize each instruction. If the image is unclear, do your best and note any uncertainty.`,
      file_urls: [imageUrl],
      response_json_schema: {
        type: 'object',
        properties: {
          instructions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                category: { type: 'string', enum: ['washing', 'drying', 'ironing', 'bleaching', 'dry_cleaning', 'general'] },
                instruction: { type: 'string' },
                is_warning: { type: 'boolean' },
              },
            },
          },
          summary: { type: 'string' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    console.error('aiTagScan error:', error && error.message ? error.message : String(error));
    return Response.json({ error: 'Analysis failed' }, { status: 500 });
  }
}