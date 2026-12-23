import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { refuse } from "./lib/errors";
import { limits } from "./lib/limits";
import { requireUser } from "./lib/session";

const findChat = (ctx: QueryCtx, userId: Id<"users">) =>
  ctx.db.query("chats").withIndex("by_user", (q) => q.eq("userId", userId)).unique();

export const load = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return (await findChat(ctx, user._id))?.messages ?? "[]";
  },
});

/** Called before a Genie turn: spends one unit of the caller's allowance. */
export const beginTurn = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const mine = await limits.limit(ctx, "chatPerUser", { key: user._id });
    if (!mine.ok) throw refuse("RATE_LIMITED", "You've sent a lot of messages. Try again in a few minutes.");
    const all = await limits.limit(ctx, "chatGlobal");
    if (!all.ok) throw refuse("RATE_LIMITED", "Genie has reached today's limit. You can still order from another assistant.");
    return (await findChat(ctx, user._id))?.messages ?? "[]";
  },
});

export const save = mutation({
  args: { messages: v.string() },
  handler: async (ctx, { messages }) => {
    const user = await requireUser(ctx);
    // Convex documents cap at 1 MB. Past that, the live conversation goes on but isn't stored.
    if (messages.length > 900_000) return;
    const chat = await findChat(ctx, user._id);
    if (chat) await ctx.db.patch("chats", chat._id, { messages });
    else await ctx.db.insert("chats", { userId: user._id, messages });
  },
});
