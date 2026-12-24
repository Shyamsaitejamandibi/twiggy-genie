import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { refuse } from "./errors";
import { blockReasons, normalizeAllergens, unverifiableAllergens } from "./food";
import { travelMinutes } from "./places";

/** Above this, one "yes" is not enough. */
export const HIGH_VALUE_RUPEES = 2000;
const MAX_QUANTITY = 50;
const MAX_LINES = 30;

export const getRestaurant = (ctx: QueryCtx, id: string) =>
  ctx.db
    .query("restaurants")
    .withIndex("by_publicId", (q) => q.eq("publicId", id.trim().toUpperCase()))
    .unique();

const getDish = (ctx: QueryCtx, id: string) =>
  ctx.db
    .query("dishes")
    .withIndex("by_publicId", (q) => q.eq("publicId", id.trim().toUpperCase()))
    .unique();

export const findCart = (ctx: QueryCtx, user: Doc<"users">) =>
  ctx.db
    .query("carts")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .unique();

export async function ensureCart(ctx: MutationCtx, user: Doc<"users">): Promise<Doc<"carts">> {
  const existing = await findCart(ctx, user);
  if (existing) return existing;
  const id = await ctx.db.insert("carts", { userId: user._id, lines: [], avoid: [], version: 0 });
  return (await ctx.db.get("carts", id))!;
}

export const EMPTY_CART = {
  restaurantId: undefined,
  lines: [],
  avoid: [],
  maxTotal: undefined,
  shareCode: undefined,
};

const allAvoided = (user: Doc<"users">, cart: Doc<"carts"> | null) => [
  ...new Set([...user.allergens, ...(cart?.avoid ?? [])]),
];

/**
 * The cart as it stands now: current prices and every rule re-checked. `problems` is what
 * stops checkout, for instance if the restaurant closed or the user added an allergy after
 * filling the cart.
 */
export async function readCart(ctx: QueryCtx, user: Doc<"users">, cart: Doc<"carts"> | null) {
  const avoid = allAvoided(user, cart);
  const restaurant = cart?.restaurantId ? await getRestaurant(ctx, cart.restaurantId) : null;
  const problems: string[] = [];
  const items = [];
  let prepMinutes = 0;

  for (const line of cart?.lines ?? []) {
    const dish = await getDish(ctx, line.dishId);
    if (!dish) {
      problems.push(`${line.dishId} is no longer on the menu.`);
      continue;
    }
    const reasons = blockReasons(dish, user.diet, avoid);
    if (reasons.length) problems.push(`${dish.name} (${dish.publicId}): ${reasons.join(", ")}.`);
    prepMinutes = Math.max(prepMinutes, dish.prepMinutes);
    items.push({
      dishId: dish.publicId,
      name: dish.name,
      price: dish.price,
      quantity: line.quantity,
      lineTotal: dish.price * line.quantity,
      vegType: dish.vegType,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      addedBy: line.addedBy,
    });
  }

  const total = items.reduce((sum, item) => sum + item.lineTotal, 0);
  if (restaurant && !restaurant.isOpen) problems.push(`${restaurant.name} is closed and can't take orders.`);
  if (restaurant && restaurant.city !== user.city) {
    problems.push(`${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`);
  }
  if (cart?.maxTotal !== undefined && total > cart.maxTotal) {
    problems.push(`The total of ₹${total} is over the ₹${cart.maxTotal} limit set for this order.`);
  }

  return {
    restaurant: restaurant && {
      id: restaurant.publicId,
      name: restaurant.name,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
    },
    items,
    total,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    etaMinutes: restaurant && items.length ? prepMinutes + travelMinutes(restaurant, user.address) : null,
    budget: user.budget ?? null,
    overBudget: user.budget !== undefined && total > user.budget,
    maxTotal: cart?.maxTotal ?? null,
    avoiding: avoid,
    unverifiable: unverifiableAllergens(avoid),
    problems,
    shareCode: cart?.shareCode ?? null,
  };
}

export type CartEdit = {
  dishId: string;
  quantity: number;
  addedBy?: string;
  excludeAllergens?: string[];
  maxTotal?: number;
  replaceCart?: boolean;
};

