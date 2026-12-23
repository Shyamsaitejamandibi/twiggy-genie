import { createUIMessageStreamResponse, generateId, type UIMessage } from "ai";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import { commerceFor, toRefusal } from "@/lib/commerce";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { streamGenie } from "@/lib/genie/agent";

export const maxDuration = 120;

const body = z.object({ text: z.string().trim().min(1).max(1000) });

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Write a message of up to 1,000 characters.", { status: 400 });
  const bearer = await convexAuthNextjsAccessToken();
  if (!bearer) return new Response("Your session has ended. Sign in again.", { status: 401 });

  const commerce = commerceFor(bearer);
  let history: UIMessage[];
  try {
    // The conversation comes from our database, never from the browser. The confirmation gate
    // reads it to decide whether the user really saw a preview.
    history = JSON.parse(await commerce.mutation(api.chats.beginTurn, {}));
  } catch (error) {
    const refusal = toRefusal(error);
    return new Response(refusal.message, { status: refusal.code === "RATE_LIMITED" ? 429 : 500 });
  }

  const save = (messages: UIMessage[]) => commerce.mutation(api.chats.save, { messages: JSON.stringify(messages) });
  const messages: UIMessage[] = [...history, { id: generateId(), role: "user", parts: [{ type: "text", text: parsed.data.text }] }];
  await save(messages);
  const stream = await streamGenie({
    origin: new URL(request.url).origin,
    bearer,
    messages,
    onEnd: async (all) => void (await save(all)),
  });
  return createUIMessageStreamResponse({ stream });
}
