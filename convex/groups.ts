import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { editCart, ensureCart, readCart } from "./lib/cart";
import { refuse } from "./lib/errors";
import { blockReasons } from "./lib/food";
import { limits } from "./lib/limits";
import { requireUser, tokenArg } from "./lib/session";

/**
 * Group orders. Whoever holds the link can add dishes to the host's cart, nothing else: they
 * can't see the host's address, and only the host can preview and place. The host's diet and
 * allergy rules apply to everything in the cart.
 */
async function openGroup(ctx: QueryCtx, code: string) {
  const cart = await ctx.db.query("carts").withIndex("by_shareCode", (q) => q.eq("shareCode", code)).unique();
  const host = cart && (await ctx.db.get("users", cart.userId));
  return cart && host ? { cart, host } : null;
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
    if (!cart.shareCode && (await openGroup(ctx, code))) throw refuse("BAD_CODE", "Try again.");
    const shareCode = cart.shareCode ?? code;
    await ctx.db.patch("carts", cart._id, { shareCode, maxTotal: undefined });
    return shareCode;
  },
});

export const view = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const group = await openGroup(ctx, code);
    if (!group) return null;
    const { cart, host } = group;
    const summary = await readCart(ctx, host, cart);
    const dishes = cart.restaurantId
      ? await ctx.db.query("dishes").withIndex("by_restaurant", (q) => q.eq("restaurantId", cart.restaurantId!)).collect()
      : [];
    return {
      restaurant: summary.restaurant,
      total: summary.total,
      items: summary.items.map(({ dishId, name, quantity, addedBy }) => ({ dishId, name, quantity, addedBy })),
      menu: dishes
        .filter((d) => blockReasons(d, host.diet, [...host.allergens, ...cart.avoid]).length === 0)
        .map((d) => ({ id: d.publicId, name: d.name, price: d.price, vegType: d.vegType, spiceLevel: d.spiceLevel })),
    };
  },
});

export const add = mutation({
  args: { code: v.string(), name: v.string(), dishId: v.string(), quantity: v.number() },
  handler: async (ctx, { code, name, dishId, quantity }) => {
    const { ok } = await limits.limit(ctx, "groupAdd", { key: code });
    if (!ok) throw refuse("RATE_LIMITED", "Slow down a little and try again.");
    const group = await openGroup(ctx, code);
    if (!group) throw refuse("GROUP_CLOSED", "This group order is closed.");
    const addedBy = name.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 24);
    if (!addedBy) throw refuse("NAME_NEEDED", "Enter your name so the host knows whose dish it is.");
    if (quantity > 5) throw refuse("BAD_QUANTITY", "Add at most 5 at a time.");
    await editCart(ctx, group.host, "add", { dishId, quantity, addedBy });
  },
});
