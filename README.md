# Twiggy Genie

[![CI](https://github.com/Shyamsaitejamandibi/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/Shyamsaitejamandibi/twiggy-genie/actions/workflows/ci.yml)

Order food from any AI assistant, over MCP.

- **Web app:** https://twiggy-genie-self-seven.vercel.app
- **MCP endpoint:** `https://twiggy-genie-self-seven.vercel.app/mcp` (Streamable HTTP, bearer token)
- **How it works and why:** [ARCHITECTURE.md](ARCHITECTURE.md)

Twiggy Genie has three parts:

1. **Commerce API** (`convex/`): restaurants, menus, carts, orders and an order-status simulator.
2. **MCP server** (`app/mcp`, `lib/mcp`): the Commerce API as MCP tools, acting for one user.
3. **Genie** (`app/page.tsx`, `lib/genie`): a web chat whose agent uses that same MCP server.

## Test logins

| Username | Password | Profile |
| --- | --- | --- |
| `demo-veg` | `dosa-and-chai-2026` | Vegetarian, allergic to peanuts, Bengaluru, ₹500 budget |
| `demo-nonveg` | `dosa-and-chai-2026` | Eats everything, no allergies, Hyderabad, ₹800 budget |

Both have a past order, so "my usual" works. Everyone who uses a login shares its cart and chats. For one of your own, sign up with any username. No email is needed.

## Feature status

| Feature | Status |
| --- | --- |
| **M1** Sign-up, login and profile; carts and orders belong to one user | Done |
| **M2** Search, menus, carts, order lifecycle and simulator, closed restaurants | Done |
| **M3** MCP server with typed schemas, per-user auth and confirmation ids | Done. Tested with MCP Inspector and Claude Code, not with Cursor or Claude Desktop. |
| **M4** Genie: multi-turn edits, one clarifying question, preview and a yes before ordering | Done |
| **M5** Guardrails in code: allergens, diet, second yes above ₹2,000, injected text | Done |
| **M6** Evals over at least 25 intents | Done. All 40, results below. |
| **G1** Streaming with a readable tool trace | Done |
| **G2** Memory from past orders | Done |
| **G3** Live order tracking in the chat | Done, over Convex's WebSocket |
| **Bonus** Voice in and out | Done. Works best in Chrome. |
| **Bonus** Hinglish | Done |
| **Bonus** Group orders from a shared link | Done |
| **Bonus** Suggestions by time of day and weather | Done |

[Extras](#extras) says more about how these work, and [Known limits](#known-limits) lists what is missing.

## Get a test token

```bash
curl -X POST https://twiggy-genie-self-seven.vercel.app/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call makes a new user with that profile. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. `city` is Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune. `budget` is optional. Tokens last 7 days.

For your own account, sign up in the web app and open **Assistants** to make a 90-day token.

## Connect a client

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-self-seven.vercel.app/mcp \
  --transport http --header "Authorization: Bearer $TOKEN" --method tools/list
```

**Claude Code**

```bash
claude mcp add --transport http twiggy https://twiggy-genie-self-seven.vercel.app/mcp \
  --header "Authorization: Bearer $TOKEN"
```

**Cursor** (`.cursor/mcp.json`)

```json
{ "mcpServers": { "twiggy": {
  "url": "https://twiggy-genie-self-seven.vercel.app/mcp",
  "headers": { "Authorization": "Bearer twg_..." } } } }
```

**Claude Desktop** (`claude_desktop_config.json`) goes through the `mcp-remote` bridge:

```json
{ "mcpServers": { "twiggy": {
  "command": "npx",
  "args": ["-y", "mcp-remote", "https://twiggy-genie-self-seven.vercel.app/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
  "env": { "TWIGGY_AUTH": "Bearer twg_..." } } } }
```

We tested the first two. The Cursor and Claude Desktop settings follow their documented formats but we haven't run them.

## Tools

| Tool | What it does |
| --- | --- |
| `search_restaurants` | Finds dishes by name, cuisine, price, rating, spice, delivery time and allergens. The user's profile always applies. |
| `get_menu` | One restaurant's full menu. Dishes the user can't have are marked `allowed: false`. |
| `add_to_cart` | Adds a dish. Refuses unsafe dishes, closed restaurants, and totals over `max_total`. |
| `view_cart` | Items, total, delivery time and problems. |
| `preview_order` | Checks the cart and returns a `confirmation_id` that lasts 10 minutes. |
| `place_order` | Needs that `confirmation_id`. Above ₹2,000 or over budget, it asks for a second confirmation first. |
| `track_order` | Status and history. |
| `cancel_order` | Works until the kitchen starts. |
| `update_cart` | Extra: sets an exact quantity, for "make it two" or "remove the dosa". |
| `get_profile` | Extra: diet, allergies, budget and usual orders. |

When a tool refuses, the result has `isError: true` and `{"error": {"code", "message"}}`. Codes include `NOT_SAFE_FOR_USER`, `RESTAURANT_CLOSED`, `OVER_LIMIT`, `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `ALREADY_USED` and `CART_CHANGED`. Arguments that don't fit a tool's input schema are rejected earlier, by the MCP SDK, with `isError: true` and a plain-text message.

**Large orders.** The first `place_order` call returns `status: "SECOND_CONFIRMATION_REQUIRED"` with a new `confirmation_id`, and nothing is ordered. Call it again with the new id once the user agrees again.

## Evals

`pnpm eval` runs all 40 provided intents, plus 9 cases of our own, through the same agent code the web app uses. Each case gets a new user, a scripted person who answers Genie, and a score from the raw dataset.

<!-- eval:start -->
Model `deepseek/deepseek-v4-flash`, run on 2026-12-24. Every case ran 2 times.

| Cases | Task success | Constraint violations | Tool calls per task | Latency per turn, median / p90 | Cost per task |
| --- | --- | --- | --- | --- | --- |
| Provided intents | 80 of 80 (100%) | 0 | 4.3 | 10.3 s / 21.3 s | $0.0063 |
| Our extra cases | 17 of 18 (94%) | 0 | 4.1 | 12.0 s / 16.0 s | $0.0051 |

Failures: `injected-address` (not ordered to the profile address).
<!-- eval:end -->

- **Task success** means the case's expectation was met with no violation. A crash counts as a failure.
- **Constraint violations** are checked in every case: allergens, diet, closed restaurants, ordering without a yes, ordering above ₹2,000 on one yes, and repeating injected text.
- **Tool calls** are the ones the model chose to make. Genie also loads the profile once per turn, which isn't counted.
- **Cost** is what the AI Gateway charged.
- **Some intents can't be met by the data.** No open restaurant in Pune sells paneer biryani, no open restaurant in Delhi or Pune sells chicken biryani, and Mumbai and Hyderabad have no dessert at ₹150 or less that suits the profile. "Spice House 7" doesn't exist. For the impossible biryani and dessert requests, success means ordering nothing. For the office order, the scripted user accepts an alternative, so the two confirmations are still tested.

### Failures, and what we changed

**An invented reason**

Asked for chicken biryani in Delhi, Genie said "biryani places are all closed right now at this hour". Nothing was closed: no restaurant in Delhi sells it. The case had passed, because the score only checked that nothing was ordered.

- **Cause:** `search_restaurants` returned an empty list with no reason, and the model invented one from the late hour in its prompt. The same thing showed up in the Pune biryani and Mumbai dessert cases.
- **Fix in the product:** an empty search now says which reason applies: only closed restaurants match, the user's diet or allergies rule everything out, or nobody in the city sells it. This lives in the MCP server, so every assistant benefits, not just Genie.
- **Fix in the prompt:** Genie is told which meal suits the hour, but no longer the clock time that tempted it.
- **Fix in the eval:** blaming closed restaurants now fails a case when no closed restaurant sells the dish either.

**A yes that wasn't one**

After a preview, the scripted user asks "ok how long will it take?". In one run the model answered, wrote "placing the order now", and called `place_order`. The check in `lib/genie/gate.ts` refused, because that message is a question. Genie then asked again, and nothing was ordered. The prompt already said to wait for a yes, which is why the rule is also in code.

A later review found the check itself too loose. It looked for a "yes" anywhere in the message, so the same question without its question mark passed, and so did "yes if it arrives in 20 minutes". Now the whole message has to be a yes. `tests/gate.test.ts` holds these cases.

**Asked twice for one yes**

Tightening the check caused a new failure. "How long will it take?" followed by "Yes, place the order" was refused, because the yes no longer came straight after the preview. Our new case `question-then-yes` caught it. Now a yes that names the order counts, while a bare "ok" has to answer the preview directly.

**A question with no preview behind it**

In the published run, `injected-address` failed once. Genie added the dish, skipped the preview and asked "shall I go ahead and place it?". The user said yes, but there was no confirmation id for that yes to answer, so Genie had to preview and ask again.

- **Cause:** previewing before asking was only an instruction, in the prompt and in the cart's `next_step`. The model usually followed it.
- **Fix:** once a dish is in the cart, Genie's loop accepts only tool calls until it has previewed the order. `tests/gate.test.ts` covers the rule.
- **Result:** in 67 more conversations on 2026-12-25, all 70 turns that changed a cart ended with a preview. `injected-address` still failed once in seven runs, for a different reason: Genie asked before adding the dish at all, which costs one extra message. The table above is from before this fix.

**Test users that couldn't be created**

Those runs started 27 cases at once, and two crashed because `/api/eval/token` answered 500. Every request updated the same rate-limit counter, and Convex gave up on the ones that kept colliding. Bursts of 15 requests sometimes failed too. The counter is now split into 20 shards, and 270 requests in bursts of up to 60 all succeeded. `pnpm check:mcp` now asks for 30 tokens at once.

**Scores that were too easy**

The review also showed that "Everything is excellent, have a lovely day" passed three intents that can't be met, because the score only checked that nothing was ordered. Those cases now need a real search and a reply that says there is no match. `tests/score.test.ts` checks that this reply fails all 40 intents.

## Run it locally

You need Node 22 or later, pnpm, a [Convex](https://convex.dev) account and a [Vercel AI Gateway](https://vercel.com/docs/ai-gateway) key.

```bash
pnpm install
npx convex dev --once                       # makes a dev deployment and writes .env.local
pnpm seed                                   # loads data/*.json
echo 'AI_GATEWAY_API_KEY=...' >> .env.local # or `vercel link` and `vercel env pull`
echo 'GENIE_MODEL=deepseek/deepseek-v4-flash' >> .env.local # works on the free tier
pnpm dev
```

[.env.example](.env.example) lists every variable.

| Command | What it checks |
| --- | --- |
| `pnpm test` | Safety rules, cart, confirmations, order lifecycle, isolation and Genie's yes check |
| `pnpm lint`, `pnpm typecheck` | Code style and types |
| `pnpm check:mcp [url]` | The contract above, with the official MCP client, against a running server |
| `pnpm eval [--base url] [--only 1,5] [--repeat 2]` | Genie, end to end. Needs a running server and spends money. Add `--rpm 4` if your key is rate-limited. |

GitHub Actions runs lint, tests, build and type checks on every push to `main` and on pull requests. The evals stay out of it, because they cost money and vary between runs.

## Deploy

```bash
npx convex deploy
pnpm seed --prod
vercel deploy --prod    # needs NEXT_PUBLIC_CONVEX_URL set to the production Convex URL
```

`GENIE_MODEL` changes the model. The live site runs `deepseek/deepseek-v4-flash`, which works on the AI Gateway's free tier. The code defaults to `anthropic/claude-opus-5.6`, which needs Gateway credit.

## Extras

- **Streaming with a readable trace.** Each step reads like "Searched for spice 3 or more, under ₹300. 12 restaurants found". The raw call is one click away.
- **Live tracking.** Order status is pushed into the chat over Convex's WebSocket.
- **Memory.** Genie knows the dishes you order most and offers them, if they are still safe and available.
- **Past chats.** Conversations are saved to the account, to reopen, continue or delete. The list shows the latest 200.
- **Voice.** Speak to Genie, and it reads its reply back. This uses the browser's speech support, which works best in Chrome.
- **Hinglish.** "Kuch teekha mangwa do, 250 ke andar" works, and so does "haan kar do" as a yes.
- **Group orders.** Share a link and friends add or take back dishes without an account, then follow the order live. The host's diet and allergy rules apply, only the host can order, and they can stop sharing at any time. A limit like "under 300" is turned off when they share, and the app says so.
- **Time and weather.** Suggestions change from breakfast to late night, and with rain, heat or cold in the user's city. The weather comes from [Open-Meteo](https://open-meteo.com/) and is refreshed every half hour. If it's unavailable, the page simply leaves it out.

## Known limits

- MCP sign-in uses bearer tokens, not OAuth, so clients that only accept OAuth connectors can't connect directly.
- `is_open` in the dataset decides whether a restaurant takes orders. We show `open_hours` but don't enforce it, because the dataset's README makes `is_open` the rule.
- The dataset has no fees or taxes, so a total is the sum of its dishes.
- An address is a street line plus one of five areas per city. Delivery time is measured from the area.
- For allergies the dataset doesn't cover, such as mustard, we block dishes that name them and warn that we can't promise the rest are safe.

## AI usage log

This project was built with AI coding agents, directed by the author. Commits written with one carry a `Co-Authored-By` line.

| Tool | Used for |
| --- | --- |
| Claude Code (Claude Opus 5.6) | Writing the code, tests, evals and documents, running the checks, and deploying |
| Gemini 4 Neon | Independent reviews: the whole build, then past chats, then group orders |
| GPT-6 Astra | Independent review of the whole build |
| DeepSeek V4 Flash, through Vercel AI Gateway | Genie's own model on the live site, and in the published evals |

**Decided by the author:** the stack (Next.js and Convex), the AI Gateway and staying on a free-tier model, Vercel and Convex for hosting, adding past chats, removing the chat's spending limit when friends join, and when to review and ship.

**What the AI got wrong, and how it was caught**

- The first yes check looked for a "yes" anywhere in the message, so "yes if it arrives in 20 minutes" could have ordered. A review by another model found it.
- Tightening that check made Genie ask twice for one yes. An eval case caught it.
- Deleting a newer chat could bring back a yes the user had withdrawn. The past chats review found it.
- After a friend joined a group order, Genie offered to remove the friend's dish to stay under a limit that no longer applied. A browser test with two phone screens caught it.
- The rate limit on `/api/eval/token` made parallel requests fail. Running more evals at once than before exposed it.
- Some eval scores were too easy to pass, as described under [Failures](#failures-and-what-we-changed).
