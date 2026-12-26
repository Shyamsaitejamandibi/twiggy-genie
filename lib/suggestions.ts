import type { Weather } from "./weather";

type Person = { diet: string; usuals: { name: string; restaurant: { name: string } }[] };

/** Each names a spice level, which every city can match, so Genie has something to search on. */
const BY_WEATHER: Record<Weather["feel"], string[]> = {
  wet: ["Baarish ho rahi hai, kuch garam aur teekha"],
  hot: ["Something light and not spicy for this heat"],
  cold: ["Something hot and spicy for this cold weather"],
  mild: [],
};

/** Openers that suit the time of day in India and the weather, plus their usual if they have one. */
export function suggestionsFor({ diet, usuals }: Person, now: Date, weather: Weather | null): string[] {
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
  return [
    ...(usual ? [`My usual ${usual.name} from ${usual.restaurant.name}`] : []),
    ...(weather ? BY_WEATHER[weather.feel] : []),
    ...byTime,
  ];
}
