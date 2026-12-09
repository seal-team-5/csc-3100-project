// Unit tests for recipe types, filtering and result helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareByRating,
  resultFor,
  getRecipeResult,
  isAvoidFilter,
  normalizeAvoidFilters,
  violatedAvoids,
} from './recipes.ts';
import type { RecipeFilter, RecipeSummary } from './recipes.ts';

const recipe = (id: string, filters: RecipeFilter[]): RecipeSummary => ({
  id,
  name: id,
  image: '',
  filters,
});

const italian = { type: 'cuisine', name: 'Italian' };
const moroccan = { type: 'cuisine', name: 'Moroccan' };
const vegetarian = { type: 'category', name: 'Vegetarian' };
const beef = { type: 'category', name: 'Beef' };
const pregnancy = { type: 'life_stage', name: 'Pregnancy' };

test('Pregnancy is preserved when choosing a closest match', () => {
  const tagged = recipe('tagged', [moroccan, pregnancy]);
  const untagged = recipe('untagged', [italian]);
  assert.equal(getRecipeResult([untagged], [pregnancy]), null);
  assert.equal(
    getRecipeResult([untagged, tagged], [pregnancy, italian])?.recipe.id,
    tagged.id
  );
  assert.equal(getRecipeResult([tagged], [pregnancy])?.exactMatch, true);
});

const italianVeg = recipe('italian-veg', [italian, vegetarian]);
const moroccanBeef = recipe('moroccan-beef', [moroccan, beef]);
const frenchVeg = recipe('french-veg', [
  { type: 'cuisine', name: 'French' },
  vegetarian,
]);

test('no filters matches everything', () => {
  assert.equal(resultFor(italianVeg, []).exactMatch, true);
});

test('multiple cuisines are OR', () => {
  const filters = [italian, moroccan];
  assert.equal(resultFor(italianVeg, filters).exactMatch, true);
  assert.equal(resultFor(moroccanBeef, filters).exactMatch, true);
  assert.equal(resultFor(frenchVeg, filters).exactMatch, false);
});

test('non-cuisine filters are still AND', () => {
  assert.equal(resultFor(italianVeg, [vegetarian]).exactMatch, true);
  assert.equal(resultFor(italianVeg, [beef, vegetarian]).exactMatch, false);
});

test('cuisine OR combines with category AND', () => {
  const filters = [italian, moroccan, vegetarian];
  assert.equal(resultFor(italianVeg, filters).exactMatch, true);
  assert.equal(resultFor(moroccanBeef, filters).exactMatch, false); // wrong category
  assert.equal(resultFor(frenchVeg, filters).exactMatch, false); // wrong cuisine
});

test('changedFilters lists only the unmet filters', () => {
  const result = resultFor(frenchVeg, [italian, moroccan, vegetarian]);
  assert.deepEqual(result.changedFilters, [italian, moroccan]);
});

test('getRecipeResult prefers an exact match with multiple cuisines', () => {
  for (let i = 0; i < 20; i++) {
    const result = getRecipeResult(
      [italianVeg, moroccanBeef, frenchVeg],
      [italian, moroccan]
    );
    assert.equal(result?.exactMatch, true);
    assert.notEqual(result?.recipe.id, 'french-veg');
  }
});

test('getRecipeResult returns null with no recipes', () => {
  assert.equal(getRecipeResult([], [italian]), null);
});

// ---- tests for Allergy & exclusion filters!!!---

const avoid = (name: string): RecipeFilter => ({ type: 'allergen', name });

// Modeled on the Air Fryer Egg Rolls data
const eggRolls = recipe('egg-rolls', [
  { type: 'cuisine', name: 'Chinese' },
  avoid('Egg'),
  avoid('Soy'),
  avoid('Wheat'),
  { type: 'allergen_possible', name: 'Sulphites' },
  { type: 'diet', name: 'Dairy-free' },
]);

// Modeled on Achiote Oil, which has no allergen tags at all
const achiote = recipe('achiote', [
  { type: 'diet', name: 'Vegan' },
  { type: 'course', name: 'Sauce/condiment' },
]);

// Only a "may contain" tag, plus Pregnancy
const bread = recipe('bread', [
  { type: 'allergen_possible', name: 'Gluten' },
  pregnancy,
]);

test('isAvoidFilter is true for allergen and allergen_possible only', () => {
  assert.equal(isAvoidFilter(avoid('Egg')), true);
  assert.equal(isAvoidFilter({ type: 'allergen_possible', name: 'Egg' }), true);
  assert.equal(isAvoidFilter(vegetarian), false);
  assert.equal(isAvoidFilter(italian), false);
});

