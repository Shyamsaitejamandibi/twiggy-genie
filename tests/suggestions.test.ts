import { afterEach, describe, expect, it, vi } from "vitest";
import { CITIES } from "../convex/lib/places";
import { suggestionsFor } from "../lib/suggestions";
import { describe as weatherFrom, weatherIn } from "../lib/weather";

const me = { diet: "veg", usuals: [] };
const lunch = new Date("2026-12-26T07:00:00Z"); // 12:30 in India

afterEach(() => void vi.unstubAllGlobals());

describe("weather", () => {
  it.each([
    [24, 24, 0, "clear", "mild"], [35, 38, 1, "clear", "hot"], [10, 8, 45, "foggy", "cold"],
    [27, 31, 63, "raining", "wet"], [36, 41, 95, "stormy", "wet"], [22, 22, 3, "cloudy", "mild"],
  ])("reads %d°, feels like %d°, code %d as %s and %s", (temperature, feelsLike, code, sky, feel) => {
    expect(weatherFrom(temperature, feelsLike, code)).toEqual({ temperature, sky, feel });
  });

  it("knows where every city is", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ current: { temperature_2m: 24.4, apparent_temperature: 24, weather_code: 0 } }));
    for (const city of CITIES) expect(await weatherIn(city), city).toEqual({ temperature: 24, sky: "clear", feel: "mild" });
    expect(await weatherIn("Paris")).toBeNull();
  });

  it("gives nothing, rather than an error, when the service fails", async () => {
    for (const broken of [
      async () => { throw new Error("offline"); },
      async () => new Response("busy", { status: 503 }),
      async () => new Response("not json"),
      async () => Response.json({ error: true }),
      async () => Response.json({ current: { temperature_2m: null } }),
    ]) {
      vi.stubGlobal("fetch", broken);
      expect(await weatherIn("Pune")).toBeNull();
    }
  });
});

describe("suggestions", () => {
  it("add one for the weather, and only when there is something to say about it", () => {
    const plain = suggestionsFor(me, lunch, null);
    expect(suggestionsFor(me, lunch, weatherFrom(24, 24, 0))).toEqual(plain);
    expect(suggestionsFor(me, lunch, weatherFrom(27, 30, 61))).toEqual(["Baarish ho rahi hai, kuch garam aur teekha", ...plain]);
  });
  it("keep the usual order first", () => {
    const regular = { ...me, usuals: [{ name: "Masala Dosa", restaurant: { name: "Sweet Corner 85" } }] };
    expect(suggestionsFor(regular, lunch, weatherFrom(38, 40, 0))[0]).toBe("My usual Masala Dosa from Sweet Corner 85");
  });
});
