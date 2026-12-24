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
