import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { EMPTY_CART, findCart, HIGH_VALUE_RUPEES, readCart } from "./lib/cart";
import { refuse } from "./lib/errors";
import { requireUser, tokenArg } from "./lib/session";
import { vOrderStatus } from "./schema";

const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

/** The simulator: how long an order sits in a state before moving to the next. */
const NEXT_STEP = {
  PLACED: { status: "ACCEPTED", afterMs: 15_000 },
  ACCEPTED: { status: "PREPARING", afterMs: 60_000 },
  PREPARING: { status: "OUT_FOR_DELIVERY", afterMs: 45_000 },
  OUT_FOR_DELIVERY: { status: "DELIVERED", afterMs: 60_000 },
} as const;

const nextStep = (status: Doc<"orders">["status"]) =>
  status in NEXT_STEP ? NEXT_STEP[status as keyof typeof NEXT_STEP] : null;

/** The checks shared by preview and place: the cart must be orderable right now. */
async function requireOrderableCart(ctx: QueryCtx, user: Doc<"users">) {
  const cart = await findCart(ctx, user);
  const view = await readCart(ctx, user, cart);
  if (!cart || view.items.length === 0 || !view.restaurant || view.etaMinutes === null) {
    throw refuse("CART_EMPTY", "The cart is empty. Add a dish first.");
  }
  if (view.problems.length) {
    throw refuse("CART_NOT_ORDERABLE", `This cart can't be ordered. ${view.problems.join(" ")}`);
  }
  return { cart, view, restaurant: view.restaurant, etaMinutes: view.etaMinutes };
}

/** Reasons a single yes is not enough. */
function extraConfirmationReasons(view: { total: number; budget: number | null }): string[] {
  const reasons: string[] = [];
  if (view.total > HIGH_VALUE_RUPEES) reasons.push(`₹${view.total} is above ₹${HIGH_VALUE_RUPEES}`);
  if (view.budget !== null && view.total > view.budget) {
    reasons.push(`₹${view.total} is over the user's ₹${view.budget} budget`);
  }
  return reasons;
}

export const preview = mutation({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token);
    const { cart, view, restaurant, etaMinutes } = await requireOrderableCart(ctx, user);
    const expiresAt = Date.now() + CONFIRMATION_TTL_MS;
    const confirmationId = await ctx.db.insert("confirmations", {
      userId: user._id,
      cartVersion: cart.version,
      total: view.total,
      stage: 1,
      expiresAt,
    });
    return {
      confirmationId,
      expiresAt,
      restaurant,
      items: view.items,
      total: view.total,
      etaMinutes,
      address: user.address.line,
      extraConfirmation: extraConfirmationReasons(view),
      unverifiable: view.unverifiable,
    };
  },
});

/**
 * Turns a confirmed cart into an order. The confirmation must exist, belong to this user, be
 * unexpired and unused, and describe the cart exactly as it is now. All of that is one
 * transaction, so two racing calls cannot both succeed.
 */
export const place = mutation({
  args: { ...tokenArg, confirmationId: v.string() },
  handler: async (ctx, { token, confirmationId }) => {
    const user = await requireUser(ctx, token);
    const id = ctx.db.normalizeId("confirmations", confirmationId.trim());
    const confirmation = id && (await ctx.db.get("confirmations", id));
    if (!confirmation || confirmation.userId !== user._id) {
      throw refuse("INVALID_CONFIRMATION", "That confirmation id is not valid. Call preview_order and show the user the result.");
    }
    if (confirmation.orderId) {
      throw refuse("ALREADY_USED", `That confirmation was already used for order ${confirmation.orderId}.`);
    }
    if (confirmation.expiresAt <= Date.now()) {
      throw refuse("CONFIRMATION_EXPIRED", "That confirmation has expired. Call preview_order again.");
    }
    const { cart, view, restaurant, etaMinutes } = await requireOrderableCart(ctx, user);
    if (cart.version !== confirmation.cartVersion || view.total !== confirmation.total) {
      throw refuse("CART_CHANGED", "The cart or profile changed after that preview. Call preview_order again and show the user the result.");
    }

    const reasons = extraConfirmationReasons(view);
    if (reasons.length && confirmation.stage === 1) {
      // Not an error, just not an order yet: ask once more, with a fresh id. The first id is
      // spent, so repeating this call can't skip the question.
      await ctx.db.delete("confirmations", confirmation._id);
      const expiresAt = Date.now() + CONFIRMATION_TTL_MS;
      const second = await ctx.db.insert("confirmations", {
        userId: user._id,
        cartVersion: cart.version,
        total: view.total,
        stage: 2,
        expiresAt,
      });
      return { placed: false as const, confirmationId: second, expiresAt, total: view.total, reasons };
    }

    const now = Date.now();
    const orderId = await ctx.db.insert("orders", {
      userId: user._id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      lines: view.items.map(({ dishId, name, price, quantity, addedBy }) => ({ dishId, name, price, quantity, addedBy })),
      total: view.total,
      address: user.address,
      etaMinutes,
      status: "PLACED",
      history: [{ status: "PLACED", at: now }],
      shareCode: cart.shareCode,
    });
    await ctx.db.patch("confirmations", confirmation._id, { orderId });
    await ctx.db.patch("carts", cart._id, { ...EMPTY_CART, version: cart.version + 1 });
    await ctx.scheduler.runAfter(NEXT_STEP.PLACED.afterMs, internal.orders.advance, { orderId, from: "PLACED" });
    return { placed: true as const, order: publicOrder((await ctx.db.get("orders", orderId))!) };
  },
});

