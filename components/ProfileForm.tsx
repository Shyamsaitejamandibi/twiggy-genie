"use client";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { KNOWN_ALLERGENS, type Diet } from "@/convex/lib/food";
import { CITIES, PLACES } from "@/convex/lib/places";
import { messageOf } from "@/lib/errors";

const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian", jain: "Jain", eggetarian: "Vegetarian, plus eggs", nonveg: "I eat everything",
};

export function ProfileForm() {
  const me = useQuery(api.users.me, {});
  // The form keeps its own state after the first load, so a background update can't undo typing.
  return me ? <Fields key={me.id} me={me} /> : <div className="h-96" aria-busy="true" />;
}

function Fields({ me }: { me: NonNullable<ReturnType<typeof useQuery<typeof api.users.me>>> }) {
  const update = useMutation(api.users.updateProfile);
  const router = useRouter();
  const [city, setCity] = useState(me.city);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  // Stored as "12 Rose Villa, Koramangala, Bengaluru".
  const parts = me.address.split(", ");
  const locality = parts.at(-2);
  const other = me.allergens.filter((a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a));

  async function save(form: FormData) {
    try {
      await update({
        diet: form.get("diet") as Diet,
        allergens: [...form.getAll("allergen").map(String), ...String(form.get("other")).split(",")],
        city,
        locality: String(form.get("locality")),
        line: String(form.get("line")),
        budget: form.get("budget") ? Number(form.get("budget")) : null,
      });
      if (!me.onboarded) router.push("/");
      else setStatus({ ok: true, text: "Saved. Genie and your connected assistants will use this from now on." });
    } catch (error) {
      setStatus({ ok: false, text: messageOf(error) });
    }
  }

  return (
    // onSubmit rather than action, because React resets uncontrolled fields after an action.
    <form
      className="flex flex-col gap-7"
      onSubmit={(e) => {
        e.preventDefault();
        void save(new FormData(e.currentTarget));
      }}
    >
      <fieldset>
        <legend className="font-bold">What do you eat?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {Object.entries(DIET_LABELS).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md bg-paper px-3 has-checked:outline-2 has-checked:outline-ink">
              <input type="radio" name="diet" value={value} defaultChecked={me.diet === value} className="size-4 accent-beet" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-bold">What are you allergic to?</legend>
        <p className="text-ink-soft">Dishes with these can&apos;t be added to your cart, by you or by any assistant.</p>
        <div className="mt-2 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {KNOWN_ALLERGENS.map((a) => (
            <label key={a} className="flex min-h-11 cursor-pointer items-center gap-2 capitalize">
              <input type="checkbox" name="allergen" value={a} defaultChecked={me.allergens.includes(a)} className="size-4 accent-beet" />
              {a.replace("_", " ")}
            </label>
          ))}
        </div>
        <label className="mt-2 block">
          Anything else, separated by commas
          <input name="other" defaultValue={other.join(", ")} maxLength={200} className="field mt-1" />
        </label>
        {me.unverifiable.length > 0 && (
          <p className="mt-2 rounded bg-haldi px-3 py-1.5">Restaurants don&apos;t tell us about {me.unverifiable.join(", ")}. Check with them before you eat.</p>
        )}
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-bold">Where should food come?</legend>
        <label>
          City
          <select value={city} onChange={(e) => setCity(e.target.value)} className="field mt-1">
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>
          Area
          <select key={city} name="locality" defaultValue={locality} className="field mt-1">
            {PLACES[city].map((p) => <option key={p.name}>{p.name}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">
          Flat, building and street
          <input name="line" defaultValue={parts.slice(0, -2).join(", ")} maxLength={120} autoComplete="street-address" className="field mt-1" />
        </label>
      </fieldset>
      <label>
        <span className="font-bold">Usual budget for an order, in rupees</span>
        <input name="budget" type="number" min={1} step={1} inputMode="numeric" defaultValue={me.budget ?? ""} className="field mt-1 max-w-40 block" />
        <span className="text-ink-soft">Optional. Genie asks you twice before going over it.</span>
      </label>
      <div>
        <button className="button">{me.onboarded ? "Save profile" : "Save and start ordering"}</button>
        {status && <p role="status" className={`mt-3 ${status.ok ? "" : "text-beet"}`}>{status.text}</p>}
      </div>
    </form>
  );
}
