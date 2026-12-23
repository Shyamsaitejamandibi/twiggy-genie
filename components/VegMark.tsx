/** The mark printed on every food packet in India: a green dot, or a brown triangle. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const label = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" }[type];
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={`mt-[0.3em] size-3.5 shrink-0 ${type === "veg" ? "text-veg" : "text-nonveg"}`}>
      <rect x="1" y="1" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" />
      {type === "veg" ? <circle cx="8" cy="8" r="3.6" fill="currentColor" /> : <path d="M8 4l4.2 7.6H3.8z" fill="currentColor" />}
    </svg>
  );
}
