import { createUIMessageStreamResponse, generateId, type UIMessage } from "ai";
import { z } from "zod";
import { api } from "@/convex/_generated/api";
import { CHAT_KEY } from "@/lib/chatKey";
import { commerceFor, toRefusal } from "@/lib/commerce";
import { convexAuthNextjsAccessToken } from "@/lib/convexAuth";
import { streamGenie } from "@/lib/genie/agent";

export const maxDuration = 120;

const body = z.object({ chat: z.string().regex(CHAT_KEY), text: z.string().trim().min(1).max(1000) });

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Write a message of up to 1,000 characters.", { status: 400 });
  const bearer = await convexAuthNextjsAccessToken();
  if (!bearer) return new Response("Your session has ended. Sign in again.", { status: 401 });

  const commerce = commerceFor(bearer);
  const { chat, text } = parsed.data;
  const turn = generateId();
  let messages: UIMessage[];
  try {
    // The conversation comes from our database, not from this request. The confirmation gate
    // reads it to decide whether the user really saw a preview.
    messages = JSON.parse(await commerce.mutation(api.chats.beginTurn, { chat, turn, text }));
  } catch (error) {
    const refusal = toRefusal(error);
    return new Response(refusal.message, { status: refusal.code === "RATE_LIMITED" ? 429 : 500 });
  }

  try {
    const stream = await streamGenie({
      origin: new URL(request.url).origin,
      bearer,
      messages,
      // Stop in the app ends the request, and that has to end the work too.
      abortSignal: request.signal,
      isLatest: () => commerce.query(api.chats.isLatest, { turn }),
      onEnd: async (all) => void (await commerce.mutation(api.chats.save, { chat, turn, messages: JSON.stringify(all) })),
    });
    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    console.error("Genie couldn't start", error);
    return new Response("Genie couldn't start. Your cart is safe. Try again.", { status: 502 });
  }
}
