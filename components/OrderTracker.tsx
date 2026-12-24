"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";

export const STEPS = [
  ["PLACED", "Order sent"],
  ["ACCEPTED", "Restaurant accepted"],
  ["PREPARING", "Being cooked"],
  ["OUT_FOR_DELIVERY", "On its way"],
  ["DELIVERED", "Delivered"],
] as const;

const time = (at: number) =>
  new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Subscribes to one order. Convex pushes each status change over its WebSocket. */
export function OrderTracker({ orderId }: { orderId: string }) {
  const order = useQuery(api.orders.track, { orderId });
  const cancel = useMutation(api.orders.cancel);
  const [error, setError] = useState<string | null>(null);
  if (!order) return <div className="h-40 w-full max-w-md rounded-lg bg-paper/60" aria-busy="true" />;

  const cancelled = order.status === "CANCELLED";
  return (
    <section aria-label={`Order from ${order.restaurant.name}`} className="w-full max-w-md rounded-lg bg-paper p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg">{order.restaurant.name}</h2>
        <span className="font-semibold tabular-nums">₹{order.total}</span>
      </div>
      <p className="text-ink-soft">{order.items.map((i) => `${i.quantity} × ${i.name}${i.addedBy ? ` for ${i.addedBy}` : ""}`).join(", ")}</p>
      {cancelled ? (
        <p className="mt-3 font-semibold text-beet">Cancelled. You won&apos;t be charged.</p>
      ) : (
        <ol className="mt-3" aria-live="polite">
          {STEPS.map(([status, label], i) => {
            const reached = order.history.find((h) => h.status === status);
            const current = order.status === status;
            return (
              <li key={status} className="relative flex gap-3 pb-2 last:pb-0">
                {i < STEPS.length - 1 && (
                  <span className={`absolute top-4 bottom-[-0.4rem] left-[5px] w-0.5 ${order.history[i + 1] ? "bg-ink" : "bg-pista-deep"}`} />
                )}
                <span className={`relative mt-1.5 size-3 shrink-0 rounded-full ${reached ? (current ? "bg-beet" : "bg-ink") : "bg-pista-deep"}`} />
                <span className={current ? "font-bold" : reached ? "" : "text-ink-soft"}>{label}</span>
                {reached && <time className="ml-auto text-ink-soft tabular-nums">{time(reached.at)}</time>}
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 text-ink-soft">
        {order.status === "DELIVERED" || cancelled ? order.address : `About ${order.etaMinutes} minutes from ordering, to ${order.address}`}
      </p>
      {order.canCancel && (
        <button
          className="link mt-2 cursor-pointer"
          onClick={() => cancel({ orderId }).then(() => setError(null), (e) => setError(messageOf(e)))}
        >
          Cancel order
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-beet">{error}</p>}
    </section>
  );
}
