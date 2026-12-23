import { randomBytes } from "node:crypto";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import { ConvexHttpClient } from "convex/browser";
import { TOKEN_PREFIX, toRefusal } from "@/lib/commerce";
import { sha256Hex } from "@/lib/tokens";

const profile = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().max(40).default("Bengaluru"),
  budget: z.number().positive().nullish(),
});

/** Test hook required by the brief: makes a new user with this profile and returns their token. */
export async function POST(request: Request) {
  const parsed = profile.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "BAD_PROFILE", message: z.prettifyError(parsed.error) } }, { status: 400 });
  }
  const { budget, ...rest } = parsed.data;
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  try {
    await new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { logger: false }).mutation(api.users.createEvalUser, {
      ...rest,
      budget: budget ?? undefined,
      tokenHash: await sha256Hex(token),
    });
  } catch (error) {
    const refusal = toRefusal(error);
    const status = { BAD_PROFILE: 400, RATE_LIMITED: 429 }[refusal.code] ?? 500;
    return Response.json({ error: refusal }, { status });
  }
  return Response.json({ token });
}
