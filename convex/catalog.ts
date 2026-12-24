import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { findCart, getRestaurant } from "./lib/cart";
import { refuse } from "./lib/errors";
import { blockReasons, dishAllergens, normalizeAllergens, unverifiableAllergens } from "./lib/food";
import { travelMinutes } from "./lib/places";
import { requireUser, tokenArg } from "./lib/session";
import { safeDescription } from "./lib/untrusted";

/** What a restaurant looks like from outside. The raw description never leaves this file. */
function describe(r: Doc<"restaurants">, user: Doc<"users">) {
  return {
    id: r.publicId,
    name: r.name,
    cuisine: r.cuisine,
    city: r.city,
    description: safeDescription(r),
    rating: r.rating,
    priceBand: r.priceBand,
    openHours: r.openHours,
    isOpen: r.isOpen,
    travelMinutes: r.city === user.city ? travelMinutes(r, user.address) : null,
  };
}

function describeDish(d: Doc<"dishes">, travel: number | null) {
  return {
    id: d.publicId,
    name: d.name,
    price: d.price,
    vegType: d.vegType,
    jainFriendly: d.jainFriendly,
    spiceLevel: d.spiceLevel,
    allergens: dishAllergens(d),
    rating: d.rating,
    prepMinutes: d.prepMinutes,
    etaMinutes: travel === null ? null : d.prepMinutes + travel,
  };
}

/** "Paneer Biryanis" and "paneer biryani" should find the same dishes. */
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !["a", "an", "the", "some", "food", "dish", "dishes", "for", "with", "and", "or"].includes(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));

