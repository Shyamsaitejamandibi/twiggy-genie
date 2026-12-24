import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { editCart, ensureCart, getRestaurant, readCart } from "./lib/cart";
import { refuse } from "./lib/errors";
import { blockReasons } from "./lib/food";
import { limits } from "./lib/limits";
import { requireUser, tokenArg } from "./lib/session";

/**
 * Group orders. Whoever holds the link can add dishes to the host's cart and take back dishes
 * under a friend's name, nothing else: they can't see the host's address or touch the host's
 * dishes, and only the host can preview and place. The host's diet and allergy rules apply to
 * everything in the cart.
 */
async function openGroup(ctx: QueryCtx, code: string) {
  const cart = await ctx.db.query("carts").withIndex("by_shareCode", (q) => q.eq("shareCode", code)).unique();
  const host = cart && (await ctx.db.get("users", cart.userId));
  return cart && host ? { cart, host } : null;
}

const MAX_FRIENDS = 12;
const MAX_DISHES_PER_FRIEND = 10;

/**
 * Friends' names reach a language model along with the cart, so a name has no room for a
 * sentence: two words of letters and digits.
 */
function friendName(raw: string): string {
  const name = raw.replace(/[^\p{L}\p{M}\p{N} .'-]/gu, " ").replace(/\s+/g, " ").trim();
  if (!/\p{L}/u.test(name)) throw refuse("NAME_NEEDED", "Enter your name so the host knows whose dish it is.");
  if (name.length > 24 || name.split(" ").length > 2) throw refuse("NAME_TOO_LONG", "Use a short name, like Priya or Priya S.");
  return name;
}

/** Why nothing can be added right now, without saying where the host is. */
async function whyPaused(ctx: QueryCtx, host: Doc<"users">, cart: Doc<"carts">): Promise<string | null> {
  const restaurant = cart.restaurantId ? await getRestaurant(ctx, cart.restaurantId) : null;
  if (!restaurant?.isOpen) return "The restaurant has closed, so dishes can't be added.";
  if (restaurant.city !== host.city) return "This restaurant can't deliver to the host any more, so dishes can't be added.";
  return null;
}

/**
 * Turns sharing on, and turns off a limit like "under 300" from the chat. That was for the
 * host's own meal, and would leave friends no room. It takes the host's own click, because no
 * MCP tool shares a cart, and the host still sees the full total before saying yes.
 * The caller supplies the code because browsers have better randomness.
 */
export const share = mutation({
  args: { ...tokenArg, code: v.string() },
  handler: async (ctx, { token, code }) => {
    const user = await requireUser(ctx, token);
    if (!/^[a-z0-9]{16,40}$/.test(code)) throw refuse("BAD_CODE", "Bad share code.");
    const cart = await ensureCart(ctx, user);
    if (!cart.lines.length) throw refuse("CART_EMPTY", "Add a dish first so your friends know which restaurant it is.");
    if (!cart.shareCode) {
      const paused = await whyPaused(ctx, user, cart);
      if (paused) throw refuse("CART_NOT_ORDERABLE", "This restaurant can't take your order right now, so there is nothing to share.");
      if (await openGroup(ctx, code)) throw refuse("BAD_CODE", "Try again.");
    }
    const shareCode = cart.shareCode ?? code;
    await ctx.db.patch("carts", cart._id, { shareCode, maxTotal: undefined });
    return shareCode;
  },
});

/** Ends the link. What friends already added stays, for the host to keep or remove. */
export const stop = mutation({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const cart = await ensureCart(ctx, await requireUser(ctx, token));
    await ctx.db.patch("carts", cart._id, { shareCode: undefined });
  },
});

/** What friends see: the open cart, then the order it became. Null once the host ends it. */
export const view = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const group = await openGroup(ctx, code);
    if (!group) {
      const order = await ctx.db.query("orders").withIndex("by_shareCode", (q) => q.eq("shareCode", code)).first();
      return order && {
        state: "placed" as const,
        status: order.status,
        restaurant: { name: order.restaurantName },
        total: order.total,
        items: order.lines.map(({ dishId, name, quantity, addedBy }) => ({ dishId, name, quantity, addedBy })),
        menu: [],
      };
    }
    const { cart, host } = group;
    const summary = await readCart(ctx, host, cart);
    const dishes = cart.restaurantId
      ? await ctx.db.query("dishes").withIndex("by_restaurant", (q) => q.eq("restaurantId", cart.restaurantId!)).collect()
      : [];
    return {
      state: "open" as const,
      paused: await whyPaused(ctx, host, cart),
      restaurant: { name: summary.restaurant?.name ?? "the restaurant" },
      total: summary.total,
      items: summary.items.map(({ dishId, name, quantity, addedBy }) => ({ dishId, name, quantity, addedBy })),
      menu: dishes
        .filter((d) => blockReasons(d, host.diet, [...host.allergens, ...cart.avoid]).length === 0)
        .map((d) => ({ id: d.publicId, name: d.name, price: d.price, vegType: d.vegType, spiceLevel: d.spiceLevel })),
    };
  },
});

