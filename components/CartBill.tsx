"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { VegMark } from "./VegMark";

const newShareCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => (b % 36).toString(36)).join("");

/** The live cart. Changes from Genie, another assistant or a friend's link show up by themselves. */
export function CartBill({ onCheckout, busy }: { onCheckout: () => void; busy: boolean }) {
  const cart = useQuery(api.carts.view, {});
  const setQuantity = useMutation(api.carts.setQuantity);
  const clear = useMutation(api.carts.clear);
  const share = useMutation(api.groups.share);
  const [note, setNote] = useState<string | null>(null);

  const attempt = (work: Promise<unknown>) => work.then(() => setNote(null), (e) => setNote(messageOf(e)));

  async function shareLink() {
    const limit = cart?.maxTotal;
    const lifted = limit ? ` Your ₹${limit} limit is off for this group order, so check the total before you say yes.` : "";
    try {
      const link = `${window.location.origin}/g/${await share({ code: newShareCode() })}`;
      // Some browsers only allow copying from a secure page, so fall back to showing the link.
      await navigator.clipboard.writeText(link).then(() => setNote(`Link copied. Friends can add dishes until you order.${lifted}`), () => setNote(link + lifted));
    } catch (e) {
      setNote(messageOf(e));
    }
  }

  if (!cart) return <div className="bill h-64" aria-busy="true" />;
  return (
    <section aria-label="Your cart" className="bill px-5 pt-6 pb-5">
      <h2 className="text-xl">{cart.restaurant?.name ?? "Your bill"}</h2>
      {cart.items.length === 0 ? (
        <p className="mt-2 text-ink-soft">Nothing here yet. Tell Genie what you feel like, and it will show up on this bill.</p>
      ) : (
        <>
          <p className="text-ink-soft">{cart.restaurant?.cuisine}, about {cart.etaMinutes} minutes away</p>
          <ul className="mt-3">
            {cart.items.map((item) => {
              const change = (quantity: number) => attempt(setQuantity({ dishId: item.dishId, quantity, addedBy: item.addedBy }));
              return (
                <li key={`${item.dishId}-${item.addedBy}`} className="bill-rule flex items-start gap-2 py-2.5">
                  <VegMark type={item.vegType} />
                  <div className="min-w-0 flex-1 leading-snug">
                    {item.name}
                    {item.addedBy && <span className="block text-ink-soft">for {item.addedBy}</span>}
                    <div className="mt-1 flex items-center">
                      <button type="button" aria-label={`One less ${item.name}`} onClick={() => change(item.quantity - 1)} className="-ml-2 size-9 cursor-pointer rounded text-xl hover:bg-ink/10">−</button>
                      <span className="w-6 text-center font-semibold tabular-nums">{item.quantity}</span>
                      <button type="button" aria-label={`One more ${item.name}`} onClick={() => change(item.quantity + 1)} className="size-9 cursor-pointer rounded text-xl hover:bg-ink/10">+</button>
                    </div>
                  </div>
                  <span className="tabular-nums">₹{item.lineTotal}</span>
                </li>
              );
            })}
          </ul>
          <div className="bill-rule flex items-baseline justify-between pt-3 text-2xl font-bold">
            <span>Total</span>
            <span className="tabular-nums">₹{cart.total}</span>
          </div>
          {cart.overBudget && <p className="mt-1 text-beet">Over your ₹{cart.budget} budget</p>}
          {cart.problems.map((p) => <p key={p} className="mt-1 text-beet">{p}</p>)}
          <button type="button" className="button mt-4 w-full" onClick={onCheckout} disabled={busy || cart.problems.length > 0}>Review and order</button>
          <div className="mt-2 flex justify-between">
            <button type="button" className="link min-h-11 cursor-pointer" onClick={shareLink}>Order with friends</button>
            <button type="button" className="link min-h-11 cursor-pointer" onClick={() => attempt(clear({}))}>Empty the cart</button>
          </div>
        </>
      )}
      {cart.avoiding.length > 0 && (
        <p className="bill-rule mt-3 pt-3 text-ink-soft">Keeping out {cart.avoiding.map((a) => a.replaceAll("_", " ")).join(", ")}</p>
      )}
      {note && <p role="status" className="mt-2 break-words">{note}</p>}
    </section>
  );
}
