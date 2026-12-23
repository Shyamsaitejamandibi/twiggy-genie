import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { editCart, EMPTY_CART, ensureCart, findCart, readCart } from "./lib/cart";
import { requireUser, tokenArg } from "./lib/session";

export const view = query({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token);
    return await readCart(ctx, user, await findCart(ctx, user));
  },
});

export const add = mutation({
  args: {
    ...tokenArg,
    dishId: v.string(),
    quantity: v.number(),
    excludeAllergens: v.optional(v.array(v.string())),
    maxTotal: v.optional(v.number()),
    replaceCart: v.optional(v.boolean()),
  },
  handler: async (ctx, { token, ...edit }) => editCart(ctx, await requireUser(ctx, token), "add", edit),
});

/** Sets an exact quantity. Zero removes the dish. */
export const setQuantity = mutation({
  args: {
    ...tokenArg,
    dishId: v.string(),
    quantity: v.number(),
    maxTotal: v.optional(v.number()),
    addedBy: v.optional(v.string()),
  },
  handler: async (ctx, { token, ...edit }) => editCart(ctx, await requireUser(ctx, token), "set", edit),
});

export const clear = mutation({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token);
    const cart = await ensureCart(ctx, user);
    await ctx.db.patch("carts", cart._id, { ...EMPTY_CART, version: cart.version + 1 });
    return await readCart(ctx, user, await findCart(ctx, user));
  },
});
