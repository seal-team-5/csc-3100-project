// Recipe filter categories and helpers shared by client and server.
export type RecipeFilter = { name: string; type: string };

// Labels come from the database. Diet labels and "no risk" results are partly
// derived from recipe text, so they only count once a person has reviewed them.
// Allergen warnings are always shown.
export const FILTER_GROUPS = [
  { type: 'cuisine', label: 'Cuisine' },
  { type: 'region', label: 'Region' },
  { type: 'protein', label: 'Main ingredient' },
  { type: 'course', label: 'Meal type' },
  { type: 'dish_type', label: 'Dish type' },
  { type: 'diet', label: 'Dietary preference' },
  { type: 'goal', label: 'Dietary goal' },
  { type: 'allergen', label: 'Contains' },
  { type: 'allergen_possible', label: 'May contain' },
  { type: 'life_stage', label: 'Life stage' },
  { type: 'taste', label: 'Taste' },
  { type: 'technique', label: 'Cooking method' },
  { type: 'appliance', label: 'Appliances' },
  { type: 'planning', label: 'Planning ahead' },
  { type: 'theme', label: 'Occasion' },
  { type: 'season', label: 'Season' },
  { type: 'store', label: 'Where to shop' },
] as const;

export type FilterType = (typeof FILTER_GROUPS)[number]['type'];

export const PREGNANCY_FILTER: RecipeFilter = {
  type: 'life_stage',
  name: 'Pregnancy',
};

export const ALLERGENS = [
  'Milk',
  'Egg',
  'Fish',
  'Crustacean shellfish',
  'Mollusc',
  'Tree nuts',
  'Peanut',
  'Wheat',
  'Gluten',
  'Soy',
  'Sesame',
  'Mustard',
  'Celery',
  'Sulphites',
  'Lupin',
] as const;

export type Allergen = (typeof ALLERGENS)[number];

/** Allowed values for each label type. Cuisine is handled separately. */
export const FILTER_VALUES: Record<
  Exclude<FilterType, 'cuisine'>,
  readonly string[]
> = {
  region: [
    'East Asian',
    'Southeast Asian',
    'South Asian',
    'Central Asian',
    'Middle Eastern',
    'North African',
    'Sub-Saharan African',
    'Mediterranean',
    'Western European',
    'Northern European',
    'Eastern European',
    'North American',
    'Latin American',
    'Caribbean',
    'Oceanian',
  ],
  protein: [
    'Chicken',
    'Beef',
    'Pork',
    'Lamb',
    'Goat',
    'Duck',
    'Other meat',
    'Fish',
    'Shellfish',
    'Seafood', // legacy category
    'Egg',
    'Beans/lentils',
    'Tofu/soy',
    'Cheese/dairy',
    'None',
  ],
  course: [
    'Breakfast',
    'Lunch',
    'Dinner main',
    'Starter',
    'Side',
    'Snack',
    'Dessert',
    'Drink',
    'Sauce/condiment',
    'Bread',
  ],
  dish_type: [
    'Soup',
    'Stew',
    'Curry',
    'Salad',
    'Sandwich',
    'Pasta',
    'Pizza', // legacy label
    'Rice dish',
    'Noodles',
    'Stir-fry',
    'Grill',
    'Casserole/bake',
    'Pie/tart',
    'Dumpling',
    'Flatbread/bread',
    'Cake',
    'Cookie',
    'Pudding',
    'Sauce/dip',
    'Other',
  ],
  diet: [
    'Vegetarian',
    'Vegan',
    'Pescatarian',
    'Gluten-free',
    'Dairy-free',
    'Egg-free',
    'No pork',
    'No alcohol',
  ],
  // Not in the database yet: needs nutrition data.
  goal: [
    'High-protein',
    'Low-carb',
    'Keto-friendly',
    'Lower-calorie',
    'High-fiber',
    'Lower-sodium',
  ],
  allergen: ALLERGENS,
  allergen_possible: ALLERGENS,
  life_stage: [PREGNANCY_FILTER.name],
  taste: [
    'Sweet',
    'Savory',
    'Spicy',
    'Sour/tangy',
    'Smoky',
    'Rich/creamy',
    'Fresh/light',
    'Umami',
    'Bitter',
  ],
  technique: [
    'Deep-frying',
    'Yeast dough',
    'Pastry',
    'Tempering/custard',
    'Sugar work',
    'Filleting/butchery',
    'Grilling',
    'Fermenting',
    // Legacy cooking methods
    'Baking',
    'Roasting',
    'Frying',
    'Stir-frying',
    'Steaming',
    'Slow cooking',
  ],
  appliance: [
    'Stovetop',
    'Oven',
    'Grill',
    'Blender',
    'Food processor',
    'Electric mixer',
    'Slow cooker',
    'Pressure cooker',
    'Microwave',
    'Air fryer',
    'Deep fryer',
    'Thermometer',
    'Ice cream maker',
    'No-cook',
  ],
  planning: [
    'Overnight step',
    'Needs marinating/chilling/proving',
    'Make-ahead',
    'Freezer-friendly',
  ],
  theme: [
    'Christmas',
    'Easter',
    'Eid',
    'Halloween',
    'Date night',
    'Dinner party',
    'BBQ/cookout',
    'Picnic',
    'Comfort food',
    'Street food',
    'Game day',
    'Kid-friendly flavors',
  ],
  season: ['Spring', 'Summer', 'Autumn', 'Winter', 'Any'],
  store: [
    'Any supermarket',
    'International market',
    'Butcher/fishmonger',
    'Specialty',
  ],
};

