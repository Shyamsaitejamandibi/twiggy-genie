import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { CHAT_KEY } from "../lib/chatKey";
import { refuse } from "./lib/errors";
import { limits } from "./lib/limits";
import { requireUser } from "./lib/session";

const LISTED = 200;
const MAX_BYTES = 400_000;

const findChat = (ctx: QueryCtx, userId: Id<"users">, key: string) =>
  ctx.db.query("chats").withIndex("by_user_key", (q) => q.eq("userId", userId).eq("key", key)).unique();

const newestFirst = (ctx: QueryCtx, userId: Id<"users">) =>
  ctx.db.query("chats").withIndex("by_user_updated", (q) => q.eq("userId", userId)).order("desc");

const findMessages = (ctx: QueryCtx, chatId: Id<"chats">) =>
  ctx.db.query("chatMessages").withIndex("by_chat", (q) => q.eq("chatId", chatId)).unique();

async function store(ctx: MutationCtx, chatId: Id<"chats">, messages: string) {
  const row = await findMessages(ctx, chatId);
  if (row) await ctx.db.patch("chatMessages", row._id, { messages });
  else await ctx.db.insert("chatMessages", { chatId, messages });
}

/** One chat, or the most recent if no key is given. Null if there is no such chat. */
export const load = query({
  args: { chat: v.optional(v.string()) },
  handler: async (ctx, { chat }) => {
    const user = await requireUser(ctx);
    const found = chat === undefined ? await newestFirst(ctx, user._id).first() : await findChat(ctx, user._id, chat);
    return found && { key: found.key, messages: (await findMessages(ctx, found._id))?.messages ?? "[]" };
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

/**
 * The newest messages that fit, starting from something the user said. Null if not even the
 * last exchange fits.
 */
function fit(messages: { role?: unknown }[]): string | null {
  const bytes = (m: unknown) => new TextEncoder().encode(JSON.stringify(m)).length + 1;
  let start = messages.length;
  for (let room = MAX_BYTES; start > 0; start--) {
    room -= bytes(messages[start - 1]);
    if (room < 0) break;
  }
  while (start < messages.length && messages[start].role !== "user") start++;
  return start < messages.length ? JSON.stringify(messages.slice(start)) : null;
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
    if (!CHAT_KEY.test(key) || !turn || turn.length > 40 || !text.trim() || text.length > 1000) {
      throw refuse("BAD_MESSAGE", "Write a message of up to 1,000 characters.");
    }
    const mine = await limits.limit(ctx, "chatPerUser", { key: user._id });
    if (!mine.ok) throw refuse("RATE_LIMITED", "You've sent a lot of messages. Try again in a few minutes.");
    const all = await limits.limit(ctx, "chatGlobal");
    if (!all.ok) throw refuse("RATE_LIMITED", "Genie has reached today's limit. You can still order from another assistant.");

    const chat = await findChat(ctx, user._id, key);
    const now = { turn, updatedAt: Date.now() };
    if (chat) await ctx.db.patch("chats", chat._id, now);
    const chatId = chat?._id ?? (await ctx.db.insert("chats", { userId: user._id, key, title: text.trim().slice(0, 80), ...now }));
    const earlier = JSON.parse((await findMessages(ctx, chatId))?.messages ?? "[]");
    const messages = fit([...earlier, { id: turn, role: "user", parts: [{ type: "text", text }] }])!;
    await store(ctx, chatId, messages);
    await ctx.db.patch("users", user._id, { latestTurn: turn });
    return messages;
  },
});

/**
 * Whether this is still the user's last word. It covers all their chats, because they share
 * one cart: "no, don't" in another chat takes back a yes too, even if that chat is then deleted.
 */
export const isLatest = query({
  args: { turn: v.string() },
  handler: async (ctx, { turn }) => (await requireUser(ctx)).latestTurn === turn,
});

/** Stores a finished turn, unless a newer one has started or the chat was deleted. */
export const save = mutation({
  args: { chat: v.string(), turn: v.string(), messages: v.string() },
  handler: async (ctx, { chat: key, turn, messages }) => {
    const chat = await findChat(ctx, (await requireUser(ctx))._id, key);
    if (chat?.turn !== turn) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(messages);
    } catch {}
    if (!Array.isArray(parsed) || !parsed.every((m) => typeof m?.role === "string" && Array.isArray(m.parts))) {
      throw refuse("BAD_MESSAGE", "That isn't a conversation.");
    }
    const kept = fit(parsed);
    if (kept) await store(ctx, chat._id, kept);
  },
});

/** Deleting the chat a yes was given in takes the yes back. */
export const remove = mutation({
  args: { chat: v.string() },
  handler: async (ctx, { chat: key }) => {
    const user = await requireUser(ctx);
    const chat = await findChat(ctx, user._id, key);
    if (!chat) return;
    const messages = await findMessages(ctx, chat._id);
    if (messages) await ctx.db.delete("chatMessages", messages._id);
    await ctx.db.delete("chats", chat._id);
    if (user.latestTurn === chat.turn) await ctx.db.patch("users", user._id, { latestTurn: undefined });
  },
});
