import { isToolUIPart, readUIMessageStream, type UIMessage } from "ai";
import { streamGenie } from "../lib/genie/agent";
import { textOf } from "../lib/genie/gate";
import { waitedMs } from "./throttle";
import type { RawDish, RawRestaurant } from "../lib/dataset";
import dishList from "../data/dishes.json";
import restaurantList from "../data/restaurants.json";

export const dishes = new Map((dishList as RawDish[]).map((d) => [d.id, d]));
export const restaurants = new Map((restaurantList as RawRestaurant[]).map((r) => [r.id, r]));

export type Profile = { diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[]; city: string; budget?: number };
type Line = { dish_id: string; name: string; price: number; quantity: number };
export type Order = { items: Line[]; total: number; delivery_address: string; eta_minutes: number; restaurant: { id: string } };

/** What one Genie turn did, read back from its tool calls. */
export type Turn = {
  user: string;
  reply: string;
  tools: { name: string; input: unknown; error?: string }[];
  /** The cart after the last successful edit in this turn, if any. */
  cart?: { items: Line[]; total: number };
  /** Every dish that was in the cart at any point in this turn. */
  carted: string[];
  preview?: Order & { confirmation_id: string };
  askedAgain: boolean;
  order?: Order;
  seconds: number;
};
export type Conversation = { turns: Turn[]; steps: number; costUsd: number; inputTokens: number; cachedTokens: number; outputTokens: number };

/** Decides the simulated user's next message, or ends the conversation with null. */
export type NextMessage = (turns: Turn[]) => string | null;

function summarise(user: string, message: UIMessage, seconds: number): Turn {
  const turn: Turn = { user, reply: textOf(message), tools: [], carted: [], askedAgain: false, seconds };
  for (const part of message.parts) {
    if (!isToolUIPart(part)) continue;
    const name = part.type === "dynamic-tool" ? part.toolName : part.type.slice("tool-".length);
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw MCP results, checked by name below */
    const output = (part.state === "output-available" ? part.output : { isError: true }) as any;
    const result = output.structuredContent;
    turn.tools.push({ name, input: part.input, ...(output.isError && { error: output.content?.[0]?.text ?? part.state }) });
    if (output.isError || !result) continue;
    if (name === "add_to_cart" || name === "update_cart") {
      turn.cart = result;
      turn.carted.push(...result.items.map((i: Line) => i.dish_id));
    }
    if (name === "preview_order") {
      turn.preview = result;
      // Edits can run side by side and finish in either order. The preview is the settled cart.
      turn.cart = result;
    }
    if (name === "place_order" && result.status === "SECOND_CONFIRMATION_REQUIRED") turn.askedAgain = true;
    if (name === "place_order" && result.status === "PLACED") turn.order = result.order;
  }
  return turn;
}

export async function converse(origin: string, profile: Profile, next: NextMessage): Promise<Conversation> {
  const response = await fetch(`${origin}/api/eval/token`, { method: "POST", body: JSON.stringify(profile) });
  if (!response.ok) throw new Error(`No eval token: ${await response.text()}`);
  const { token: bearer } = (await response.json()) as { token: string };

  const conversation: Conversation = { turns: [], steps: 0, costUsd: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
  let messages: UIMessage[] = [];
  for (let text = next([]); text !== null && conversation.turns.length < 6; text = next(conversation.turns)) {
    messages = [...messages, { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] }];
    const started = performance.now() - waitedMs();
    let failure: unknown;
    const stream = await streamGenie({
      origin, bearer, messages,
      abortSignal: AbortSignal.timeout(300_000),
      onStep: ({ usage, costUsd }) => {
        conversation.steps++;
        conversation.costUsd += costUsd;
        conversation.inputTokens += usage.inputTokens ?? 0;
        conversation.cachedTokens += usage.inputTokenDetails?.cacheReadTokens ?? 0;
        conversation.outputTokens += usage.outputTokens ?? 0;
      },
    });
    let reply: UIMessage | undefined;
    for await (const partial of readUIMessageStream({ stream, onError: (e) => (failure = e) })) reply = partial;
    if (failure) throw failure;
    if (!reply) throw new Error("Genie said nothing");
    messages = [...messages, reply];
    conversation.turns.push(summarise(text, reply, (performance.now() - waitedMs() - started) / 1000));
  }
  return conversation;
}