export type PregnancyStatus =
  | 'No risk ingredients found'
  | 'OK with changes'
  | 'Not recommended'
  | 'Unreviewed';

export type IngredientItem = {
  raw: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  aisle: string;
  optional: boolean;
  pantryStaple: boolean;
  quantityAssumed: boolean;
};

/** Top-level recipe fields added alongside `Filters`. All optional until backfilled. */
export type RecipeFilterFields = {
  pregnancy?: { status: PregnancyStatus; reasons: string[] };
  spiceLevel?: 0 | 1 | 2 | 3;
  activeMinutes?: number;
  totalMinutes?: number;
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced';
  cookwareCount?: number;
  applianceAlternatives?: string[];
  baseServings?: number;
  servingsEstimated?: boolean;
  costPerServing?: number; // USD estimate
  budgetTier?: '$' | '$$' | '$$$';
  nutritionPerServing?: {
    calories: number;
    protein: number;
    carbs: number;
    fiber: number;
    sugar: number;
    fat: number;
    saturatedFat: number;
    sodium: number;
  } | null;
  ingredientItems?: IngredientItem[];
  ingredientCount?: number;
  ratingAverage?: number | null;
  ratingCount?: number;
  source?: string;
  createdBy?: string;
  createdAt?: string | Date;
  status?: 'Published' | 'Needs review' | 'Test/hidden';
  dataFlags?: string[];
  enrichment?: {
    version: string;
    method: string;
    reviewed: boolean;
    costSource?: string;
    nutrition?: string;
  };
};

type FilterableRecipe = RecipeFilterFields & { Filters?: unknown };

const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const cuisines = [
  'Afghan',
  'Albanian',
  'Algerian',
  'American',
  'Antiguan',
  'Argentinian',
  'Armenian',
  'Aruban',
  'Australian',
  'Austrian',
  'Azerbaijani',
  'Bahamian',
  'Bangladeshi',
  'Barbadian',
  'Belgian',
  'Bolivian',
  'Botswanan',
  'Brazilian',
  'British',
  'Bulgarian',
  'Cambodian',
  'Canadian',
  'Caymanian',
  'Chilean',
  'Chinese',
  'Colombian',
  'Costa Rican',
  'Croatian',
  'Cuban',
  'Curaçaoan',
  'Cypriot',
  'Czech',
  'Danish',
  'Dominican',
  'Dutch',
  'Ecuadorian',
  'Egyptian',
  'Ethiopian',
  'Filipino',
  'Finnish',
  'French',
  'German',
  'Ghanaian',
  'Greek',
  'Grenadian',
  'Guatemalan',
  'Guyanese',
  'Haitian',
  'Honduran',
  'Hungarian',
  'Indian',
  'Indonesian',
  'Iranian',
  'Irish',
  'Israeli',
  'Italian',
  'Jamaican',
  'Japanese',
  'Kenyan',
  'Korean',
  'Kosovar',
  'Laotian',
  'Lebanese',
  'Malaysian',
  'Maltese',
  'Mexican',
  'Moroccan',
  'Mozambican',
  'New Zealand',
  'Nigerian',
  'Norwegian',
  'Pakistani',
  'Palestinian',
  'Panamanian',
  'Paraguayan',
  'Peruvian',
  'Polish',
  'Portuguese',
  'Puerto Rican',
  'Romanian',
  'Russian',
  'Saint Lucian',
  'Salvadoran',
  'Saudi Arabian',
  'Scottish',
  'Senegalese',
  'Slovakian',
  'South African',
  'Spanish',
  'Sri Lankan',
  'Surinamese',
  'Swedish',
  'Swiss',
  'Syrian',
  'Thai',
  'Trinidadian',
  'Tunisian',
  'Turkish',
  'Ukrainian',
  'Uruguayan',
  'Venezuelan',
  'Vietnamese',
  'Welsh',
  'Yemeni',
];
const cuisineNames = new Map(cuisines.map((name) => [key(name), name]));
// Country names still stored on records that have not been cleaned up.
for (const [country, name] of [
  ['Argentina', 'Argentinian'],
  ['France', 'French'],
  ['India', 'Indian'],
  ['Netherlands', 'Dutch'],
  ['Norway', 'Norwegian'],
  ['Slovak', 'Slovakian'],
  ['Slovakia', 'Slovakian'],
  ['United States', 'American'],
  ['Venezuela', 'Venezuelan'],
] as const)
  cuisineNames.set(key(country), name);

