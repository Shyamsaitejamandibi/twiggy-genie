import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";

export const limits = new RateLimiter(components.rateLimiter, {
  /**
   * /api/eval/token is public by contract, so cap how many users it can create. A test run asks
   * for many tokens at the same moment. With one shared counter those requests overwrite each
   * other until some give up, so the count is spread over shards.
   */
  evalToken: { kind: "token bucket", rate: 300, period: MINUTE, capacity: 600, shards: 20 },
  /** Genie turns cost real money: one limit per person, one for the whole deployment. */
  chatPerUser: { kind: "token bucket", rate: 60, period: HOUR, capacity: 30 },
  chatGlobal: { kind: "fixed window", rate: 2000, period: 24 * HOUR },
  /** People with a group link have no account, so limit by link. */
  groupAdd: { kind: "token bucket", rate: 30, period: MINUTE },
});
