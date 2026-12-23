/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as carts from "../carts.js";
import type * as catalog from "../catalog.js";
import type * as chats from "../chats.js";
import type * as groups from "../groups.js";
import type * as lib_cart from "../lib/cart.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_food from "../lib/food.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_places from "../lib/places.js";
import type * as lib_session from "../lib/session.js";
import type * as lib_untrusted from "../lib/untrusted.js";
import type * as orders from "../orders.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  carts: typeof carts;
  catalog: typeof catalog;
  chats: typeof chats;
  groups: typeof groups;
  "lib/cart": typeof lib_cart;
  "lib/errors": typeof lib_errors;
  "lib/food": typeof lib_food;
  "lib/limits": typeof lib_limits;
  "lib/places": typeof lib_places;
  "lib/session": typeof lib_session;
  "lib/untrusted": typeof lib_untrusted;
  orders: typeof orders;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