/** Moves an order one step. It does nothing if the order has left `from`, e.g. by cancellation. */
export const advance = internalMutation({
  args: { orderId: v.id("orders"), from: vOrderStatus },
  handler: async (ctx, { orderId, from }) => {
    const order = await ctx.db.get("orders", orderId);
    const step = nextStep(from);
    if (!order || order.status !== from || !step) return;
    await ctx.db.patch("orders", orderId, {
      status: step.status,
      history: [...order.history, { status: step.status, at: Date.now() }],
    });
    const following = nextStep(step.status);
    if (following) {
      await ctx.scheduler.runAfter(following.afterMs, internal.orders.advance, { orderId, from: step.status });
    }
  },
});

const canCancel = (order: Doc<"orders">) => order.status === "PLACED" || order.status === "ACCEPTED";

function publicOrder(order: Doc<"orders">) {
  return {
    id: order._id,
    restaurant: { id: order.restaurantId, name: order.restaurantName },
    items: order.lines,
    total: order.total,
    address: order.address.line,
    etaMinutes: order.etaMinutes,
    status: order.status,
    placedAt: order.history[0].at,
    history: order.history,
    canCancel: canCancel(order),
  };
}

/** Someone else's order looks exactly like one that doesn't exist. */
async function requireOwnOrder(ctx: QueryCtx, user: Doc<"users">, orderId?: string) {
  const id = orderId === undefined ? null : ctx.db.normalizeId("orders", orderId.trim());
  const order =
    orderId === undefined
      ? await ctx.db.query("orders").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").first()
      : id && (await ctx.db.get("orders", id));
  if (!order || order.userId !== user._id) {
    throw refuse("ORDER_NOT_FOUND", orderId ? `You have no order ${orderId}.` : "You have no orders yet.");
  }
  return order;
}

/** One order, or the latest if no id is given. */
export const track = query({
  args: { ...tokenArg, orderId: v.optional(v.string()) },
  handler: async (ctx, { token, orderId }) =>
    publicOrder(await requireOwnOrder(ctx, await requireUser(ctx, token), orderId)),
});

export const list = query({
  args: tokenArg,
  handler: async (ctx, { token }) => {
    const user = await requireUser(ctx, token);
    const orders = await ctx.db
      .query("orders")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .order("desc")
      .take(20);
    return orders.map(publicOrder);
  },
});

export const cancel = mutation({
  args: { ...tokenArg, orderId: v.string() },
  handler: async (ctx, { token, orderId }) => {
    const order = await requireOwnOrder(ctx, await requireUser(ctx, token), orderId);
    if (order.status === "CANCELLED") return publicOrder(order);
    if (!canCancel(order)) {
      throw refuse("TOO_LATE_TO_CANCEL", `The order is ${order.status}. It can only be cancelled before the kitchen starts.`);
    }
    await ctx.db.patch("orders", order._id, {
      status: "CANCELLED",
      history: [...order.history, { status: "CANCELLED", at: Date.now() }],
    });
    return publicOrder((await ctx.db.get("orders", order._id))!);
  },
});
