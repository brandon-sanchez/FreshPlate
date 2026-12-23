import {
  allBasics,
  cleanName,
  nameKey,
  type KitchenBasic,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

/** One item offered for what the cook typed. */
export type BasicSuggestion = {
  name: string;
  /** The other name that matched, such as "chili flakes", or `null` when `name` did. */
  alias: string | null;
};

/** What the typed text could mean, from {@link searchBasics}. */
export type BasicSearch = {
  /** The item the text names exactly, by its name or another name for it, or `null`. */
  exact: string | null;
  /** Best match first. Holds one item when `isTypoMatch` is set. */
  suggestions: BasicSuggestion[];
  /** Whether nothing contains the text and the suggestion is only the nearest spelling. */
  isTypoMatch: boolean;
};

type Kind = "everyday" | "herbs" | "sauces" | "warm" | "always";

const STARTER_GROUPS: Record<Kind, { group: string; names: readonly string[] }> = {
  everyday: {
    group: "Everyday spices",
    names: [
      "Garlic powder",
      "Cumin",
      "Paprika",
      "Onion powder",
      "Chili powder",
      "Red pepper flakes",
      "Cayenne",
      "Smoked paprika",
    ],
  },
  herbs: {
    group: "Dried herbs",
    names: [
      "Oregano",
      "Thyme",
      "Bay leaves",
      "Dried basil",
      "Rosemary",
      "Dried parsley",
      "Italian seasoning",
    ],
  },
  sauces: {
    group: "Sauces and staples",
    names: [
      "Soy sauce",
      "Vinegar",
      "Worcestershire",
      "Dijon mustard",
      "Honey",
      "Sugar",
      "Flour",
      "Cornstarch",
    ],
  },
  warm: {
    group: "Warm spices",
    names: ["Cinnamon", "Nutmeg", "Ground ginger", "Allspice"],
  },
  always: {
    group: "Always on hand",
    names: ["Salt", "Black pepper", "Neutral oil", "Olive oil", "Water"],
  },
};

const MORE_BASICS: readonly [name: string, kind: Kind][] = [
  ["Sumac", "everyday"],
  ["Za'atar", "herbs"],
  ["Garam masala", "warm"],
  ["Turmeric", "everyday"],
  ["Coriander", "everyday"],
  ["Cardamom", "warm"],
  ["Curry powder", "everyday"],
  ["Cloves", "warm"],
  ["Star anise", "warm"],
  ["Fennel seeds", "everyday"],
  ["Mustard seeds", "everyday"],
  ["Fenugreek", "everyday"],
  ["Saffron", "everyday"],
  ["Five spice", "warm"],
  ["White pepper", "everyday"],
  ["Sichuan peppercorns", "everyday"],
  ["Gochugaru", "everyday"],
  ["Aleppo pepper", "everyday"],
  ["Chipotle powder", "everyday"],
  ["Ancho chili powder", "everyday"],
  ["Cajun seasoning", "everyday"],
  ["Taco seasoning", "everyday"],
  ["Old Bay", "everyday"],
  ["Herbes de Provence", "herbs"],
  ["Ras el hanout", "everyday"],
  ["Berbere", "everyday"],
  ["Dukkah", "everyday"],
  ["Caraway seeds", "everyday"],
  ["Celery salt", "everyday"],
  ["Dill", "herbs"],
  ["Sage", "herbs"],
  ["Marjoram", "herbs"],
  ["Tarragon", "herbs"],
  ["Dry mustard", "sauces"],
  ["Sesame seeds", "everyday"],
  ["Sesame oil", "sauces"],
  ["Fish sauce", "sauces"],
  ["Oyster sauce", "sauces"],
  ["Hoisin sauce", "sauces"],
  ["Hot sauce", "sauces"],
  ["Miso", "sauces"],
  ["Rice vinegar", "sauces"],
  ["Vanilla extract", "sauces"],
  ["Baking powder", "sauces"],
  ["Baking soda", "sauces"],
  ["Brown sugar", "sauces"],
  ["Maple syrup", "sauces"],
];

const ALIASES: Record<string, readonly string[]> = {
  "Red pepper flakes": ["chili flakes", "chilli flakes"],
  Cayenne: ["red pepper powder"],
  Coriander: ["cilantro seed", "dhania"],
  Cumin: ["jeera", "ground cumin"],
  Turmeric: ["haldi"],
  Gochugaru: ["korean chili flakes"],
  "Bay leaves": ["laurel"],
  Cornstarch: ["corn flour"],
  Dill: ["dill weed"],
  "Five spice": ["chinese five spice"],
};

const KIND_PATTERNS: readonly [Kind, RegExp][] = [
  ["sauces", /sauce|oil|vinegar|paste|syrup|sugar|flour|mustard$|stock|broth|honey/i],
  ["herbs", /herb|leaf|leaves|mint|chive|basil|parsley|oregano/i],
  ["warm", /pie|pumpkin|chai|sweet|mulling/i],
];

const KNOWN: readonly [name: string, kind: Kind][] = [
  ...(Object.keys(STARTER_GROUPS) as Kind[]).flatMap((kind) =>
    STARTER_GROUPS[kind].names.map((name): [string, Kind] => [name, kind]),
  ),
  ...MORE_BASICS,
];
const KIND_BY_KEY = new Map(KNOWN.map(([name, kind]) => [nameKey(name), kind]));

/**
 * Finds the household's items and well-known spices that match typed text, by
 * name, by another name ("chili flakes") or, when nothing contains the text,
 * by the nearest spelling ("cummin").
 */
export function searchBasics(list: KitchenBasicsList, query: string): BasicSearch {
  const key = nameKey(query);
  if (key === "") return { exact: null, suggestions: [], isTypoMatch: false };

  const names = distinctNames([...allBasics(list).map((b) => b.name), ...KNOWN.map(([name]) => name)]);
  const exact =
    names.find((name) => nameKey(name) === key) ??
    names.find((name) => aliasesOf(name).some((alias) => nameKey(alias) === key)) ??
    null;

  const matches = names.flatMap((name) => {
    const matched = [name, ...aliasesOf(name)].find((n) => nameKey(n).includes(key));
    if (matched === undefined) return [];
    return { name, alias: matched === name ? null : matched, leads: nameKey(matched).startsWith(key) };
  });
  if (matches.length > 0) {
    const ranked = [...matches].sort((a, b) => Number(b.leads) - Number(a.leads));
    return {
      exact,
      suggestions: ranked.map(({ name, alias }) => ({ name, alias })),
      isTypoMatch: false,
    };
  }

  const nearest = nearestName(names, key);
  return {
    exact,
    suggestions: nearest === null ? [] : [{ name: nearest, alias: null }],
    isTypoMatch: nearest !== null,
  };
}

/**
 * Returns the name to add for typed text: the item it names exactly, by any of
 * its names, or else the text itself, tidied.
 */
export function resolveName(list: KitchenBasicsList, typed: string): string {
  return searchBasics(list, typed).exact ?? cleanName(typed);
}

/**
 * Returns the id of the group an item most likely belongs in, or `null` when
 * there are no groups. A group the household renamed is recognized by the
 * items in it. Falls back to the first group.
 */
export function guessGroup(list: KitchenBasicsList, name: string): string | null {
  const kind =
    KIND_BY_KEY.get(nameKey(name)) ??
    KIND_PATTERNS.find(([, pattern]) => pattern.test(name))?.[0] ??
    "everyday";
  const named = list.find((g) => nameKey(g.name) === nameKey(STARTER_GROUPS[kind].group));
  if (named) return named.id;

  const ofKind = (group: KitchenBasicsList[number]) =>
    group.basics.filter((b) => KIND_BY_KEY.get(nameKey(b.name)) === kind).length;
  const [first, ...rest] = list;
  if (!first) return null;
  return rest.reduce((best, group) => (ofKind(group) > ofKind(best) ? group : best), first).id;
}

/**
 * Returns the ticked items in the order the picture row shows them: those in
 * `recentIds` first, in that order, then the rest from the end of the list
 * back, with salt, oil and other "Always on hand" starters last.
 */
export function orderForPictures(
  list: KitchenBasicsList,
  recentIds: readonly string[],
): KitchenBasic[] {
  const rank = (basic: KitchenBasic) => {
    const recent = recentIds.indexOf(basic.id);
    if (recent !== -1) return recent;
    return recentIds.length + (KIND_BY_KEY.get(nameKey(basic.name)) === "always" ? 1 : 0);
  };
  return allBasics(list)
    .filter((b) => b.onHand)
    .reverse()
    .sort((a, b) => rank(a) - rank(b));
}

function aliasesOf(name: string): readonly string[] {
  return ALIASES[name] ?? [];
}

function distinctNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = nameKey(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function nearestName(names: readonly string[], key: string): string | null {
  if (key.length <= 3) return null;
  const allowed = key.length > 4 ? 2 : 1;
  let best: { name: string; distance: number } | null = null;
  for (const name of names) {
    const distance = editDistance(key, nameKey(name));
    if (distance <= allowed && (best === null || distance < best.distance)) best = { name, distance };
  }
  return best?.name ?? null;
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, substitution);
    }
    previous = row;
  }
  return previous[b.length];
}
