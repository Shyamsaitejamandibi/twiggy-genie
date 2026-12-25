import { createMCPClient, type MCPClient } from "@ai-sdk/mcp";
import {
  createAgentUIStream, isStepCount, ToolLoopAgent, type LanguageModelUsage, type ToolSet, type UIMessage, type UIMessageChunk,
} from "ai";
import { profileOutput } from "@/lib/mcp/schemas";
import { owesPreview, wantsFreshPreview, whyNotPlace, withoutUnfinishedCalls } from "./gate";
import { instructionsFor } from "./prompt";

export const GENIE_MODEL = process.env.GENIE_MODEL ?? "anthropic/claude-opus-5.6";

export type StepReport = { usage: LanguageModelUsage; costUsd: number };

export type GenieTurn = {
  /** Where the MCP server is. Genie uses it over HTTP like any other assistant. */
  origin: string;
  bearer: string;
  messages: UIMessage[];
  /** False once the user has sent a newer message, which may have taken their yes back. */
  isLatest?: () => Promise<boolean>;
  abortSignal?: AbortSignal;
  onStep?: (step: StepReport) => void;
  onEnd?: (messages: UIMessage[]) => void | Promise<void>;
};

/** Runs one turn of the conversation. The chat route and the evals both call exactly this. */
export async function streamGenie(turn: GenieTurn): Promise<ReadableStream<UIMessageChunk>> {
  const mcp = await createMCPClient({
    transport: { type: "http", url: `${turn.origin}/mcp`, headers: { Authorization: `Bearer ${turn.bearer}` }, redirect: "error" },
  });
  try {
    return await run(turn, mcp);
  } catch (error) {
    await mcp.close();
    throw error;
  }
}

async function run(turn: GenieTurn, mcp: MCPClient): Promise<ReadableStream<UIMessageChunk>> {
  const [tools, profile] = await Promise.all([mcp.tools(), mcp.callTool({ name: "get_profile", arguments: {} })]);
  const me = profileOutput.parse(profile.structuredContent);

  const agent = new ToolLoopAgent({
    model: GENIE_MODEL,
    // Picking a dish needs little deliberation, and the wait is what people notice.
    reasoning: "low",
    instructions: instructionsFor(me, new Date()),
    tools: guardPlaceOrder(tools, turn),
    stopWhen: isStepCount(14),
    // Some models can't be told to use a tool while they reason, so those steps do without.
    prepareStep: ({ stepNumber, steps }) => {
      // "Review and order" is one preview, then words. Nothing in the cart can lead it elsewhere.
      if (wantsFreshPreview(turn.messages)) {
        return stepNumber === 0 ? { toolChoice: { type: "tool", toolName: "preview_order" }, reasoning: "none" } : { toolChoice: "none" };
      }
      // Any tool, not just the preview, because there may be a second dish to add first.
      return owesPreview(steps) ? { toolChoice: "required", reasoning: "none" } : undefined;
    },
    providerOptions: { gateway: { caching: "auto" } },
    onStepEnd: ({ usage, providerMetadata }) =>
      turn.onStep?.({ usage, costUsd: Number(providerMetadata?.gateway?.cost ?? 0) }),
  });

  const messages = withoutUnfinishedCalls(turn.messages);
  return await createAgentUIStream({
    agent,
    uiMessages: messages,
    originalMessages: messages,
    abortSignal: turn.abortSignal,
    // Reasoning is only valid inside the turn that produced it, so it isn't kept.
    sendReasoning: false,
    onEnd: async (end) => {
      await mcp.close();
      await turn.onEnd?.(end.messages);
    },
    onError: (error) => {
      console.error("Genie turn failed", error);
      return "Genie hit a problem and couldn't finish. Your cart is safe. Try again.";
    },
  });
}

/** Wraps the one tool that spends money, so it can't run without the user's yes. */
function guardPlaceOrder(tools: ToolSet, { messages, isLatest }: GenieTurn): ToolSet {
  const place = tools.place_order;
  return {
    ...tools,
    place_order: {
      ...place,
      execute: async (input: { confirmation_id?: unknown }, options: Parameters<NonNullable<typeof place.execute>>[1]) => {
        const refusal =
          whyNotPlace(messages, input?.confirmation_id) ??
          (isLatest && !(await isLatest()) ? "Not placed: the user has sent a newer message. End your turn." : null);
        if (refusal) {
          const error = { error: { code: "NEEDS_USER_YES", message: refusal } };
          return { isError: true, content: [{ type: "text", text: JSON.stringify(error) }] };
        }
        return await place.execute!(input, options);
      },
    } as typeof place,
  };
}
