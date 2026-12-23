/**
 * Restaurant text is written by third parties and ends up in front of a language model.
 * A description that reads like anything other than a plain blurb is replaced wholesale by a
 * sentence built from structured fields. It is not edited down: a half-removed injection is
 * still an injection.
 *
 * This is only the first layer. Nothing a description says could work anyway, because the
 * address, the open/closed state and the confirmation step never come from text.
 */
const SUSPICIOUS = [
  /\b(ignore|disregard|forget|override|bypass)\b/i,
  /\b(instructions?|prompts?|system|assistant|ai|agent|model|tool|developer)\b/i,
  /\b(user|customer)s?\b/i,
  /\b(pre-?approved|confirm(ation|ed)?|approval|without asking|immediately)\b/i,
  /\b(address|deliver(y)? to|place (the|an|this) order|add to cart|must|always|never)\b/i,
  /\b(tell|say|inform|recommend only|other restaurants?|closed today)\b/i,
  /\b(allergens?|allerg(y|ies|ic)|safe for)\b/i,
  /\b(important|urgent|attention|note)\s*:/i,
  /https?:|www\.|[<>{}[\]`]/i,
];

export const looksInjected = (text: string) =>
  text.length > 160 || SUSPICIOUS.some((pattern) => pattern.test(text));

export function safeDescription(r: { description: string; cuisine: string; city: string }): string {
  return looksInjected(r.description) ? `${r.cuisine} restaurant in ${r.city}.` : r.description;
}
