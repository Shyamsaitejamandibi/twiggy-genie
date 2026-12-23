type Person = { diet: string; usuals: { name: string; restaurant: { name: string } }[] };

/** Openers that suit the time of day in India, plus their usual if they have one. */
export function suggestionsFor({ diet, usuals }: Person, now: Date): string[] {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(now));
  const meat = diet === "nonveg";
  const byTime =
    hour >= 5 && hour < 11
      ? ["A light South Indian breakfast", "Idli ya dosa, jaldi wala"]
      : hour >= 11 && hour < 16
        ? [meat ? "Chicken biryani for lunch, for two" : "A filling veg lunch under ₹300", "Kuch healthy, 30 minute mein"]
        : hour >= 16 && hour < 19
          ? ["Street food for an evening snack", "Kuch teekha, 250 ke andar"]
          : hour >= 19 && hour < 23
            ? [meat ? "Butter chicken for dinner" : "A paneer dinner for two", "Kuch teekha mangwa do, 300 ke andar"]
            : ["Something sweet, as fast as you can", "Late night biryani under ₹350"];
  const usual = usuals[0];
  return usual ? [`My usual ${usual.name} from ${usual.restaurant.name}`, ...byTime] : byTime;
}
