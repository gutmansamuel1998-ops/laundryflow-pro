import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Every AI request the browser used to send directly. The prompts live here so paid model work only happens
// after the server-side Premium check below, and only for the tasks listed.
const MAX_INPUT_CHARS = 20000;

const TASKS: Record<string, (input: any) => any> = {
  loadPlanner: ({ garments, supplyList }) => {
    return {
      prompt: `You are a laundry expert. The user wants to wash the following garments:

"${garments}"

Available supplies (with current level %):
${JSON.stringify(supplyList, null, 2)}

Analyze the garment mix and provide optimal wash cycle settings to maximize fabric longevity. Consider:
- Fabric types implied by the garment names
- Color sorting (whites, darks, colors)
- Delicacy levels
- Which available supplies to use and how much
- Any garments that should be washed separately

Respond with a JSON matching the schema exactly.`,
      response_json_schema: {
        type: "object",
        properties: {
          load_summary: { type: "string" },
          loads: {
            type: "array",
            items: {
              type: "object",
              properties: {
                load_name: { type: "string" },
                garments_included: { type: "array", items: { type: "string" } },
                wash_temp: { type: "string", enum: ["cold", "warm", "hot"] },
                wash_temp_celsius: { type: "string" },
                spin_speed: { type: "string" },
                dry_method: { type: "string", enum: ["tumble_low", "tumble_medium", "hang_dry"] },
                cycle_type: { type: "string" },
                supplies_to_use: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string" },
                      amount: { type: "string" },
                      reason: { type: "string" }
                    }
                  }
                },
                longevity_tips: { type: "array", items: { type: "string" } },
                warnings: { type: "array", items: { type: "string" } }
              }
            }
          },
          separate_items: { type: "array", items: { type: "string" } }
        }
      }
    };
  },
  smartWash: ({ fabric, color, stain, stainDetail }) => {
    const prompt = `You are a laundry expert. Based on the following load details, suggest optimal wash cycle settings.

Fabric type: ${fabric}
Color: ${color}
Stain type: ${stain}${stainDetail ? ` (details: ${stainDetail})` : ""}

Respond with specific, practical recommendations. Be concise.`;
    return {
      prompt,
      response_json_schema: {
        type: "object",
        properties: {
          water_temp: { type: "string" },
          water_temp_detail: { type: "string" },
          spin_speed: { type: "string" },
          spin_speed_detail: { type: "string" },
          duration_minutes: { type: "number" },
          duration_detail: { type: "string" },
          pre_treatment: { type: "string" },
          summary: { type: "string" },
          warnings: { type: "array", items: { type: "string" } }
        }
      }
    };
  },
  basket: ({ garments, supplyList }) => {
    return {
      prompt: `You are a laundry expert. The user is about to wash the following items together. Items marked "is_new_garment: true" are brand-new and may bleed color — factor this into your warnings and recommendations.

Items:
${JSON.stringify(garments, null, 2)}

Available supplies: ${supplyList}

Provide:
1. Recommended water temperature (cold/warm/hot) and why
2. Best wash cycle (delicate/normal/heavy)
3. Detergent to use and how much (e.g. "1 scoop of regular detergent")
4. Drying method (tumble low / tumble medium / air dry / hang dry) and time in minutes if tumble
5. Any conflict warnings if items shouldn't be washed together (e.g. wool + hot water risk)
6. Any fabric-specific tips

Be concise and practical.`,
      response_json_schema: {
        type: "object",
        properties: {
          water_temp: { type: "string" },
          water_temp_reason: { type: "string" },
          wash_cycle: { type: "string" },
          detergent: { type: "string" },
          detergent_amount: { type: "string" },
          dry_method: { type: "string" },
          dry_time_minutes: { type: "number" },
          conflicts: { type: "array", items: { type: "string" } },
          tips: { type: "array", items: { type: "string" } },
          safe_to_wash_together: { type: "boolean" },
        }
      }
    };
  },
  loadRecommendation: ({ anchors, history, today }) => {
    return {
          prompt: `You are a laundry assistant. Based on the user's environmental anchors and recent laundry history, recommend the single most appropriate load type and cycle settings for their next wash.

Environmental anchors (situations that trigger laundry for this user):
${anchors.length > 0 ? JSON.stringify(anchors) : "None set"}

Recent laundry history (last 10 loads):
${history.length > 0 ? JSON.stringify(history) : "No history yet"}

Today's date: ${today}

Rules:
- load_type must be one of: everyday_clothes, towels, bedding, delicates, mixed
- wash_temp must be one of: cold, warm, hot
- dry_method must be one of: tumble_low, tumble_medium, hang_dry
- wash_minutes: integer between 20 and 90
- dry_minutes: integer between 20 and 90
- reason: 1 short sentence (max 12 words) explaining why you suggest this, referencing their anchors or history naturally
- If there is not enough information to make a confident recommendation, set load_type to "everyday_clothes" and reason to "A good default for everyday use."`,
          response_json_schema: {
            type: "object",
            properties: {
              load_type:    { type: "string" },
              wash_temp:    { type: "string" },
              dry_method:   { type: "string" },
              wash_minutes: { type: "number" },
              dry_minutes:  { type: "number" },
              reason:       { type: "string" },
            },
          },
        };
  },
  closetTag: ({ file_url }) => {
    return {
      prompt: `Analyze this clothing care tag. Extract fabric composition, care instructions summary, and whether the item is wrinkle-free/non-iron.`,
      file_urls: [file_url],
      response_json_schema: {
        type: "object",
        properties: {
          fabric_composition: { type: "string" },
          care_instructions: { type: "string" },
          is_wrinkle_free: { type: "boolean" },
        }
      }
    };
  },
  closetSetup: ({ file_url }) => {
    return {
      prompt: `Analyze this image of a clothing item or care tag. Extract all the care information you can see.
Return the item name (describe what it looks like if no label, e.g. "Blue cotton t-shirt"), fabric composition, care instructions, and best color group (white/light/dark/color/mixed) and category (tops/bottoms/outerwear/underwear/activewear/delicates/bedding/towels/other).
If this is a care tag, extract exactly what the tag says for care_instructions.`,
      file_urls: [file_url],
      response_json_schema: {
        type: "object",
        properties: {
          name: { type: "string" },
          fabric_composition: { type: "string" },
          care_instructions: { type: "string" },
          color: { type: "string" },
          category: { type: "string" },
        }
      }
    };
  },
  careSymbols: ({ file_url }) => {
    return {
      prompt: `You are a fabric care expert. The user has uploaded a photo of a clothing care tag. 
Analyze the image and identify ALL laundry care symbols visible on the tag.
For each symbol found, explain what it means in simple terms and provide practical washing/care advice.
Also provide an overall care summary for this garment.`,
      file_urls: [file_url],
      response_json_schema: {
        type: "object",
        properties: {
          overall_summary: { type: "string" },
          symbols_found: {
            type: "array",
            items: {
              type: "object",
              properties: {
                symbol_name: { type: "string" },
                category: { type: "string" },
                meaning: { type: "string" },
                practical_tip: { type: "string" }
              }
            }
          },
          care_warnings: { type: "array", items: { type: "string" } },
          recommended_wash_temp: { type: "string" }
        }
      }
    };
  },
};

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!user.has_premium && user.role !== 'admin') {
      return Response.json({ error: 'Premium subscription required' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const build = Object.hasOwn(TASKS, body?.task) ? TASKS[body.task] : null;
    if (!build) return Response.json({ error: 'Unknown task' }, { status: 400 });

    const input = body.input || {};
    if (JSON.stringify(input).length > MAX_INPUT_CHARS) {
      return Response.json({ error: 'Request too large' }, { status: 413 });
    }
    if ('file_url' in input && !/^https:\/\//i.test(String(input.file_url))) {
      return Response.json({ error: 'A valid https file_url is required' }, { status: 400 });
    }

    return Response.json(await base44.integrations.Core.InvokeLLM(build(input)));
  } catch (error) {
    console.error('premiumAi error:', error && (error as Error).message ? (error as Error).message : String(error));
    return Response.json({ error: 'AI request failed' }, { status: 500 });
  }
}