/**
 * The single write path into a cart. MCP, the web app and group links all come through
 * here, so an unsafe dish has no other way in. `add` raises the quantity, `set` replaces it.
 */
export async function editCart(ctx: MutationCtx, user: Doc<"users">, mode: "add" | "set", edit: CartEdit) {
  const minimum = mode === "add" ? 1 : 0;
  if (!Number.isInteger(edit.quantity) || edit.quantity < minimum || edit.quantity > MAX_QUANTITY) {
    throw refuse("BAD_QUANTITY", `Quantity must be a whole number from ${minimum} to ${MAX_QUANTITY}.`);
  }
  if (edit.maxTotal !== undefined && !(edit.maxTotal > 0)) {
    throw refuse("BAD_LIMIT", "max_total must be more than zero.");
  }

  const stored = await ensureCart(ctx, user);
  const cart = edit.replaceCart ? { ...stored, restaurantId: undefined, lines: [] } : stored;
  const dish = await getDish(ctx, edit.dishId);
  if (!dish) throw refuse("DISH_NOT_FOUND", `There is no dish ${edit.dishId}. Use an id from search or a menu.`);

  // Allergies only accumulate. The spending limit follows the user's latest word.
  const avoid = [...new Set([...cart.avoid, ...normalizeAllergens(edit.excludeAllergens ?? [])])];
  const maxTotal = edit.maxTotal ?? cart.maxTotal;

  const isLine = (l: { dishId: string; addedBy?: string }) =>
    l.dishId === dish.publicId && l.addedBy === edit.addedBy;
  const existing = cart.lines.find(isLine);
  const quantity = mode === "add" ? (existing?.quantity ?? 0) + edit.quantity : edit.quantity;

  if (quantity > 0) {
    if (quantity > MAX_QUANTITY) throw refuse("BAD_QUANTITY", `At most ${MAX_QUANTITY} of one dish.`);
    const restaurant = (await getRestaurant(ctx, dish.restaurantId))!;
    if (restaurant.city !== user.city) {
      throw refuse("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`);
    }
    if (!restaurant.isOpen) {
      throw refuse("RESTAURANT_CLOSED", `${restaurant.name} is closed and can't take orders.`);
    }
    const reasons = blockReasons(dish, user.diet, allAvoided(user, { ...stored, avoid }));
    if (reasons.length) {
      throw refuse("NOT_SAFE_FOR_USER", `${dish.name} was not added: ${reasons.join(", ")}. Offer a different dish.`);
    }
    if (cart.lines.length && cart.restaurantId !== dish.restaurantId) {
      throw refuse(
        "DIFFERENT_RESTAURANT",
        `The cart holds dishes from ${cart.restaurantId}, and an order comes from one restaurant. ` +
          "Ask the user, then retry with replace_cart to start over.",
      );
    }
  }

  let lines = existing
    ? cart.lines.map((l) => (isLine(l) ? { ...l, quantity } : l))
    : [...cart.lines, { dishId: dish.publicId, quantity, addedBy: edit.addedBy }];
  lines = lines.filter((l) => l.quantity > 0);
  if (lines.length > MAX_LINES) throw refuse("CART_FULL", `A cart holds at most ${MAX_LINES} different dishes.`);

  const next = {
    ...stored,
    lines,
    avoid,
    maxTotal,
    restaurantId: lines.length ? (cart.lines.length ? cart.restaurantId : dish.restaurantId) : undefined,
    version: stored.version + 1,
  };
  const view = await readCart(ctx, user, next);
  // Removing dishes must always work, so the limit only stops a cart from growing.
  if (quantity > (existing?.quantity ?? 0) && maxTotal !== undefined && view.total > maxTotal) {
    throw refuse(
      "OVER_LIMIT",
      `Not added: the cart would be ₹${view.total}, over the ₹${maxTotal} limit for this order. ` +
        "Offer something cheaper, or raise max_total only if the user agrees to spend more.",
    );
  }
  await ctx.db.replace("carts", stored._id, {
    userId: next.userId,
    restaurantId: next.restaurantId,
    lines,
    avoid,
    maxTotal,
    version: next.version,
    // A link is for one restaurant and one round. Starting over ends it.
    shareCode: lines.length && !edit.replaceCart ? stored.shareCode : undefined,
  });
  return view;
}