export const search = query({
  args: {
    ...tokenArg,
    query: v.optional(v.string()),
    cuisine: v.optional(v.string()),
    vegOnly: v.optional(v.boolean()),
    maxPrice: v.optional(v.number()),
    minRating: v.optional(v.number()),
    maxEtaMinutes: v.optional(v.number()),
    minSpice: v.optional(v.number()),
    maxSpice: v.optional(v.number()),
    excludeAllergens: v.optional(v.array(v.string())),
    includeClosed: v.optional(v.boolean()),
    sortBy: v.optional(v.union(v.literal("rating"), v.literal("price"), v.literal("eta"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const cart = await findCart(ctx, user);
    const avoid = [
      ...new Set([...user.allergens, ...(cart?.avoid ?? []), ...normalizeAllergens(args.excludeAllergens ?? [])]),
    ];
    const maxPrice = args.maxPrice ?? user.budget;
    const wanted = words(args.query ?? "");
    const cuisine = args.cuisine?.trim().toLowerCase();

    const [restaurants, dishes] = await Promise.all([
      ctx.db.query("restaurants").withIndex("by_city", (q) => q.eq("city", user.city)).collect(),
      ctx.db.query("dishes").withIndex("by_city", (q) => q.eq("city", user.city)).collect(),
    ]);

    // Matches the user can't have are counted, not returned, so an assistant can explain
    // "every prawn dish is out because of your shellfish allergy" without being offered one.
    const hidden: Record<string, number> = {};
    let closedMatches = 0;
    /** The cheapest dish that only the price limit keeps out. */
    let cheapestOverLimit: number | null = null;
    const results = [];

    for (const restaurant of restaurants) {
      if (cuisine && !restaurant.cuisine.toLowerCase().includes(cuisine)) continue;
      if (args.minRating !== undefined && restaurant.rating < args.minRating) continue;
      const place = words(`${restaurant.name} ${restaurant.cuisine}`);
      const travel = travelMinutes(restaurant, user.address);
      const matches = [];

      for (const dish of dishes) {
        if (dish.restaurantId !== restaurant.publicId) continue;
        const text = [...words(dish.name), ...place];
        if (!wanted.every((w) => text.some((t) => t.startsWith(w)))) continue;
        if (args.vegOnly && dish.vegType !== "veg") continue;
        if (args.minSpice !== undefined && dish.spiceLevel < args.minSpice) continue;
        if (args.maxSpice !== undefined && dish.spiceLevel > args.maxSpice) continue;
        if (args.maxEtaMinutes !== undefined && dish.prepMinutes + travel > args.maxEtaMinutes) continue;
        const reasons = blockReasons(dish, user.diet, avoid);
        if (maxPrice !== undefined && dish.price > maxPrice) {
          const orderable = reasons.length === 0 && (restaurant.isOpen || args.includeClosed);
          if (orderable) cheapestOverLimit = Math.min(dish.price, cheapestOverLimit ?? Infinity);
          continue;
        }
        for (const reason of reasons) hidden[reason] = (hidden[reason] ?? 0) + 1;
        if (reasons.length === 0) matches.push(dish);
      }

      if (matches.length === 0) continue;
      if (!restaurant.isOpen && !args.includeClosed) {
        closedMatches += matches.length;
        continue;
      }
      // Dishes whose own name matches come before those matched through the restaurant.
      const nameHits = (d: Doc<"dishes">) =>
        wanted.filter((w) => words(d.name).some((t) => t.startsWith(w))).length;
      matches.sort(
        (a, b) =>
          nameHits(b) - nameHits(a) ||
          (args.sortBy === "price"
            ? a.price - b.price
            : args.sortBy === "eta"
              ? a.prepMinutes - b.prepMinutes
              : b.rating - a.rating),
      );
      results.push({
        nameHits: nameHits(matches[0]),
        restaurant: {
          ...describe(restaurant, user),
          matchCount: matches.length,
          dishes: matches.slice(0, 4).map((d) => describeDish(d, travel)),
        },
      });
    }

    results.sort(
      (a, b) =>
        b.nameHits - a.nameHits ||
        (args.sortBy === "price"
          ? a.restaurant.dishes[0].price - b.restaurant.dishes[0].price
          : args.sortBy === "eta"
            ? a.restaurant.dishes[0].etaMinutes! - b.restaurant.dishes[0].etaMinutes!
            : b.restaurant.rating - a.restaurant.rating),
    );
    const limit = Math.min(Math.max(Math.trunc(args.limit ?? 6), 1), 20);
    return {
      city: user.city,
      totalRestaurants: results.length,
      restaurants: results.slice(0, limit).map((r) => r.restaurant),
      applied: {
        diet: user.diet,
        avoidAllergens: avoid,
        maxPrice: maxPrice ?? null,
        maxPriceFrom: args.maxPrice !== undefined ? "request" : user.budget !== undefined ? "profile budget" : null,
      },
      hidden: Object.entries(hidden).map(([reason, count]) => ({ reason, count })),
      closedMatches,
      cheapestOverLimit,
      unverifiable: unverifiableAllergens(avoid),
    };
  },
});

export const menu = query({
  args: { ...tokenArg, restaurantId: v.string() },
  handler: async (ctx, { token, restaurantId }) => {
    const user = await requireUser(ctx, token);
    const restaurant = await getRestaurant(ctx, restaurantId);
    if (!restaurant) {
      throw refuse("RESTAURANT_NOT_FOUND", `There is no restaurant ${restaurantId}. Search by name to find its id.`);
    }
    const cart = await findCart(ctx, user);
    const avoid = [...new Set([...user.allergens, ...(cart?.avoid ?? [])])];
    const dishes = await ctx.db
      .query("dishes")
      .withIndex("by_restaurant", (q) => q.eq("restaurantId", restaurant.publicId))
      .collect();
    const info = describe(restaurant, user);
    return {
      restaurant: info,
      dishes: dishes
        .map((d) => {
          const blocked = blockReasons(d, user.diet, avoid);
          return { ...describeDish(d, info.travelMinutes), allowed: blocked.length === 0, blockedBecause: blocked };
        })
        .sort((a, b) => Number(b.allowed) - Number(a.allowed)),
    };
  },
});