const valuesByType = new Map<string, Map<string, string>>(
  Object.entries(FILTER_VALUES).map(([type, names]) => [
    type,
    new Map(names.map((name) => [key(name), name])),
  ])
);

/** Older type names that may still be stored on recipes or user preferences. */
const TYPE_ALIASES: Record<string, FilterType> = {
  meal: 'course',
  dish: 'dish_type',
  method: 'technique',
};

/** Spellings accepted for a value, within its type. */
function alias(type: string, name: string, ...aliases: string[]) {
  for (const label of aliases) valuesByType.get(type)?.set(key(label), name);
}

alias('course', 'Starter', 'Starters', 'Appetizer', 'Appetizers');
alias('course', 'Side', 'Sides', 'Side dish', 'Side dishes');
alias('course', 'Dessert', 'Desserts', 'Pudding');
alias('course', 'Snack', 'Snacks');
alias('life_stage', 'Pregnancy', 'Pregnant', 'Pregnancy friendly');
alias('technique', 'Baking', 'Baked', 'Bake');
alias('technique', 'Grilling', 'Grilled', 'BBQ', 'Barbecue');
alias('technique', 'Roasting', 'Roast', 'Roasted');
alias('technique', 'Frying', 'Fried');
alias('technique', 'Deep-frying', 'Deep fried', 'DeepFry');
alias('technique', 'Stir-frying', 'Stir fry', 'Stir-fried');
alias('technique', 'Steaming', 'Steamed');
alias('technique', 'Slow cooking', 'Slow cooked', 'Slow cooker');
alias('dish_type', 'Soup', 'Soups');
alias('dish_type', 'Salad', 'Salads');
alias('dish_type', 'Curry', 'Curries');
alias('dish_type', 'Stew', 'Stews');
alias('dish_type', 'Casserole/bake', 'Casserole', 'Casseroles');
alias('dish_type', 'Sandwich', 'Sandwiches');
alias('dish_type', 'Pie/tart', 'Pie', 'Pies', 'Tart');
alias('dish_type', 'Flatbread/bread', 'Bread');
alias('dish_type', 'Cake', 'Cakes');
alias('protein', 'Seafood', 'Sea food');

/**
 * Legacy `category` and `tag` entries carry no usable type, so each spelling is
 * assigned to exactly one group.
 */
const legacyLabels = new Map<string, RecipeFilter>();

function legacy(type: FilterType, ...names: string[]) {
  for (const label of names) {
    const name = valuesByType.get(type)?.get(key(label));
    if (name) legacyLabels.set(key(label), { name, type });
  }
}

