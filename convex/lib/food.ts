/**
 * The food-safety rules. Pure functions, no database, so every surface (MCP, web,
 * group links) shares one implementation and the tests can cover it exhaustively.
 */
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

/** Allergens we can check: the dataset's seven tags, plus fish, which we infer from names. */
export const KNOWN_ALLERGENS = [
  "dairy", "egg", "fish", "gluten", "peanut", "shellfish", "soy", "tree_nut",
] as const;

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut"], groundnut: ["peanut"], mungfali: ["peanut"], moongphali: ["peanut"],
  // "Nuts" is ambiguous, so it blocks both kinds.
  nut: ["peanut", "tree_nut"],
  tree_nut: ["tree_nut"], treenut: ["tree_nut"], cashew: ["tree_nut"], kaju: ["tree_nut"],
  almond: ["tree_nut"], badam: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  pista: ["tree_nut"], hazelnut: ["tree_nut"],
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"], cheese: ["dairy"], paneer: ["dairy"],
  butter: ["dairy"], ghee: ["dairy"], cream: ["dairy"], curd: ["dairy"], yogurt: ["dairy"],
  dahi: ["dairy"], doodh: ["dairy"],
  gluten: ["gluten"], wheat: ["gluten"], maida: ["gluten"], celiac: ["gluten"], coeliac: ["gluten"],
  egg: ["egg"], anda: ["egg"],
  soy: ["soy"], soya: ["soy"], soybean: ["soy"], tofu: ["soy"],
  shellfish: ["shellfish"], prawn: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"],
  lobster: ["shellfish"], crustacean: ["shellfish"], jhinga: ["shellfish"], mollusc: ["shellfish"],
  mollusk: ["shellfish"], oyster: ["shellfish"], clam: ["shellfish"], mussel: ["shellfish"], squid: ["shellfish"],
  fish: ["fish"], machli: ["fish"], seafood: ["fish", "shellfish"],
  // Phrases whose words would mislead if read one at a time.
  peanut_butter: ["peanut"], coconut_milk: ["coconut"], almond_milk: ["tree_nut"], soy_milk: ["soy"],
};

const singular = (word: string) =>
  word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

/** Words that say "avoid this" without naming anything. */
const FILLER = new Set(
  ("no non not none nil null nothing without any all avoid contains containing i im am is my please the to of from severe mild " +
    "allergy allergies allergic allergen allergens intolerant intolerance free product products").split(" "),
);

/**
 * "Peanuts", "no shell fish", "dairy, soy sauce" and so on, as canonical tags. A phrase with
 * no word we know is kept whole, so callers can warn about it instead of losing it.
 */
export function normalizeAllergens(input: readonly string[]): string[] {
  const out = new Set<string>();
  for (const phrase of input.flatMap((raw) => raw.toLowerCase().replaceAll("'", "").split(/[,;/&+|]|\b(?:and|or)\b/))) {
    const words = phrase.split(/[^\p{L}\p{M}]+/u).filter((w) => w.length > 1 && !FILLER.has(w)).map(singular);
    if (!words.length) continue;
    const found: string[] = [];
    for (let i = 0; i < words.length; i++) {
      const pair = i + 1 < words.length ? [`${words[i]}_${words[i + 1]}`, words[i] + words[i + 1]].find((k) => ALLERGEN_SYNONYMS[k]) : undefined;
      if (pair) i++;
      const key = pair ?? words[i];
      if (ALLERGEN_SYNONYMS[key]) found.push(key);
    }
    // In "cashew nuts" the first word already says which kind.
    const specific = found.filter((key) => key !== "nut");
    for (const key of specific.length ? specific : found) for (const tag of ALLERGEN_SYNONYMS[key]) out.add(tag);
    if (!found.length) out.add(words.join("_"));
  }
  return [...out].sort();
}

/** Allergies we hold no data for. We cannot promise safety, so callers must warn. */
export const unverifiableAllergens = (allergens: readonly string[]) =>
  allergens.filter((a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a));

/** What a dish name gives away, in case its tags are missing something. */
const NAME_CLUES: [RegExp, string][] = [
  [/\b(prawns?|shrimps?|crabs?|lobsters?)\b/i, "shellfish"],
  [/\b(fish|pomfret|surmai|salmon|tuna)\b/i, "fish"],
  [/\bpeanuts?\b/i, "peanut"],
  [/\b(cashews?|kaju|almonds?|badam|pista|walnuts?)\b/i, "tree_nut"],
  [/\b(eggs?|omelettes?|anda)\b/i, "egg"],
  [/\b(paneer|butter|cheese|makhani|malai|lassi|raita|custard|kheer)\b/i, "dairy"],
  [/\b(noodles|pav|paratha|puri|bhature|naan|roti|rava|brownie|roll)\b/i, "gluten"],
  [/\b(soya?|tofu|manchurian|schezwan)\b/i, "soy"],
];
const MEAT_NAME = /\b(chicken|mutton|lamb|goat|beef|pork|keema|fish|prawns?|shrimps?|crabs?)\b/i;
const EGG_NAME = /\b(eggs?|omelettes?|anda)\b/i;

export type DishFacts = {
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
};

/** Tagged allergens plus whatever the name reveals. */
export function dishAllergens(dish: DishFacts): string[] {
  const found = new Set(dish.allergens);
  for (const [clue, tag] of NAME_CLUES) if (clue.test(dish.name)) found.add(tag);
  return [...found].sort();
}

/** Why this person can't have this dish. An empty list means it is fine. */
export function blockReasons(dish: DishFacts, diet: Diet, avoid: readonly string[]): string[] {
  const reasons: string[] = [];
  const present = dishAllergens(dish);
  for (const allergen of avoid) {
    const mentioned = dish.name.toLowerCase().includes(allergen.replaceAll("_", " "));
    if (present.includes(allergen) || mentioned) reasons.push(`contains ${allergen.replaceAll("_", " ")}`);
  }

  const hasMeat = dish.vegType === "nonveg" || MEAT_NAME.test(dish.name);
  const hasEgg = dish.vegType === "egg" || EGG_NAME.test(dish.name);
  if (diet !== "nonveg" && hasMeat) reasons.push(`not ${diet}: contains meat or seafood`);
  else if ((diet === "veg" || diet === "jain") && hasEgg) reasons.push(`not ${diet}: contains egg`);
  else if (diet === "jain" && !dish.jainFriendly) reasons.push("not Jain-friendly");
  return reasons;
}
