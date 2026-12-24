"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageOf } from "@/lib/errors";
import { STEPS } from "./OrderTracker";
import { VegMark } from "./VegMark";

type Group = NonNullable<FunctionReturnType<typeof api.groups.view>>;

/** Survives a reload, so a friend keeps the name their dishes are under. Private modes may refuse. */
const savedName = {
  get() {
    try { return sessionStorage.getItem("friend-name") ?? ""; } catch { return ""; }
  },
  set(name: string) {
    try { sessionStorage.setItem("friend-name", name); } catch {}
  },
};

/** A friend's side of a group order. It becomes the order's status once the host has ordered. */
export function GroupOrder({ code }: { code: string }) {
  const group = useQuery(api.groups.view, { code });
  if (group === undefined) return <div className="h-96" aria-busy="true" />;
  if (group === null) {
    return (
      <div role="status">
        <h1 className="text-4xl">This group order is closed.</h1>
        <p className="mt-3">Ask whoever sent you the link for a new one.</p>
      </div>
    );
  }
  return group.state === "placed" ? <Placed group={group} /> : <Menu code={code} group={group} />;
}

function Placed({ group }: { group: Extract<Group, { state: "placed" }> }) {
  const cancelled = group.status === "CANCELLED";
  return (
    <div className="max-w-md">
      <h1 className="text-4xl">{cancelled ? "The host cancelled this order." : "The order is placed!"}</h1>
      {!cancelled && (
        <p role="status" className="mt-3 text-xl">{group.restaurant.name}: {STEPS.find(([status]) => status === group.status)?.[1]}</p>
      )}
      <div className="mt-6"><Bill group={group} /></div>
    </div>
  );
}

function Menu({ code, group }: { code: string; group: Extract<Group, { state: "open" }> }) {
  const add = useMutation(api.groups.add);
  const remove = useMutation(api.groups.remove);
  const [name, setName] = useState(savedName.get);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const working = useRef(false);

  const me = name.replace(/\s+/g, " ").trim();
  const mine = (dishId: string) => group.items.find((i) => i.dishId === dishId && i.addedBy === me)?.quantity ?? 0;
  const count = group.items.reduce((sum, i) => sum + i.quantity, 0);

  // One change at a time: on a slow phone, a second tap would otherwise order a second dish.
  // The ref stops it at once. `pending` only shows it, after the next render.
  async function change(dish: { id: string; name: string }, by: 1 | -1) {
    if (working.current) return;
    if (!me) {
      setNote({ text: "Enter your name first, so the host knows whose dish it is.", bad: true });
      nameField.current?.focus();
      return;
    }
    savedName.set(name);
    working.current = true;
    setPending(dish.id);
    try {
      await (by === 1 ? add({ code, name, dishId: dish.id, quantity: 1 }) : remove({ code, name, dishId: dish.id }));
      setNote({ text: `${by === 1 ? "Added" : "Removed one"} ${dish.name}.`, bad: false });
    } catch (e) {
      setNote({ text: messageOf(e), bad: true });
    } finally {
      working.current = false;
      setPending(null);
    }
  }

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_18rem] md:items-start">
      <div>
        <h1 className="text-4xl">Add your dish from {group.restaurant.name}</h1>
        {/* Stays in view, because this is where every button reports back. */}
        <div className="sticky top-0 z-10 mt-5 bg-pista pt-1">
          <div className="flex items-end justify-between gap-4">
            <label className="block max-w-xs flex-1">
              Your name
              <input ref={nameField} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" className="field mt-1" />
            </label>
            <a href="#group-bill" className="link py-2.5 tabular-nums md:hidden">{count} in cart, ₹{group.total}</a>
          </div>
          <p role={note?.bad ? "alert" : "status"} className={`min-h-6 py-1 ${note?.bad ? "text-beet" : ""}`}>{note?.text}</p>
        </div>
        {group.paused && <p role="alert" className="rounded-md bg-haldi px-3 py-2">{group.paused}</p>}
        {!group.paused && group.menu.length === 0 && <p>Nothing on this menu fits the host&apos;s diet and allergies.</p>}
        <ul>
          {group.menu.map((dish) => {
            const have = mine(dish.id);
            return (
              <li key={dish.id} className="flex items-center gap-3 border-b border-ink/15 py-2">
                <VegMark type={dish.vegType} />
                <span className="flex-1">{dish.name}</span>
                <span className="tabular-nums">₹{dish.price}</span>
                {have > 0 ? (
                  <span className="flex w-28 items-center justify-between">
                    <button className="size-11 cursor-pointer rounded-md text-xl hover:bg-ink/10" aria-label={`One less ${dish.name}`} aria-disabled={pending !== null} onClick={() => change(dish, -1)}>−</button>
                    <span className="font-semibold tabular-nums">{have}</span>
                    <button className="size-11 cursor-pointer rounded-md text-xl hover:bg-ink/10" aria-label={`One more ${dish.name}`} aria-disabled={pending !== null || group.paused !== null} onClick={() => change(dish, 1)}>+</button>
                  </span>
                ) : (
                  <button className="button-quiet w-28" aria-label={`Add ${dish.name}`} aria-disabled={pending !== null} disabled={group.paused !== null} onClick={() => change(dish, 1)}>
                    {pending === dish.id ? "Adding" : "Add"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="md:sticky md:top-6">
        <Bill group={group} />
        <p className="mt-3 text-ink-soft">The host places the order. Dishes that clash with their diet or allergies aren&apos;t shown.</p>
      </div>
    </div>
  );
}

function Bill({ group }: { group: Group }) {
  return (
    <section id="group-bill" aria-label="The group's cart" className="bill px-5 pt-6 pb-5">
      <h2 className="text-xl">Everyone&apos;s bill</h2>
      <ul className="mt-2">
        {group.items.map((i) => (
          <li key={`${i.dishId}-${i.addedBy ?? ""}`} className="bill-rule py-2 leading-snug">
            {i.quantity} × {i.name}
            <span className="block text-ink-soft">for {i.addedBy ?? "the host"}</span>
          </li>
        ))}
      </ul>
      <p className="bill-rule flex justify-between pt-2 text-xl font-bold"><span>Total</span><span className="tabular-nums">₹{group.total}</span></p>
    </section>
  );
}
