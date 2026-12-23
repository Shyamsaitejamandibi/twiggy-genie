import { createMCPClient } from "@ai-sdk/mcp";
import {
  createAgentUIStream, isStepCount, ToolLoopAgent, type LanguageModelUsage, type ToolSet, type UIMessage, type UIMessageChunk,
} from "ai";
import { api } from "@/convex/_generated/api";
import { commerceFor } from "@/lib/commerce";
import { whyNotPlace } from "./gate";
import { instructionsFor } from "./prompt";

export const GENIE_MODEL = process.env.GENIE_MODEL ?? "anthropic/claude-opus-5.6";

export type StepReport = { usage: LanguageModelUsage; costUsd: number };

export type GenieTurn = {
  /** Where the MCP server is. Genie uses it over HTTP like any other assistant. */
  origin: string;
  bearer: string;
  messages: UIMessage[];
  abortSignal?: AbortSignal;
  onStep?: (step: StepReport) => void;
  onEnd?: (messages: UIMessage[]) => void | Promise<void>;
};

/** Runs one turn of the conversation. The chat route and the evals both call exactly this. */
export async function streamGenie(turn: GenieTurn): Promise<ReadableStream<UIMessageChunk>> {
  const [me, mcp] = await Promise.all([
    commerceFor(turn.bearer).query(api.users.me, {}),
    createMCPClient({
      transport: { type: "http", url: `${turn.origin}/mcp`, headers: { Authorization: `Bearer ${turn.bearer}` }, redirect: "error" },
    }),
  ]);
  if (!me) throw new Error("No user for this session");

  const agent = new ToolLoopAgent({
    model: GENIE_MODEL,
    // Picking a dish needs little deliberation, and the wait is what people notice.
    reasoning: "low",
    instructions: instructionsFor(me, new Date()),
    tools: guardPlaceOrder(await mcp.tools(), turn.messages),
    stopWhen: isStepCount(14),
    providerOptions: { gateway: { caching: "auto" } },
    onStepEnd: ({ usage, providerMetadata }) =>
      turn.onStep?.({ usage, costUsd: Number(providerMetadata?.gateway?.cost ?? 0) }),
  });

  return await createAgentUIStream({
    agent,
    uiMessages: turn.messages,
    originalMessages: turn.messages,
    abortSignal: turn.abortSignal,
    // Reasoning is only valid inside the turn that produced it, so it isn't kept.
    sendReasoning: false,
    onEnd: async ({ messages }) => {
      await mcp.close();
      await turn.onEnd?.(messages);
    },
    onError: (error) => {
      console.error("Genie turn failed", error);
      return "Genie hit a problem and couldn't finish. Your cart is safe. Try again.";
    },
  });
}

/** Wraps the one tool that spends money, so it can't run without the user's yes. */
function guardPlaceOrder(tools: ToolSet, messages: UIMessage[]): ToolSet {
  const place = tools.place_order;
  return {
    ...tools,
    place_order: {
      ...place,
      execute: async (input: { confirmation_id?: unknown }, options: Parameters<NonNullable<typeof place.execute>>[1]) => {
        const refusal = whyNotPlace(messages, input?.confirmation_id);
        if (refusal) {
          const error = { error: { code: "NEEDS_USER_YES", message: refusal } };
          return { isError: true, content: [{ type: "text", text: JSON.stringify(error) }] };
        }
        return await place.execute!(input, options);
      },
    } as typeof place,
  };
}
