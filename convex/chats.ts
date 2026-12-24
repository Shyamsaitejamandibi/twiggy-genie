import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { refuse } from "./lib/errors";
import { limits } from "./lib/limits";
import { requireUser } from "./lib/session";

/** How many chats the list shows. With `MAX_BYTES`, it also keeps one read under Convex's limit. */
const LISTED = 30;
const MAX_BYTES = 400_000;

const findChat = (ctx: QueryCtx, userId: Id<"users">, key: string) =>
  ctx.db.query("chats").withIndex("by_user_key", (q) => q.eq("userId", userId).eq("key", key)).unique();

const newestFirst = (ctx: QueryCtx, userId: Id<"users">) =>
  ctx.db.query("chats").withIndex("by_user_updated", (q) => q.eq("userId", userId)).order("desc");

/** One chat, or the most recent if no key is given. Null if there is no such chat. */
export const load = query({
  args: { chat: v.optional(v.string()) },
  handler: async (ctx, { chat }) => {
    const user = await requireUser(ctx);
    const found = chat === undefined ? await newestFirst(ctx, user._id).first() : await findChat(ctx, user._id, chat);
    return found && { key: found.key, messages: found.messages };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const chats = await newestFirst(ctx, user._id).take(LISTED);
    return chats.map(({ key, title, updatedAt }) => ({ key, title, updatedAt }));
  },
});

/** A very long conversation loses its oldest messages. */
function fit(messages: { role: string }[]): string {
  let kept = messages;
  let json = JSON.stringify(kept);
  while (kept.length > 1 && new TextEncoder().encode(json).length > MAX_BYTES) {
    const nextUser = kept.findIndex((m, i) => i > 0 && m.role === "user");
    kept = kept.slice(nextUser === -1 ? kept.length - 1 : nextUser);
    json = JSON.stringify(kept);
  }
  return json;
}

/**
 * Starts a Genie turn: spends one unit of the caller's allowance, stores their message,
 * creating the chat if it is new, and returns the conversation. The newest turn owns its
 * chat, so an older one still running, say in another tab, can no longer save over it.
 */
export const beginTurn = mutation({
  args: { chat: v.string(), turn: v.string(), text: v.string() },
  handler: async (ctx, { chat: key, turn, text }) => {
    const user = await requireUser(ctx);
    if (!/^[\w-]{8,40}$/.test(key)) throw refuse("BAD_CHAT", "Bad chat id.");
    const mine = await limits.limit(ctx, "chatPerUser", { key: user._id });
    if (!mine.ok) throw refuse("RATE_LIMITED", "You've sent a lot of messages. Try again in a few minutes.");
    const all = await limits.limit(ctx, "chatGlobal");
    if (!all.ok) throw refuse("RATE_LIMITED", "Genie has reached today's limit. You can still order from another assistant.");
    const chat = await findChat(ctx, user._id, key);
    const messages = fit([...JSON.parse(chat?.messages ?? "[]"), { id: turn, role: "user", parts: [{ type: "text", text }] }]);
    const now = { messages, turn, updatedAt: Date.now() };
    if (chat) await ctx.db.patch("chats", chat._id, now);
    else await ctx.db.insert("chats", { userId: user._id, key, title: text.slice(0, 80), ...now });
    return messages;
  },
});

/**
 * Whether this is still the user's last word. It looks across all their chats, because they
 * share one cart: "no, don't" in another chat takes back a yes too.
 */
export const isLatest = query({
  args: { turn: v.string() },
  handler: async (ctx, { turn }) => (await newestFirst(ctx, (await requireUser(ctx))._id).first())?.turn === turn,
});

/** Stores a finished turn, unless a newer one has started or the chat was deleted. */
export const save = mutation({
  args: { chat: v.string(), turn: v.string(), messages: v.string() },
  handler: async (ctx, { chat: key, turn, messages }) => {
    const chat = await findChat(ctx, (await requireUser(ctx))._id, key);
    if (chat?.turn === turn) await ctx.db.patch("chats", chat._id, { messages: fit(JSON.parse(messages)) });
  },
});

export const remove = mutation({
  args: { chat: v.string() },
  handler: async (ctx, { chat: key }) => {
    const chat = await findChat(ctx, (await requireUser(ctx))._id, key);
    if (chat) await ctx.db.delete("chats", chat._id);
  },
});
