import { ConvexError } from "convex/values";

/** A refusal the caller can act on. `message` is written for the person ordering. */
export const refuse = (code: string, message: string) => new ConvexError({ code, message });
