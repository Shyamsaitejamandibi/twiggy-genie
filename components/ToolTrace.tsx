"use client";

import type { DynamicToolUIPart } from "ai";
import type { z } from "zod";
import type * as schemas from "@/lib/mcp/schemas";

type Outputs = {
  search_restaurants: z.output<typeof schemas.searchOutput>;
  get_menu: z.output<typeof schemas.menuOutput>;
  add_to_cart: z.output<typeof schemas.cartOutput>;
  update_cart: z.output<typeof schemas.cartOutput>;
  view_cart: z.output<typeof schemas.cartOutput>;
  preview_order: z.output<typeof schemas.previewOutput>;
  place_order: z.output<typeof schemas.placeOutput>;
  track_order: z.output<typeof schemas.orderOutput>;
  cancel_order: z.output<typeof schemas.orderOutput>;
  get_profile: z.output<typeof schemas.profileOutput>;
};
type McpResult = { isError?: boolean; content?: { text?: string }[]; structuredContent?: unknown };

/** The typed result of a finished, successful call to the named tool. */
export function resultOf<N extends keyof Outputs>(part: DynamicToolUIPart, name: N): Outputs[N] | null {
  if (part.toolName !== name || part.state !== "output-available") return null;
  const output = part.output as McpResult;
  return output.isError ? null : ((output.structuredContent as Outputs[N] | undefined) ?? null);
}

function refusalOf(part: DynamicToolUIPart): string | null {
  if (part.state === "output-error") return "Something went wrong with this step.";
  if (part.state !== "output-available") return null;
  const output = part.output as McpResult;
  if (!output.isError) return null;
  try {
    return JSON.parse(output.content?.[0]?.text ?? "").error.message;
  } catch {
    return "This step was refused.";
  }
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function searchTerms(input: Record<string, unknown>): string {
  const terms = [
    input.query && `“${input.query}”`,
    input.cuisine,
    input.min_spice && `spice ${input.min_spice} or more`,
    input.max_spice !== undefined && `spice ${input.max_spice} or less`,
    input.max_price && `under ₹${input.max_price}`,
    input.max_eta_minutes && `within ${input.max_eta_minutes} minutes`,
    input.min_rating && `rated ${input.min_rating} or more`,
    Array.isArray(input.exclude_allergens) && input.exclude_allergens.length > 0 && `without ${input.exclude_allergens.join(", ")}`,
  ].filter(Boolean);
  return terms.length ? ` for ${terms.join(", ")}` : "";
}

/** One line a person can follow, for each call Genie makes. */
function sentence(part: DynamicToolUIPart): string {
  const input = (part.input ?? {}) as Record<string, unknown>;
  const cart = resultOf(part, "add_to_cart") ?? resultOf(part, "update_cart") ?? resultOf(part, "view_cart");
  switch (part.toolName) {
    case "search_restaurants": {
      const found = resultOf(part, "search_restaurants");
      const hidden = found?.hidden_matches.reduce((n, h) => n + h.count, 0) ?? 0;
      return `Searched${searchTerms(input)}${found ? `. ${plural(found.total_restaurants, "restaurant")} found${hidden ? `, ${plural(hidden, "dish").replace("dishs", "dishes")} left out for your diet or allergies` : ""}` : ""}`;
    }
    case "get_menu":
      return `Read the menu at ${resultOf(part, "get_menu")?.restaurant.name ?? "a restaurant"}`;
    case "add_to_cart": {
      const name = cart?.items.find((i) => i.dish_id === input.dish_id)?.name;
      return `Added ${name ?? "a dish"}${cart ? `. The cart is now ₹${cart.total}` : ""}`;
    }
    case "update_cart":
      return `${input.quantity === 0 ? "Removed a dish" : `Set a dish to ${input.quantity}`}${cart ? `. The cart is now ₹${cart.total}` : ""}`;
    case "view_cart":
      return "Looked at your cart";
    case "preview_order":
      return "Checked the order and prepared it for your yes";
    case "place_order":
      return resultOf(part, "place_order")?.status === "PLACED" ? "Placed the order" : "Needs your yes before ordering";
    case "track_order":
      return "Checked on your order";
    case "cancel_order":
      return "Cancelled the order";
    case "get_profile":
      return "Checked your profile";
    default:
      return part.toolName;
  }
}

/** What Genie did, step by step. It is open while working and folds away once it has replied. */
export function ToolTrace({ parts, working }: { parts: DynamicToolUIPart[]; working: boolean }) {
  if (!parts.length) return null;
  return (
    <details open={working} className="w-full text-base text-ink-soft">
      <summary className="cursor-pointer py-1 marker:text-ink-soft">{working ? "Working on it" : plural(parts.length, "step")}</summary>
      <ol className="ml-1 border-l-2 border-pista-deep pl-3">
        {parts.map((part) => {
          const refusal = refusalOf(part);
          return (
            <li key={part.toolCallId} className="py-0.5">
              {refusal ? `Refused: ${refusal}` : sentence(part)}
              <details className="text-sm">
                <summary className="cursor-pointer">{part.toolName}</summary>
                <pre className="max-h-60 overflow-auto rounded bg-paper p-2 text-xs whitespace-pre-wrap">
                  {JSON.stringify({ input: part.input, output: "output" in part ? (part.output as McpResult)?.structuredContent ?? refusal : undefined }, null, 1)}
                </pre>
              </details>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
