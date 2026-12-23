import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";

/** Tokens we issue for assistants and tests. Any other bearer is a web session's access token. */
export const TOKEN_PREFIX = "twg_";

type Fn = FunctionReference<"query" | "mutation", "public">;
type Args<F extends Fn> = Omit<FunctionArgs<F>, "token">;

/**
 * A Commerce API client acting as one person. It is built per request and holds only their
 * credential, so it can't reach anyone else's data.
 */
export function commerceFor(bearer: string) {
  const convex = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!, { logger: false });
  const isApiToken = bearer.startsWith(TOKEN_PREFIX);
  if (!isApiToken) convex.setAuth(bearer);
  const withToken = (args: object) => (isApiToken ? { ...args, token: bearer } : args);
  return {
    query: <F extends FunctionReference<"query", "public">>(fn: F, args: Args<F>): Promise<FunctionReturnType<F>> =>
      convex.query(fn, withToken(args) as FunctionArgs<F>),
    mutation: <F extends FunctionReference<"mutation", "public">>(fn: F, args: Args<F>): Promise<FunctionReturnType<F>> =>
      convex.mutation(fn, withToken(args) as FunctionArgs<F>),
  };
}
export type Commerce = ReturnType<typeof commerceFor>;

export type Refusal = { code: string; message: string };

/** The backend's own refusals are safe to show. Anything else is a fault, and stays in our logs. */
export function toRefusal(error: unknown): Refusal {
  if (error instanceof ConvexError && typeof error.data?.code === "string") return error.data as Refusal;
  console.error("Commerce call failed", error);
  return { code: "INTERNAL", message: "Something went wrong on our side. Try again." };
}

export function bearerFrom(request: Request): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
}
