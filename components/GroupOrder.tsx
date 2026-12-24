"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { VegMark } from "./VegMark";

export function GroupOrder({ code }: { code: string }) {
  const group = useQuery(api.groups.view, { code });
  const add = useMutation(api.groups.add);
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);

  if (group === undefined) return <div className="h-96" aria-busy="true" />;
  if (group === null || !group.restaurant) {
    return <h1 className="text-4xl">This group order is closed.</h1>;
  }
  return (
    <div className="grid gap-8 md:grid-cols-[1fr_18rem] md:items-start">
      <div>
        <h1 className="text-4xl">Add your dish from {group.restaurant.name}</h1>
        {/* Stays in view, because this is where every Add button reports back. */}
        <div className="sticky top-0 mt-5 bg-pista pt-1">
          <label className="block max-w-xs">
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" className="field mt-1" />
          </label>
          <p role="status" className="min-h-6 py-1">{note}</p>
        </div>
        <ul>
          {group.menu.map((dish) => (
            <li key={dish.id} className="flex items-center gap-3 border-b border-ink/15 py-2">
              <VegMark type={dish.vegType} />
              <span className="flex-1">{dish.name}</span>
              <span className="tabular-nums">₹{dish.price}</span>
              <button
                className="button-quiet"
                aria-label={`Add ${dish.name}`}
                onClick={() =>
                  add({ code, name, dishId: dish.id, quantity: 1 }).then(() => setNote(`Added ${dish.name}.`), (e) => setNote(messageOf(e)))
                }
              >
                Add
              </button>
            </li>
          ))}
        </ul>
      </div>
      <section aria-label="The group's cart" className="bill px-5 pt-6 pb-5 md:sticky md:top-6">
        <h2 className="text-xl">Everyone&apos;s bill</h2>
        <ul className="mt-2">
          {group.items.map((i) => (
            <li key={`${i.dishId}-${i.addedBy}`} className="bill-rule py-2 leading-snug">
              {i.quantity} × {i.name}
              <span className="block text-ink-soft">for {i.addedBy ?? "the host"}</span>
            </li>
          ))}
        </ul>
        <p className="bill-rule flex justify-between pt-2 text-xl font-bold"><span>Total</span><span className="tabular-nums">₹{group.total}</span></p>
        <p className="mt-2 text-ink-soft">The host places the order. Dishes that clash with their diet or allergies aren&apos;t shown.</p>
      </section>
    </div>
  );
}
