import { isToolUIPart, type UIMessage } from "ai";
import { CHECKOUT } from "./checkout";

/**
 * The human-in-the-loop check for Genie, in code rather than in the prompt.
 *
 * The MCP server guarantees that a confirmation id is real, fresh and matches the cart. It
 * can't know whether a person agreed, because a model could call preview_order and place_order
 * back to back. Genie can know: it sees the conversation. So place_order runs only when
 *   1. the id was shown in an earlier turn, meaning the user has replied since,
 *   2. that reply is a plain yes, and
 *   3. it is a yes to the order: it answers the preview directly, or it says "place the order".
 *      After a chat about desserts, "ok" could mean anything.
 * A false "no" costs one more question. A false "yes" costs a wrong order.
 */
const YES = [
  "yes", "yess+", "yep", "yeah", "yup", "sure", "ok", "okay", "confirm(ed)?", "go ahead", "go for it", "do it", "order it",
  "place (it|(the|my|this) order)", "proceed", "absolutely", "definitely",
  "haa?n?", "ji", "theek", "thik", "kar ?(do|de)", "(mangwa|manga) ?(do|lo)", "order kar(o| ?do)?",
  "हाँ", "हां", "जी", "ठीक", "कर दो",
];
/** Words that can sit next to a yes without changing it. */
const POLITE = ["please", "pl[sz]", "thanks", "thank you", "i'?m", "i", "now", "and", "then", "great", "perfect", "genie", "bhai", "yaar", "hai", "है"];
const PLAIN_YES = new RegExp(`^(?=(?:.* )?(?:${YES.join("|")})(?: |$))(?:(?:${[...YES, ...POLITE].join("|")})(?: |$))+$`);

/**
 * True only if the whole message is a yes. Looking for a "yes" inside a longer message isn't
 * enough: "yes if it comes by 8" and "ok how long will it take" both contain one.
 */
export function isPlainYes(text: string): boolean {
  if (text.length > 120 || /[?？]/.test(text)) return false;
  const words = text.toLowerCase().replaceAll("’", "'").replace(/(?!')[\s\p{P}👍🙏]+/gu, " ").trim();
  return PLAIN_YES.test(words);
}

export const textOf = (message: UIMessage | undefined) =>
  message?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim() ?? "";

/** Confirmation ids that appeared in a reply's tool results. */
function confirmationIdsIn(message: UIMessage | undefined): string[] {
  if (message?.role !== "assistant") return [];
  return message.parts.flatMap((part) => {
    if (!isToolUIPart(part) || part.state !== "output-available") return [];
    const id = (part.output as { structuredContent?: { confirmation_id?: unknown } } | null)?.structuredContent?.confirmation_id;
    return typeof id === "string" ? [id] : [];
  });
}

/**
 * True if the user just pressed "Review and order". The cart may have changed since the last
 * preview, for instance because a friend added a dish, so this reply has to start with a new one.
 */
export const wantsFreshPreview = (messages: UIMessage[]) => textOf(messages.findLast((m) => m.role === "user")) === CHECKOUT;

type StepSoFar = { toolCalls: readonly { toolName: string }[]; toolResults: readonly { toolName: string; output: unknown }[] };

/**
 * True if this turn has put dishes in the cart and not previewed them since. Asking "shall I
 * place it?" at that point wastes the user's yes, because there is no confirmation id for it
 * to answer. Trying to preview is enough: if it's refused, Genie has to be free to say why.
 */
export function owesPreview(steps: readonly StepSoFar[]): boolean {
  let owes = false;
  for (const { toolCalls, toolResults } of steps) {
    const edits = toolResults.flatMap(({ toolName, output }) => {
      const cart = (output as { structuredContent?: { items?: unknown[] } } | null)?.structuredContent;
      return (toolName === "add_to_cart" || toolName === "update_cart") && cart?.items ? [cart.items.length] : [];
    });
    // Tools in one step run side by side, so a preview next to an edit may have missed it.
    if (edits.length) owes = edits.some((dishes) => dishes > 0);
    else if (toolCalls.some((call) => call.toolName === "preview_order")) owes = false;
  }
  return owes;
}

/** Null if the order may go through, otherwise what to tell the model. */
export function whyNotPlace(messages: UIMessage[], confirmationId: unknown): string | null {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  const shown = messages.slice(0, lastUser).findLastIndex((m) => typeof confirmationId === "string" && confirmationIdsIn(m).includes(confirmationId));
  if (shown === -1) {
    return "Not placed: the user hasn't replied since this preview. Show them the order and ask for a yes, then end your turn.";
  }
  const reply = textOf(messages[lastUser]);
  if (!isPlainYes(reply)) {
    return "Not placed: the user's last message isn't a clear yes. Deal with what they said. The cart may have changed since that preview, so call preview_order before you mention the order or its total, then ask for a yes.";
  }
  if (shown !== lastUser - 1 && !/\b(place|order|confirm)/i.test(reply)) {
    return "Not placed: that yes may be about something said after the preview. Call preview_order, show them the order again, ask for a yes, then end your turn.";
  }
  return null;
}

/**
 * Drops tool calls that never finished, which is what pressing Stop leaves behind. Models
 * reject a history that has a call without a result, so one would break every later turn.
 */
export const withoutUnfinishedCalls = (messages: UIMessage[]): UIMessage[] =>
  messages.map((message) => ({
    ...message,
    parts: message.parts.filter((p) => !isToolUIPart(p) || p.state === "output-available" || p.state === "output-error"),
  }));
