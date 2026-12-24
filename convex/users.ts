import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { findCart, getRestaurant } from "./lib/cart";
import { refuse } from "./lib/errors";
import { blockReasons, normalizeAllergens, unverifiableAllergens } from "./lib/food";
import { limits } from "./lib/limits";
import { addressIn, CITIES, PLACES, resolveCity } from "./lib/places";
import { findUser, requireUser, tokenArg } from "./lib/session";
import { vDiet } from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Convex Auth calls this at sign-up. The person fills in the real profile right after. */
export const createUser = internalMutation({
  args: { method: v.object({ name: v.literal("usernamePassword"), profile: v.object({}) }) },
  returns: v.id("users"),
  handler: async (ctx) =>
    ctx.db.insert("users", {
      // The strictest common diet until they say otherwise.
      diet: "veg",
      allergens: [],
      city: CITIES[0],
      address: addressIn(CITIES[0]),
      onboarded: false,
    }),
});

/** What they usually order: past dishes that are still safe for them and available now. */
async function usuals(ctx: QueryCtx, user: Doc<"users">) {
  const orders = await ctx.db
    .query("orders")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .order("desc")
    .take(30);
  const counts = new Map<string, number>();
  for (const order of orders) {
    if (order.status === "CANCELLED") continue;
    for (const { dishId } of order.lines) counts.set(dishId, (counts.get(dishId) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const found = [];
  for (const [dishId, timesOrdered] of top) {
    const dish = await ctx.db.query("dishes").withIndex("by_publicId", (q) => q.eq("publicId", dishId)).unique();
    const restaurant = dish && (await getRestaurant(ctx, dish.restaurantId));
    if (!dish || !restaurant?.isOpen || restaurant.city !== user.city) continue;
    if (blockReasons(dish, user.diet, user.allergens).length) continue;
    found.push({
      dishId,
      name: dish.name,
      price: dish.price,
      timesOrdered,
      restaurant: { id: restaurant.publicId, name: restaurant.name },
    });
  }
  return found.slice(0, 4);
}

/** The caller's profile, or null when signed out. */
export const me = query({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const user = await findUser(ctx, token);
    if (!user) return null;
    return {
      id: user._id,
      diet: user.diet,
      allergens: user.allergens,
      unverifiable: unverifiableAllergens(user.allergens),
      city: user.city,
      address: user.address.line,
      budget: user.budget ?? null,
      onboarded: user.onboarded,
      usuals: await usuals(ctx, user),
    };
  },
});

function checkedBudget(budget: number | null | undefined): number | undefined {
  if (budget === null || budget === undefined) return undefined;
  if (!Number.isFinite(budget) || budget <= 0) throw refuse("BAD_PROFILE", "Budget must be more than zero.");
  return budget;
}

/** Web only: an assistant holding an MCP token must not be able to loosen the profile. */
export const updateProfile = mutation({
  args: {
    diet: vDiet,
    allergens: v.array(v.string()),
    city: v.string(),
    locality: v.string(),
    line: v.string(),
    budget: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (!PLACES[args.city]?.some((p) => p.name === args.locality)) {
      throw refuse("BAD_PROFILE", "Pick a city and area from the list.");
    }
    if (args.line.length > 120 || args.allergens.length > 20) throw refuse("BAD_PROFILE", "That is too long.");
    await ctx.db.patch("users", user._id, {
      diet: args.diet,
      allergens: normalizeAllergens(args.allergens),
      city: args.city,
      address: addressIn(args.city, args.locality, args.line),
      budget: checkedBudget(args.budget),
      onboarded: true,
    });
    // A preview shows the address and delivery time, so a yes to it doesn't cover the new ones.
    const cart = await findCart(ctx, user);
    if (cart) await ctx.db.patch("carts", cart._id, { version: cart.version + 1 });
  },
});

const isHash = (hash: string) => /^[0-9a-f]{64}$/.test(hash);

/** Behind POST /api/eval/token: a fresh user with the given profile. Contract: see README. */
export const createEvalUser = mutation({
  args: {
    diet: vDiet,
    allergens: v.array(v.string()),
    city: v.string(),
    budget: v.optional(v.number()),
    tokenHash: v.string(),
  },
  handler: async (ctx, args) => {
    const { ok } = await limits.limit(ctx, "evalToken");
    if (!ok) throw refuse("RATE_LIMITED", "Too many test users were created. Try again in a minute.");
    const city = resolveCity(args.city);
    if (!city) throw refuse("BAD_PROFILE", `Unknown city. Use one of: ${CITIES.join(", ")}.`);
    if (!isHash(args.tokenHash) || args.allergens.length > 20) throw refuse("BAD_PROFILE", "Bad token hash or allergens.");
    const userId = await ctx.db.insert("users", {
      diet: args.diet,
      allergens: normalizeAllergens(args.allergens),
      city,
      address: addressIn(city),
      budget: checkedBudget(args.budget),
      onboarded: true,
      isEval: true,
    });
    await ctx.db.insert("apiTokens", {
      userId,
      hash: args.tokenHash,
      label: "eval",
      expiresAt: Date.now() + 7 * DAY_MS,
    });
  },
});

/** The browser makes the token and sends only its hash, so we never see the token itself. */
export const createToken = mutation({
  args: { tokenHash: v.string(), label: v.string() },
  handler: async (ctx, { tokenHash, label }) => {
    const user = await requireUser(ctx);
    if (!isHash(tokenHash)) throw refuse("BAD_TOKEN", "Bad token hash.");
    const mine = await ctx.db.query("apiTokens").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    if (mine.length >= 10) throw refuse("TOO_MANY_TOKENS", "Revoke a token before making another.");
    await ctx.db.insert("apiTokens", {
      userId: user._id,
      hash: tokenHash,
      label: label.trim().slice(0, 40) || "Assistant",
      expiresAt: Date.now() + 90 * DAY_MS,
    });
  },
});

export const listTokens = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db.query("apiTokens").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    return rows.map((t) => ({ id: t._id, label: t.label, expiresAt: t.expiresAt }));
  },
});

export const revokeToken = mutation({
  args: { id: v.id("apiTokens") },
  handler: async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get("apiTokens", id);
    if (row?.userId === user._id) await ctx.db.delete("apiTokens", id);
  },
});
