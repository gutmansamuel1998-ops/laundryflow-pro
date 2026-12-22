import { base44 } from "@/api/base44Client";

// The only way the browser asks for AI work of these kinds: the server checks Premium first.
export async function runPremiumAi(task, input) {
  const res = await base44.functions.invoke("premiumAi", { task, input });
  return res.data;
}
