// Combines ingredients from several recipes into one grocery list.
export type RecipeGroup = { name: string; ingredients: string[] };

export type CombinedIngredient = {
  key: string; // normalized name, used for checkbox ids
  name: string; // display name
  amount: string; // ex: "1 cup + 1 tbsp" (can be empty)
  sources: string[]; // list of recipes this ingredient appears in
};

const UNICODE_FRACTIONS: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅛': '1/8',
};

//maps spelling variants to one unit
const UNIT_ALIASES: Record<string, string> = {
  cup: 'cup',
  cups: 'cup',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tbsp: 'tbsp',
  tbs: 'tbsp',
  tbl: 'tbsp',
  tblsp: 'tbsp',
  tblsps: 'tbsp',
  tbsps: 'tbsp',
  tsps: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tsp: 'tsp',
  gram: 'g',
  grams: 'g',
  g: 'g',
  kilogram: 'kg',
  kilograms: 'kg',
  kg: 'kg',
  milliliter: 'ml',
  milliliters: 'ml',
  ml: 'ml',
  liter: 'l',
  liters: 'l',
  l: 'l',
  ounce: 'oz',
  ounces: 'oz',
  oz: 'oz',
  pound: 'lb',
  pounds: 'lb',
  lb: 'lb',
  lbs: 'lb',
  pinch: 'pinch',
  pinches: 'pinch',
  clove: 'clove',
  cloves: 'clove',
  can: 'can',
  cans: 'can',
  slice: 'slice',
  slices: 'slice',
};

function parseQuantity(text: string): {
  quantity: number | null;
  rest: string;
} {
  let s = text;
  for (const [char, fraction] of Object.entries(UNICODE_FRACTIONS)) {
    s = s.replace(char, ` ${fraction}`);
  }
  s = s.replace(/\s+/g, ' ').trim();

  // Matches "1 1/2", "1/2", "1.5", or "2"
  const match = s.match(
    /^(?:(\d+(?:\.\d+)?)\s+)?(\d+)\/(\d+)|^(\d+(?:\.\d+)?)/
  );
  if (!match) return { quantity: null, rest: s };

  const quantity =
    match[4] !== undefined
      ? parseFloat(match[4])
      : (match[1] ? parseFloat(match[1]) : 0) +
        Number(match[2]) / Number(match[3]);

  return { quantity, rest: s.slice(match[0].length).trim() };
}

// Words that describe prep or size, not the ingredient itself
const NOISE_WORDS = new Set([
  'chopped',
  'diced',
  'minced',
  'sliced',
  'crushed',
  'peeled',
  'grated',
  'shredded',
  'fresh',
  'finely',
  'roughly',
  'small',
  'medium',
  'large',
]);

// Phrases with no quantity that just describe how the item is used
const PREFIX_PHRASES =
  /^(to serve|for serving|for brushing|for garnish|to garnish|to taste)\s+/;

function parseIngredient(raw: string) {
  const lower = raw.toLowerCase().trim().replace(PREFIX_PHRASES, '');
  const { quantity, rest } = parseQuantity(lower);

  let unit = '';
  let remainder = rest;
  const firstWord = rest.split(' ')[0].replace(/\.$/, '');
  if (quantity !== null && UNIT_ALIASES[firstWord]) {
    unit = UNIT_ALIASES[firstWord];
    remainder = rest.slice(rest.split(' ')[0].length).trim();
  }

  const name =
    remainder
      .replace(/^of\s+/, '')
      .replace(/\(.*?\)/g, '')
      .split(',')[0]
      .split(' ')
      .filter((word) => !NOISE_WORDS.has(word))
      .join(' ')
      .trim() || lower;

  return { quantity, unit, name };
}

// Very light plural handling, used only for grouping (not display)
function singularKey(name: string) {
  const words = name.split(' ');
  let last = words[words.length - 1];
  if (last.endsWith('ies')) last = last.slice(0, -3) + 'y';
  else if (last.endsWith('oes')) last = last.slice(0, -2);
  else if (last.endsWith('s') && !last.endsWith('ss') && last.length > 3)
    last = last.slice(0, -1);
  words[words.length - 1] = last;
  return words.join(' ');
}

const FRACTIONS: [number, string][] = [
  [0.25, '1/4'],
  [1 / 3, '1/3'],
  [0.5, '1/2'],
  [2 / 3, '2/3'],
  [0.75, '3/4'],
];

function formatQuantity(n: number) {
  const whole = Math.floor(n);
  const frac = n - whole;
  if (frac < 0.02) return String(whole);
  if (frac > 0.98) return String(whole + 1);
  const hit = FRACTIONS.find(([value]) => Math.abs(value - frac) < 0.02);
  if (hit) return whole ? `${whole} ${hit[1]}` : hit[1];
  return String(Math.round(n * 100) / 100);
}

const PLURALIZABLE: Record<string, string> = {
  cup: 'cups',
  clove: 'cloves',
  can: 'cans',
  slice: 'slices',
  pinch: 'pinches',
};

function formatAmount(qty: number, unit: string) {
  const label = qty > 1 && PLURALIZABLE[unit] ? PLURALIZABLE[unit] : unit;
  return `${formatQuantity(qty)}${label ? ` ${label}` : ''}`;
}

export function combineIngredients(
  groups: RecipeGroup[]
): CombinedIngredient[] {
  const combined = new Map<
    string,
    { name: string; totals: Map<string, number>; sources: Set<string> }
  >();

  for (const group of groups) {
    for (const raw of group.ingredients) {
      const { quantity, unit, name } = parseIngredient(raw);
      const key = singularKey(name);

      if (!combined.has(key)) {
        combined.set(key, { name, totals: new Map(), sources: new Set() });
      }
      const entry = combined.get(key)!;
      entry.sources.add(group.name);

      if (quantity !== null) {
        entry.totals.set(unit, (entry.totals.get(unit) ?? 0) + quantity);
      }
    }
  }

  return [...combined.entries()]
    .map(([key, { name, totals, sources }]) => ({
      key,
      name: name.charAt(0).toUpperCase() + name.slice(1),
      amount: [...totals.entries()]
        .map(([unit, qty]) => formatAmount(qty, unit))
        .join(' + '),
      sources: [...sources],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
