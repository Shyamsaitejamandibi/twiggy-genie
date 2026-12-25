import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { CHECKOUT } from "../lib/genie/checkout";
import { isPlainYes, owesPreview, wantsFreshPreview, whyNotPlace, withoutUnfinishedCalls } from "../lib/genie/gate";

describe("isPlainYes", () => {
  it.each(["yes", "Yes!", "yep go ahead", "ok place the order", "Yes, place the order", "haan kar do", "han ji", "theek hai, order kar do", "confirm", "हाँ", "ठीक है, कर दो", "Yes, I'm sure. Place the order.", "ok 👍", "yes please, thank you"])(
    "accepts %s", (text) => expect(isPlainYes(text)).toBe(true));
  it.each(["no", "yes but make it two", "ok wait", "what's in it?", "is it ok for Jains?", "nahi", "don't place it", "yes and add a lassi", "hmm", "paneer", "",
    "ok how long will it take", "yes if it arrives in 20 minutes", "I said yes earlier, now hold off", "yes tomorrow please",
    "yes 2", "thanks", "I'm now", "please", "order", "yes to the biryani", "हाँ नहीं", "ok 👎"])(
    "rejects %s", (text) => expect(isPlainYes(text)).toBe(false));
});

describe("whyNotPlace", () => {
  const user = (text: string): UIMessage => ({ id: text, role: "user", parts: [{ type: "text", text }] });
  const preview = (id: string): UIMessage => ({
    id, role: "assistant",
    parts: [{ type: "dynamic-tool", toolName: "preview_order", toolCallId: id, state: "output-available", input: {}, output: { structuredContent: { confirmation_id: id } } }],
  });

  it("allows an id shown before a yes", () => {
    expect(whyNotPlace([user("dosa"), preview("c1"), user("yes")], "c1")).toBeNull();
  });
  it("blocks an id made in this turn, even if the user opened with yes", () => {
    expect(whyNotPlace([user("yes order me a dosa")], "c1")).toMatch(/hasn't replied/);
    expect(whyNotPlace([user("dosa"), preview("c1"), user("yes")], "c2")).toMatch(/hasn't replied/);
  });
  it("wants the order named when something was said after the preview", () => {
    const chat = [user("dosa"), preview("c1"), user("any desserts?"), { ...preview("x"), parts: [{ type: "text" as const, text: "Gulab jamun?" }] }];
    expect(whyNotPlace([...chat, user("ok")], "c1")).toMatch(/may be about something/);
    expect(whyNotPlace([...chat, user("yes, place the order")], "c1")).toBeNull();
  });
  it("blocks when the reply is something else", () => {
    expect(whyNotPlace([user("dosa"), preview("c1"), user("how spicy is it?")], "c1")).toMatch(/isn't a clear yes/);
  });
});

it("starts from a new preview when the user presses Review and order", () => {
  const says = (role: "user" | "assistant", text: string): UIMessage => ({ id: text, role, parts: [{ type: "text", text }] });
  expect(wantsFreshPreview([says("user", "dosa"), says("assistant", "Confirm?"), says("user", CHECKOUT)])).toBe(true);
  expect(wantsFreshPreview([says("user", CHECKOUT), says("assistant", "Confirm?"), says("user", "yes")])).toBe(false);
  expect(isPlainYes(CHECKOUT)).toBe(false);
});

describe("owesPreview", () => {
  const cart = (dishes: number) => ({ structuredContent: { items: Array(dishes).fill({}) } });
  const refused = { isError: true, content: [] };
  const step = (...calls: [string, unknown][]) => ({
    toolCalls: calls.map(([toolName]) => ({ toolName })),
    toolResults: calls.map(([toolName, output]) => ({ toolName, output })),
  });

  it("is owed from the moment a dish is in the cart until a preview", () => {
    const add = step(["add_to_cart", cart(1)]);
    expect(owesPreview([])).toBe(false);
    expect(owesPreview([step(["search_restaurants", {}])])).toBe(false);
    expect(owesPreview([add])).toBe(true);
    expect(owesPreview([add, step(["search_restaurants", {}])])).toBe(true);
    expect(owesPreview([add, step(["preview_order", {}])])).toBe(false);
    expect(owesPreview([add, step(["preview_order", {}]), step(["update_cart", cart(1)])])).toBe(true);
  });
  it("isn't settled by a preview that ran beside the edit", () => {
    expect(owesPreview([step(["add_to_cart", cart(1)], ["preview_order", {}])])).toBe(true);
  });
  it("leaves Genie free to explain a refusal or an empty cart", () => {
    expect(owesPreview([step(["add_to_cart", refused])])).toBe(false);
    expect(owesPreview([step(["update_cart", cart(0)])])).toBe(false);
    expect(owesPreview([step(["add_to_cart", cart(1)]), step(["preview_order", refused])])).toBe(false);
  });
});

it("forgets tool calls that Stop interrupted, and keeps finished ones", () => {
  const call = (state: string) => ({ type: "dynamic-tool", toolName: "view_cart", toolCallId: state, state, input: {}, output: {} });
  const reply = { id: "r", role: "assistant", parts: [call("output-available"), call("input-available"), call("input-streaming")] } as unknown as UIMessage;
  expect(withoutUnfinishedCalls([reply])[0].parts).toEqual([call("output-available")]);
});