/** The cart's own refusals talk to the host's assistant. Friends get these instead. */
const TO_FRIENDS: Record<string, string> = {
  NOT_SAFE_FOR_USER: "That dish doesn't fit the host's diet or allergies. Pick another.",
  OVER_LIMIT: "That would go over the host's spending limit. Pick something cheaper, or ask them to raise it.",
  CART_FULL: "The cart is full. Ask the host to order, or to remove something.",
  DISH_NOT_FOUND: "That dish isn't on this menu.",
  DIFFERENT_RESTAURANT: "That dish isn't on this menu.",
  OUT_OF_AREA: "This restaurant can't deliver to the host any more.",
  RESTAURANT_CLOSED: "The restaurant has closed, so dishes can't be changed.",
};

async function editAsFriend(
  ctx: MutationCtx, group: { host: Doc<"users"> }, mode: "add" | "set", edit: { dishId: string; quantity: number; addedBy: string },
) {
  try {
    await editCart(ctx, group.host, mode, edit);
  } catch (error) {
    const reason = error instanceof ConvexError ? (error.data as { code: string }).code : "";
    throw TO_FRIENDS[reason] ? refuse(reason, TO_FRIENDS[reason]) : error;
  }
}

async function joinGroup(ctx: MutationCtx, code: string) {
  const { ok } = await limits.limit(ctx, "groupAdd", { key: code });
  if (!ok) throw refuse("RATE_LIMITED", "Slow down a little and try again.");
  const group = await openGroup(ctx, code);
  if (!group) throw refuse("GROUP_CLOSED", "This group order is closed.");
  return group;
}

export const add = mutation({
  args: { code: v.string(), name: v.string(), dishId: v.string(), quantity: v.number() },
  handler: async (ctx, { code, name, dishId, quantity }) => {
    const group = await joinGroup(ctx, code);
    const paused = await whyPaused(ctx, group.host, group.cart);
    if (paused) throw refuse("GROUP_PAUSED", paused);

    const addedBy = friendName(name);
    // One person with the link shouldn't be able to crowd everyone else out.
    const friends = new Set(group.cart.lines.flatMap((l) => l.addedBy ?? []));
    if (friends.size >= MAX_FRIENDS && !friends.has(addedBy)) throw refuse("GROUP_FULL", `A group order takes up to ${MAX_FRIENDS} friends.`);
    const theirs = group.cart.lines.reduce((sum, l) => sum + (l.addedBy === addedBy ? l.quantity : 0), 0);
    if (theirs + quantity > MAX_DISHES_PER_FRIEND) throw refuse("BAD_QUANTITY", `Each friend can add up to ${MAX_DISHES_PER_FRIEND} dishes.`);

    await editAsFriend(ctx, group, "add", { dishId, quantity, addedBy });
  },
});

/** Takes back one of a friend's dishes. The host's own dishes have no name, so they are out of reach. */
export const remove = mutation({
  args: { code: v.string(), name: v.string(), dishId: v.string() },
  handler: async (ctx, { code, name, dishId }) => {
    const group = await joinGroup(ctx, code);
    const addedBy = friendName(name);
    const line = group.cart.lines.find((l) => l.dishId === dishId && l.addedBy === addedBy);
    if (line) await editAsFriend(ctx, group, "set", { dishId, quantity: line.quantity - 1, addedBy });
  },
});
