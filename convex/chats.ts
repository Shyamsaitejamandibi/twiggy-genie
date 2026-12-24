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

/** Convex documents cap at 1 MB, so a very long conversation loses its oldest messages. */
function fit(messages: { role: string }[]): string {
  let kept = messages;
  let json = JSON.stringify(kept);
  while (kept.length > 1 && new TextEncoder().encode(json).length > 900_000) {
    const nextUser = kept.findIndex((m, i) => i > 0 && m.role === "user");
    kept = kept.slice(nextUser === -1 ? kept.length - 1 : nextUser);
    json = JSON.stringify(kept);
  }
  return json;
}

/**
 * Starts a Genie turn: spends one unit of the caller's allowance, stores their message and
 * returns the conversation. The newest turn owns the conversation. An older one still running,
 * say in another tab, can no longer save over it or place an order.
 */
export const beginTurn = mutation({
  args: { turn: v.string(), text: v.string() },
  handler: async (ctx, { turn, text }) => {
    const user = await requireUser(ctx);
    const mine = await limits.limit(ctx, "chatPerUser", { key: user._id });
    if (!mine.ok) throw refuse("RATE_LIMITED", "You've sent a lot of messages. Try again in a few minutes.");
    const all = await limits.limit(ctx, "chatGlobal");
    if (!all.ok) throw refuse("RATE_LIMITED", "Genie has reached today's limit. You can still order from another assistant.");
    const chat = await findChat(ctx, user._id);
    const messages = fit([...JSON.parse(chat?.messages ?? "[]"), { id: turn, role: "user", parts: [{ type: "text", text }] }]);
    if (chat) await ctx.db.patch("chats", chat._id, { messages, turn });
    else await ctx.db.insert("chats", { userId: user._id, messages, turn });
    return messages;
  },
});

export const isLatest = query({
  args: { turn: v.string() },
  handler: async (ctx, { turn }) => (await findChat(ctx, (await requireUser(ctx))._id))?.turn === turn,
});

/** Stores a finished turn, unless a newer one has started or the chat was cleared. */
export const save = mutation({
  args: { turn: v.string(), messages: v.string() },
  handler: async (ctx, { turn, messages }) => {
    const chat = await findChat(ctx, (await requireUser(ctx))._id);
    if (chat?.turn === turn) await ctx.db.patch("chats", chat._id, { messages: fit(JSON.parse(messages)) });
  },
});

export const clear = mutation({
  args: {},
  handler: async (ctx) => {
    const chat = await findChat(ctx, (await requireUser(ctx))._id);
    if (chat) await ctx.db.delete("chats", chat._id);
  },
});