legacy('protein', 'Beef', 'Chicken', 'Lamb', 'Pork', 'Goat', 'Fish');
legacy('protein', 'Seafood', 'Sea food', 'Shellfish');
legacyLabels.set(key('Shellfish'), { name: 'Seafood', type: 'protein' });
legacy('course', 'Breakfast', 'Starter', 'Starters', 'Appetizer');
legacy('course', 'Appetizers', 'Side', 'Sides', 'Side dish', 'Side dishes');
legacy('course', 'Dessert', 'Desserts', 'Pudding', 'Snack', 'Snacks');
legacy('diet', 'Vegetarian', 'Vegan');
legacy('life_stage', 'Pregnancy', 'Pregnant', 'Pregnancy friendly');
legacy('technique', 'Baking', 'Baked', 'Bake', 'Grilling', 'Grilled', 'BBQ');
legacy('technique', 'Barbecue', 'Roasting', 'Roast', 'Roasted', 'Frying');
legacy('technique', 'Fried', 'Deep fried', 'DeepFry', 'Stir-frying');
legacy('technique', 'Stir fry', 'Stir-fried', 'Steaming', 'Steamed');
legacy('technique', 'Slow cooking', 'Slow cooked', 'Slow cooker');
legacy('dish_type', 'Pasta', 'Soup', 'Soups', 'Salad', 'Salads', 'Curry');
legacy('dish_type', 'Curries', 'Stew', 'Stews', 'Casserole', 'Casseroles');
legacy('dish_type', 'Sandwich', 'Sandwiches', 'Pizza', 'Pie', 'Pies');
legacy('dish_type', 'Bread', 'Cake', 'Cakes');

/**
 * Normalize legacy database filters, imported API labels, saved preferences and
 * the new typed labels. For recipes, use `visibleRecipeFilters`.
 */
export function normalizeRecipeFilters(
  filters: unknown,
  { includeDiet = true }: { includeDiet?: boolean } = {}
): RecipeFilter[] {
  if (!Array.isArray(filters)) return [];
  const result = new Map<string, RecipeFilter>();
  for (const filter of filters) {
    if (
      !filter ||
      typeof filter.name !== 'string' ||
      typeof filter.type !== 'string'
    )
      continue;
    const rawType = filter.type.trim().toLowerCase();
    const sourceType: string = TYPE_ALIASES[rawType] ?? rawType;
    const isLegacy = sourceType === 'category' || sourceType === 'tag';
    if (!isLegacy && sourceType !== 'cuisine' && !valuesByType.has(sourceType))
      continue;
    if (sourceType === 'diet' && !includeDiet) continue;

    for (const part of filter.name.split(',')) {
      const normalized = key(part);
      let canonical: RecipeFilter | undefined;
      if (isLegacy || sourceType === 'cuisine') {
        const cuisine = cuisineNames.get(normalized);
        canonical = cuisine
          ? { name: cuisine, type: 'cuisine' }
          : isLegacy
            ? legacyLabels.get(normalized)
            : undefined;
      } else {
        const name = valuesByType.get(sourceType)?.get(normalized);
        canonical = name ? { name, type: sourceType } : undefined;
      }
      if (canonical)
        result.set(`${canonical.type}:${canonical.name}`, canonical);
    }
  }
  return [...result.values()].sort(
    (a, b) =>
      FILTER_GROUPS.findIndex((group) => group.type === a.type) -
        FILTER_GROUPS.findIndex((group) => group.type === b.type) ||
      a.name.localeCompare(b.name)
  );
}

/**
 * Filters safe to show for a recipe: typed `diet` entries are hidden until the
 * recipe is reviewed. The query must return `enrichment` for them to appear.
 */
export function visibleRecipeFilters(
  recipe: FilterableRecipe
): RecipeFilter[] {
  return normalizeRecipeFilters(recipe.Filters, {
    includeDiet: recipe.enrichment?.reviewed === true,
  });
}

/**
 * True only if the recipe has been reviewed and neither contains nor may
 * contain any allergen the user avoids.
 */
export function matchesAllergies(
  recipe: FilterableRecipe,
  avoid: readonly Allergen[]
): boolean {
  if (avoid.length === 0) return true;
  if (recipe.enrichment?.reviewed !== true) return false;
  return !normalizeRecipeFilters(recipe.Filters).some(
    (filter) =>
      (filter.type === 'allergen' || filter.type === 'allergen_possible') &&
      (avoid as readonly string[]).includes(filter.name)
  );
}

/** True only for reviewed recipes with no pregnancy risk ingredients found. */
export function matchesPregnancy(recipe: FilterableRecipe): boolean {
  return (
    recipe.enrichment?.reviewed === true &&
    recipe.pregnancy?.status === 'No risk ingredients found'
  );
}
