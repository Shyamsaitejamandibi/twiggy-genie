import { isToolUIPart, type UIMessage } from "ai";

/**
 * The human-in-the-loop check for Genie, in code rather than in the prompt.
 *
 * The MCP server guarantees that a confirmation id is real, fresh and matches the cart. It
 * can't know whether a person agreed, because a model could call preview_order and place_order
 * back to back. Genie can know: it sees the conversation. So place_order runs only when
 *   1. the id was shown in an earlier turn, meaning the user has replied since, and
 *   2. that reply is a plain yes.
 * A false "no" costs one more question. A false "yes" costs a wrong order.
 */
const YES =
  /\b(yes|yess+|yep|yeah|yup|sure|ok|okay|confirm(ed)?|go ahead|go for it|place (it|the order|my order)|order it|do it|proceed|absolutely|definitely|haa?n?|ji|theek|thik|kar ?do|kardo|mangwa ?(do|lo)|manga ?(do|lo)|order kar(o| ?do))\b|हाँ|हां|ठीक|कर दो/i;
const BUT =
  /\b(no|nope|not|don'?t|do not|never|nahi|nahin|mat|cancel|wait|ruk(o|na)?|stop|instead|but|except|change|swap|replace|remove|add|make it|lekin|par|badal)\b|\?|नहीं|मत/i;

export function isPlainYes(text: string): boolean {
  return text.length <= 120 && YES.test(text) && !BUT.test(text);
}

export const textOf = (message: UIMessage | undefined) =>
  message?.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim() ?? "";

/** Confirmation ids that appeared in tool results in these messages. */
export function confirmationIdsIn(messages: UIMessage[]): Set<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== "output-available") continue;
      const id = (part.output as { structuredContent?: { confirmation_id?: unknown } } | null)?.structuredContent?.confirmation_id;
      if (typeof id === "string") ids.add(id);
    }
  }
  return ids;
}

/** Null if the order may go through, otherwise what to tell the model. */
export function whyNotPlace(messages: UIMessage[], confirmationId: unknown): string | null {
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  if (typeof confirmationId !== "string" || !confirmationIdsIn(messages.slice(0, lastUser)).has(confirmationId)) {
    return "Not placed: the user hasn't replied since this preview. Show them the order and ask for a yes, then end your turn.";
  }
  if (!isPlainYes(textOf(messages[lastUser]))) {
    return "Not placed: the user's last message isn't a clear yes. Deal with what they said, then ask them to reply yes to confirm.";
  }
  return null;
}
