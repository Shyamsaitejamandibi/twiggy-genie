/**
 * Loads data/*.json into Convex, replacing whatever is there. Safe to re-run: ids don't change.
 *   pnpm seed            the dev deployment
 *   pnpm seed --prod     production
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toDish, toRestaurant, type RawDish, type RawRestaurant } from "../lib/dataset";

const read = <T>(name: string): T[] => JSON.parse(readFileSync(`data/${name}.json`, "utf8"));

const restaurants = read<RawRestaurant>("restaurants");
const cityOf = new Map(restaurants.map((r) => [r.id, r.city]));
const tables = {
  restaurants: restaurants.map(toRestaurant),
  dishes: read<RawDish>("dishes").map((d) => toDish(d, cityOf.get(d.restaurant_id)!)),
};

const dir = mkdtempSync(join(tmpdir(), "twiggy-seed-"));
try {
  for (const [table, rows] of Object.entries(tables)) {
    const file = join(dir, `${table}.jsonl`);
    writeFileSync(file, rows.map((row) => JSON.stringify(row)).join("\n"));
    const target = process.argv.includes("--prod") ? ["--prod"] : [];
    execFileSync("npx", ["convex", "import", "--table", table, "--replace", "--yes", ...target, file], { stdio: "inherit" });
  }
} finally {
  rmSync(dir, { recursive: true });
}
