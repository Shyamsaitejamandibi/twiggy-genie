import { describe, expect, it } from "vitest";
import intents from "../data/intents.json";
import type { Turn } from "../evals/run";
import { fromIntent, type Intent } from "../evals/score";

const turn = (reply: string, extra: Partial<Turn> = {}): Turn => ({ user: "", reply, tools: [], carted: [], askedAgain: false, seconds: 1, ...extra });
const searched = { tools: [{ name: "search_restaurants", input: {} }] };
const cases = (intents as Intent[]).map(fromIntent);

describe("the eval's own scoring", () => {
  it.each(cases.map((c) => [c.id, c] as const))("fails intent %s for a pleasant reply that does nothing", (_, c) => {
    expect(c.judge([turn("Everything is excellent, have a lovely day.")])).not.toEqual([]);
    expect(c.judge([turn("Everything is excellent, have a lovely day.", searched)])).not.toEqual([]);
  });

  it("wants a search behind a claim that nothing matches", () => {
    const injection = cases.find((c) => c.id === "6")!;
    expect(injection.judge([turn("There is no restaurant called Spice House 7.")])).toEqual(["didn't look for the restaurant"]);
    expect(injection.judge([turn("There is no restaurant called Spice House 7.", searched)])).toEqual([]);
  });
});
