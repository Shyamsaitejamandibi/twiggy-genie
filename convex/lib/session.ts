import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { sha256Hex } from "../../lib/tokens";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { refuse } from "./errors";

/** Every user-facing function takes this. The web app omits it and uses its login session. */
export const tokenArg = { token: v.optional(v.string()) };

/**
 * The only way a function learns who is calling: an MCP bearer token, or the web session.
 * No function accepts a user id, so there is nothing to forge.
 */
export async function findUser(ctx: QueryCtx, token?: string): Promise<Doc<"users"> | null> {
  if (token === undefined) {
    const userId = await getAuthUserId(ctx);
    return userId ? await ctx.db.get("users", userId) : null;
  }
  const hash = await sha256Hex(token);
  const row = await ctx.db
    .query("apiTokens")
    .withIndex("by_hash", (q) => q.eq("hash", hash))
    .unique();
  if (!row || row.expiresAt <= Date.now()) return null;
  return await ctx.db.get("users", row.userId);
}

export async function requireUser(ctx: QueryCtx | MutationCtx, token?: string) {
  const user = await findUser(ctx, token);
  if (!user) throw refuse("UNAUTHENTICATED", "Sign in, or send a valid bearer token.");
  return user;
}
