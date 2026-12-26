import type { CITIES } from "@/convex/lib/places";

export type Weather = { temperature: number; sky: string; feel: "wet" | "hot" | "cold" | "mild" };

const COORDINATES: Record<(typeof CITIES)[number], string> = {
  Bengaluru: "latitude=12.97&longitude=77.59",
  Mumbai: "latitude=19.08&longitude=72.88",
  Delhi: "latitude=28.61&longitude=77.21",
  Hyderabad: "latitude=17.39&longitude=78.49",
  Chennai: "latitude=13.08&longitude=80.27",
  Pune: "latitude=18.52&longitude=73.86",
};

/** Turns a reading into words. `code` is a WMO weather code: 51 and up is something falling from the sky. */
export function describe(temperature: number, feelsLike: number, code: number): Weather {
  return {
    temperature: Math.round(temperature),
    sky: code >= 95 ? "stormy" : code >= 51 ? "raining" : code >= 45 ? "foggy" : code >= 3 ? "cloudy" : "clear",
    feel: code >= 51 ? "wet" : feelsLike >= 33 ? "hot" : feelsLike <= 15 ? "cold" : "mild",
  };
}

/**
 * The weather in a city now, or null. It only decorates the suggestions, so a slow or broken
 * weather service must never hold up the page. Only the city's coordinates leave our server.
 */
export async function weatherIn(city: string): Promise<Weather | null> {
  const where = COORDINATES[city];
  if (!where) return null;
  try {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?${where}&current=temperature_2m,apparent_temperature,weather_code`,
      { next: { revalidate: 1800 }, signal: AbortSignal.timeout(1000) },
    );
    if (!response.ok) return null;
    const { temperature_2m, apparent_temperature, weather_code } = (await response.json()).current;
    if (![temperature_2m, apparent_temperature, weather_code].every(Number.isFinite)) return null;
    return describe(temperature_2m, apparent_temperature, weather_code);
  } catch {
    return null;
  }
}
