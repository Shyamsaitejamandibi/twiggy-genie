import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const vDiet = v.union(
  v.literal("veg"),
  v.literal("jain"),
  v.literal("eggetarian"),
  v.literal("nonveg"),
);

export const vOrderStatus = v.union(
  v.literal("PLACED"),
  v.literal("ACCEPTED"),
  v.literal("PREPARING"),
  v.literal("OUT_FOR_DELIVERY"),
  v.literal("DELIVERED"),
  v.literal("CANCELLED"),
);

const vAddress = v.object({ line: v.string(), lat: v.number(), lng: v.number() });

/** A cart or order line with the name and price as they were when it was snapshotted. */
export const vPricedLine = v.object({
  dishId: v.string(),
  name: v.string(),
  price: v.number(),
  quantity: v.number(),
  addedBy: v.optional(v.string()),
});

export default defineSchema({
  /** One row per person: the account and its food profile. */
  users: defineTable({
    diet: vDiet,
    allergens: v.array(v.string()),
    city: v.string(),
    address: vAddress,
    budget: v.optional(v.number()),
    onboarded: v.boolean(),
    isEval: v.optional(v.boolean()),
    /** Their newest message to Genie in any chat. Only that one may place an order. */
    latestTurn: v.optional(v.string()),
  }),

  /** MCP bearer tokens. Only the SHA-256 is stored; the token itself is never sent here. */
  apiTokens: defineTable({
    userId: v.id("users"),
    hash: v.string(),
    label: v.string(),
    expiresAt: v.number(),
  })
    .index("by_hash", ["hash"])
    .index("by_user", ["userId"]),

  /** `publicId` is the dataset id (R001, D0001), which the API exposes unchanged. */
  restaurants: defineTable({
    publicId: v.string(),
    name: v.string(),
    city: v.string(),
    cuisine: v.string(),
    description: v.string(),
    lat: v.number(),
    lng: v.number(),
    rating: v.number(),
    openHours: v.string(),
    isOpen: v.boolean(),
    priceBand: v.number(),
  })
    .index("by_publicId", ["publicId"])
    .index("by_city", ["city"]),

  dishes: defineTable({
    publicId: v.string(),
    restaurantId: v.string(),
    city: v.string(),
    name: v.string(),
    vegType: v.union(v.literal("veg"), v.literal("egg"), v.literal("nonveg")),
    jainFriendly: v.boolean(),
    spiceLevel: v.number(),
    allergens: v.array(v.string()),
    price: v.number(),
    prepMinutes: v.number(),
    rating: v.number(),
  })
    .index("by_publicId", ["publicId"])
    .index("by_restaurant", ["restaurantId"])
    .index("by_city", ["city"]),

  /**
   * One cart per user, one restaurant per cart. `version` changes on every edit, which is
   * what makes an older confirmation id worthless.
   */
  carts: defineTable({
    userId: v.id("users"),
    restaurantId: v.optional(v.string()),
    lines: v.array(
      v.object({ dishId: v.string(), quantity: v.number(), addedBy: v.optional(v.string()) }),
    ),
    /** Limits the user stated for this order, on top of their profile. */
    avoid: v.array(v.string()),
    maxTotal: v.optional(v.number()),
    version: v.number(),
    shareCode: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_shareCode", ["shareCode"]),

  confirmations: defineTable({
    userId: v.id("users"),
    cartVersion: v.number(),
    total: v.number(),
    /** 1 comes from preview_order. 2 is the extra "are you sure" for costly orders. */
    stage: v.union(v.literal(1), v.literal(2)),
    expiresAt: v.number(),
    orderId: v.optional(v.id("orders")),
  }),

  orders: defineTable({
    userId: v.id("users"),
    restaurantId: v.string(),
    restaurantName: v.string(),
    lines: v.array(vPricedLine),
    total: v.number(),
    address: vAddress,
    etaMinutes: v.number(),
    status: vOrderStatus,
    history: v.array(v.object({ status: vOrderStatus, at: v.number() })),
    /** For a group order, the link it came from, so friends can see it was placed. */
    shareCode: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_shareCode", ["shareCode"]),

  /** Genie conversations. What was said is in `chatMessages`, so listing chats stays cheap. */
  chats: defineTable({
    userId: v.id("users"),
    /** Chosen by the browser, so a chat has a name before its first reply. Only unique per user. */
    key: v.string(),
    /** The user's first message, shortened. */
    title: v.string(),
    /** The newest turn: the id of the user's last message here. */
    turn: v.string(),
    /** When that turn began. */
    updatedAt: v.number(),
  })
    .index("by_user_key", ["userId", "key"])
    .index("by_user_updated", ["userId", "updatedAt"]),

  /** One row per chat: AI SDK UIMessages, serialised. */
  chatMessages: defineTable({ chatId: v.id("chats"), messages: v.string() }).index("by_chat", ["chatId"]),
});
