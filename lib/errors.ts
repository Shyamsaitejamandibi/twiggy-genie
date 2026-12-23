import { ConvexError } from "convex/values";

/** The backend's own wording when it refused something, or a plain fallback. */
export function messageOf(error: unknown): string {
  const message = error instanceof ConvexError ? (error.data as { message?: unknown })?.message : undefined;
  return typeof message === "string" ? message : "That didn't work. Check your connection and try again.";
}