test('violatedAvoids finds contained and possible allergens', () => {
  assert.deepEqual(violatedAvoids(eggRolls, [avoid('Egg')]), [avoid('Egg')]);
  // a "may contain" tag also counts
  assert.deepEqual(violatedAvoids(eggRolls, [avoid('Sulphites')]), [
    avoid('Sulphites'),
  ]);
  assert.equal(violatedAvoids(bread, [avoid('Gluten')]).length, 1);
});

test('violatedAvoids is empty when the recipe is clear', () => {
  assert.deepEqual(violatedAvoids(eggRolls, [avoid('Peanut')]), []);
  assert.deepEqual(violatedAvoids(eggRolls, []), []);
  assert.deepEqual(violatedAvoids(eggRolls, [vegetarian]), []);
});

test('an avoided allergen hides recipes that contain it', () => {
  const result = resultFor(eggRolls, [avoid('Egg')]);
  assert.equal(result.exactMatch, false);
  assert.deepEqual(result.changedFilters, [avoid('Egg')]);
});

test('an avoided allergen does not require the tag on other recipes', () => {
  const result = resultFor(achiote, [avoid('Egg')]);
  assert.equal(result.exactMatch, true);
  assert.deepEqual(result.changedFilters, []);
});

test('avoided allergens combine with cuisine OR and other filters', () => {
  const chinese = { type: 'cuisine', name: 'Chinese' };
  const dairyFree = { type: 'diet', name: 'Dairy-free' };
  assert.equal(
    resultFor(eggRolls, [chinese, italian, dairyFree, avoid('Peanut')])
      .exactMatch,
    true
  );
  assert.equal(resultFor(eggRolls, [chinese, avoid('Soy')]).exactMatch, false);
});

test('getRecipeResult never suggests a recipe with an avoided allergen', () => {
  for (let i = 0; i < 25; i++) {
    const result = getRecipeResult([eggRolls, achiote], [avoid('Egg')]);
    assert.equal(result?.recipe.id, 'achiote');
  }
});

test('getRecipeResult returns null instead of relaxing an allergen', () => {
  assert.equal(getRecipeResult([eggRolls], [avoid('Egg')]), null);
  assert.equal(
    getRecipeResult([eggRolls, bread], [avoid('Egg'), avoid('Gluten')]),
    null
  );
});

test('getRecipeResult still relaxes other filters around an allergen', () => {
  const result = getRecipeResult([eggRolls, achiote], [italian, avoid('Egg')]);
  assert.equal(result?.recipe.id, 'achiote');
  assert.equal(result?.exactMatch, false);
});

test('Pregnancy stays required alongside avoided allergens', () => {
  assert.equal(
    getRecipeResult([eggRolls, achiote, bread], [pregnancy, avoid('Egg')])
      ?.recipe.id,
    'bread'
  );
  assert.equal(
    getRecipeResult([achiote, bread], [pregnancy, avoid('Gluten')]),
    null
  );
});

test('normalizeAvoidFilters converts old "may contain" picks', () => {
  assert.deepEqual(
    normalizeAvoidFilters([{ type: 'allergen_possible', name: 'Gluten' }]),
    [avoid('Gluten')]
  );
});

test('normalizeAvoidFilters dedupes and leaves other filters alone', () => {
  assert.deepEqual(
    normalizeAvoidFilters([
      { type: 'allergen_possible', name: 'Gluten' },
      avoid('Gluten'),
      italian,
    ]),
    [avoid('Gluten'), italian]
  );
  assert.deepEqual(normalizeAvoidFilters([]), []);
});

const rated = (
  name: string,
  averageRating?: number | null,
  reviewCount?: number
): RecipeSummary => ({ ...recipe(name, []), averageRating, reviewCount });

test('compareByRating sorts by rating, then review count, then name, with unrated last', () => {
  const sorted = [
    rated('Unrated', null, 0),
    rated('Missing rating'),
    rated('Zero stars', 0, 1),
    rated('Toast', 4.5, 2),
    rated('Bagel', 4.5, 10),
    rated('Apple pie', 4.5, 2),
    rated('Five', 5, 1),
  ].sort(compareByRating);
  assert.deepEqual(
    sorted.map((item) => item.name),
    [
      'Five',
      'Bagel', // same rating, more reviews
      'Apple pie', // same rating and reviews, alphabetical
      'Toast',
      'Zero stars', // a real 0 rating still beats no rating
      'Missing rating',
      'Unrated',
    ]
  );
});

test('compareByRating returns 0 only for identical ranking keys', () => {
  assert.equal(compareByRating(rated('Same', 3, 1), rated('Same', 3, 1)), 0);
  assert.ok(compareByRating(rated('A', 3), rated('A', 3, 1)) > 0);
});
