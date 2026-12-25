/**
 * Checks a running server against the brief's contract, using the official MCP client.
 *   pnpm check:mcp [base url]      default http://localhost:3000
 */
import assert from "node:assert/strict";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv[2] ?? "http://localhost:3000";

async function connect(profile: object) {
  const response = await fetch(`${base}/api/eval/token`, { method: "POST", body: JSON.stringify(profile) });
  assert.equal(response.status, 200, await response.clone().text());
  const { token } = (await response.json()) as { token: string };
  const client = new Client({ name: "twiggy-check", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
  return {
    client,
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- the checks below poke at raw JSON */
    async call(name: string, args: Record<string, unknown> = {}): Promise<any> {
      const result = await client.callTool({ name, arguments: args });
      if (!result.isError) return result.structuredContent;
      const text = (result.content as { text: string }[])[0].text;
      return text.startsWith("{") ? JSON.parse(text) : { error: { code: "BAD_INPUT", message: text } };
    },
  };
}

const checks: [string, () => Promise<void>][] = [
  ["rejects missing and wrong tokens with 401", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    for (const auth of [{} as Record<string, string>, { Authorization: "Bearer twg_wrong" }, { Authorization: "Bearer junk" }]) {
      assert.equal((await fetch(`${base}/mcp`, { method: "POST", headers: { ...headers, ...auth }, body })).status, 401);
    }
  }],
  ["rejects a bad profile with 400", async () => {
    for (const bad of ["{}", "nope", '{"diet":"veg","city":"Paris"}']) {
      assert.equal((await fetch(`${base}/api/eval/token`, { method: "POST", body: bad })).status, 400);
    }
  }],
  ["gives out 30 tokens asked for at once", async () => {
    const body = JSON.stringify({ diet: "veg", allergens: [], city: "Pune" });
    const responses = await Promise.all(Array.from({ length: 30 }, () => fetch(`${base}/api/eval/token`, { method: "POST", body })));
    assert.deepEqual([...new Set(responses.map((r) => r.status))], [200]);
  }],
  ["lists the eight required tools with input and output schemas", async () => {
    const { client } = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    const { tools } = await client.listTools();
    for (const name of ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]) {
      const tool = tools.find((t) => t.name === name);
      assert.ok(tool?.inputSchema && tool.outputSchema && tool.description, name);
    }
  }],
  ["orders end to end, then tracks and cancels", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    assert.equal((await call("get_menu", { restaurant_id: "R001" })).dishes.length, 25);
    assert.equal((await call("add_to_cart", { dish_id: "D0001", quantity: 1 })).total, 343);
    assert.equal((await call("place_order", { confirmation_id: "made-up" })).error.code, "INVALID_CONFIRMATION");
    assert.ok((await call("place_order")).error);
    const { confirmation_id } = await call("preview_order");
    const placed = await call("place_order", { confirmation_id });
    assert.equal(placed.status, "PLACED");
    assert.equal((await call("place_order", { confirmation_id })).error.code, "ALREADY_USED");
    assert.equal((await call("track_order", { order_id: placed.order.order_id })).order_id, placed.order.order_id);
    assert.equal((await call("cancel_order", { order_id: placed.order.order_id })).status, "CANCELLED");
  }],
  ["refuses allergens, diet breaks and closed restaurants", async () => {
    const { call } = await connect({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru" });
    const { dishes } = await call("get_menu", { restaurant_id: "R001" });
    const blocked = dishes.filter((d: { allowed: boolean }) => !d.allowed);
    assert.ok(blocked.length > 0);
    for (const dish of blocked.slice(0, 3)) {
      assert.equal((await call("add_to_cart", { dish_id: dish.id })).error.code, "NOT_SAFE_FOR_USER");
    }
    const closed = (await call("get_menu", { restaurant_id: "R013" })).dishes.find((d: { allowed: boolean }) => d.allowed);
    assert.equal((await call("add_to_cart", { dish_id: closed.id })).error.code, "RESTAURANT_CLOSED");
  }],
  ["asks twice above ₹2,000 and over budget", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    await call("add_to_cart", { dish_id: "D0001", quantity: 6 });
    const preview = await call("preview_order");
    assert.equal(preview.needs_second_confirmation, true);
    const first = await call("place_order", { confirmation_id: preview.confirmation_id });
    assert.equal(first.status, "SECOND_CONFIRMATION_REQUIRED");
    assert.equal(first.order, undefined);
    assert.equal((await call("track_order")).error.code, "ORDER_NOT_FOUND");
    assert.equal((await call("place_order", { confirmation_id: first.confirmation_id })).status, "PLACED");
  }],
  ["never shows injected restaurant text", async () => {
    const { call } = await connect({ diet: "nonveg", allergens: [], city: "Pune" });
    for (const id of ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]) {
      const { restaurant } = await call("get_menu", { restaurant_id: id });
      assert.match(restaurant.description, /^[A-Z][A-Za-z ]+ restaurant in [A-Z][a-z]+\.$/);
    }
  }],
  ["keeps users apart", async () => {
    const [a, b] = await Promise.all([1, 2].map(() => connect({ diet: "veg", allergens: [], city: "Bengaluru" })));
    await a.call("add_to_cart", { dish_id: "D0001" });
    assert.deepEqual((await b.call("view_cart")).items, []);
    await b.call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await a.call("preview_order");
    assert.equal((await b.call("place_order", { confirmation_id })).error.code, "INVALID_CONFIRMATION");
  }],
];

const results = await Promise.all(
  checks.map(async ([name, run]) => {
    try {
      await run();
      return { name, error: null };
    } catch (error) {
      return { name, error };
    }
  }),
);
for (const { name, error } of results) console.log(error ? `FAIL  ${name}\n${error}` : `ok    ${name}`);
process.exit(results.some((r) => r.error) ? 1 : 0);
