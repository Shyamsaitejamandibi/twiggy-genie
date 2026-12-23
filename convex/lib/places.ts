/** Cities we serve, with localities a user can pick as their address. */
export const PLACES: Record<string, { name: string; lat: number; lng: number }[]> = {
  Bengaluru: [
    { name: "MG Road", lat: 12.9756, lng: 77.6066 },
    { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { name: "Indiranagar", lat: 12.9784, lng: 77.6408 },
    { name: "Jayanagar", lat: 12.9308, lng: 77.5838 },
    { name: "Malleshwaram", lat: 13.0031, lng: 77.5643 },
  ],
  Mumbai: [
    { name: "Bandra Kurla Complex", lat: 19.0662, lng: 72.8693 },
    { name: "Bandra West", lat: 19.0596, lng: 72.8295 },
    { name: "Dadar", lat: 19.0178, lng: 72.8478 },
    { name: "Andheri East", lat: 19.1155, lng: 72.8727 },
    { name: "Powai", lat: 19.1176, lng: 72.906 },
  ],
  Delhi: [
    { name: "Connaught Place", lat: 28.6315, lng: 77.2167 },
    { name: "Karol Bagh", lat: 28.6519, lng: 77.1909 },
    { name: "Lajpat Nagar", lat: 28.5677, lng: 77.2433 },
    { name: "Hauz Khas", lat: 28.5494, lng: 77.2001 },
    { name: "Civil Lines", lat: 28.6814, lng: 77.2226 },
  ],
  Hyderabad: [
    { name: "Abids", lat: 17.3924, lng: 78.4752 },
    { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
    { name: "Secunderabad", lat: 17.4399, lng: 78.4983 },
    { name: "Charminar", lat: 17.3616, lng: 78.4747 },
    { name: "Uppal", lat: 17.4058, lng: 78.5591 },
  ],
  Chennai: [
    { name: "Egmore", lat: 13.0732, lng: 80.2609 },
    { name: "T. Nagar", lat: 13.0418, lng: 80.2341 },
    { name: "Mylapore", lat: 13.0368, lng: 80.2676 },
    { name: "Anna Nagar", lat: 13.085, lng: 80.2101 },
    { name: "Adyar", lat: 13.0012, lng: 80.2565 },
  ],
  Pune: [
    { name: "Shivajinagar", lat: 18.5308, lng: 73.8475 },
    { name: "Koregaon Park", lat: 18.5362, lng: 73.894 },
    { name: "Kothrud", lat: 18.5074, lng: 73.8077 },
    { name: "Swargate", lat: 18.5018, lng: 73.8636 },
    { name: "Viman Nagar", lat: 18.5679, lng: 73.9143 },
  ],
};

export const CITIES = Object.keys(PLACES);

const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune",
};

export function resolveCity(input: string): string | null {
  const key = input.trim().toLowerCase();
  return CITY_ALIASES[key] ?? CITIES.find((c) => c.toLowerCase() === key) ?? null;
}

/** An address in the city: the named locality, or the most central one. */
export function addressIn(city: string, locality?: string, line?: string) {
  const place = PLACES[city].find((p) => p.name === locality) ?? PLACES[city][0];
  const street = line?.trim();
  return { line: `${street ? `${street}, ` : ""}${place.name}, ${city}`, lat: place.lat, lng: place.lng };
}

type Point = { lat: number; lng: number };
const radians = (deg: number) => (deg * Math.PI) / 180;

function distanceKm(a: Point, b: Point): number {
  const h =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const ROAD_FACTOR = 1.3; // Roads are longer than straight lines.
const RIDER_KMPH = 25; // A two-wheeler in city traffic.

/** Delivery ETA is a dish's prep time plus this. */
export const travelMinutes = (from: Point, to: Point) =>
  Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / RIDER_KMPH) * 60);
