// Tests for the shared recipe filter categories and normalization.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesAllergies,
  matchesPregnancy,
  normalizeRecipeFilters,
  visibleRecipeFilters,
} from './recipeFilters.ts';

const reviewed = { version: 'test', method: 'test', reviewed: true };
const unreviewed = { ...reviewed, reviewed: false };

test('Pregnancy survives legacy tag cleanup and saved preference normalization', () => {
  const expected = [{ type: 'life_stage', name: 'Pregnancy' }];
  assert.deepEqual(
    normalizeRecipeFilters([
      { type: 'tag', name: 'Pregnancy' },
      { type: 'category', name: ' pregnant ' },
      { type: 'tag', name: 'Pregnancy-friendly' },
    ]),
    expected
  );
  assert.deepEqual(normalizeRecipeFilters(expected), expected);
});

test('legacy API labels are categorized, normalized and deduplicated', () => {
  const filters = normalizeRecipeFilters([
    { type: 'cuisine', name: ' italian ' },
    { type: 'category', name: 'Chicken' },
    { type: 'tag', name: 'chicken, BBQ, Barbecue, Side, Soup' },
    { type: 'category', name: 'Vegetarian' },
    { type: 'tag', name: 'vegetarian' },
  ]);
  assert.deepEqual(filters, [
    { type: 'cuisine', name: 'Italian' },
    { type: 'protein', name: 'Chicken' },
    { type: 'course', name: 'Side' },
    { type: 'dish_type', name: 'Soup' },
    { type: 'diet', name: 'Vegetarian' },
    { type: 'technique', name: 'Grilling' },
  ]);
  assert.deepEqual(normalizeRecipeFilters(filters), filters);
});

test('old type names and country names map to the new labels', () => {
  assert.deepEqual(
    normalizeRecipeFilters([
      { type: 'meal', name: 'Side dish' },
      { type: 'dish', name: 'Pie' },
      { type: 'method', name: 'DeepFry' },
      { type: 'cuisine', name: 'France' },
      { type: 'cuisine', name: 'United States' },
    ]),
    [
      { type: 'cuisine', name: 'American' },
      { type: 'cuisine', name: 'French' },
      { type: 'course', name: 'Side' },
      { type: 'dish_type', name: 'Pie/tart' },
      { type: 'technique', name: 'Deep-frying' },
    ]
  );
});

test('typed labels stay within their own type', () => {
  const filters = [
    { type: 'protein', name: 'Fish' },
    { type: 'course', name: 'Dinner main' },
    { type: 'dish_type', name: 'Pudding' },
    { type: 'allergen', name: 'Fish' },
    { type: 'allergen_possible', name: 'Crustacean shellfish' },
    { type: 'appliance', name: 'Slow cooker' },
  ];
  assert.deepEqual(normalizeRecipeFilters(filters), filters);
});

test('irrelevant tags and malformed labels are excluded without inventing dietary claims', () => {
  assert.deepEqual(
    normalizeRecipeFilters([
      null,
      {},
      { type: 'tag', name: null },
      { type: 'tag', name: ' , , ' },
      {
        type: 'tag',
        name: 'Delicious, Favourite, DateNight, LowCalorie, GlutenFree',
      },
      { type: 'category', name: 'Miscellaneous' },
      { type: 'cuisine', name: 'Unknown' },
      { type: 'unexpected', name: 'Chicken' },
      { type: 'course', name: 'Chicken' },
      { type: 'allergen', name: 'Chocolate' },
    ]),
    []
  );
  assert.deepEqual(normalizeRecipeFilters(null), []);
});

test('typed diet labels are hidden until the recipe is reviewed', () => {
  const Filters = [
    { type: 'diet', name: 'Gluten-free' },
    { type: 'allergen', name: 'Milk' },
  ];
  const warning = [{ type: 'allergen', name: 'Milk' }];
  assert.deepEqual(visibleRecipeFilters({ Filters }), warning);
  assert.deepEqual(
    visibleRecipeFilters({ Filters, enrichment: unreviewed }),
    warning
  );
  assert.deepEqual(visibleRecipeFilters({ Filters, enrichment: reviewed }), [
    { type: 'diet', name: 'Gluten-free' },
    ...warning,
  ]);
});

test('allergy matching excludes listed, possible and unreviewed recipes', () => {
  const Filters = [
    { type: 'allergen', name: 'Milk' },
    { type: 'allergen_possible', name: 'Gluten' },
  ];
  const recipe = { Filters, enrichment: reviewed };
  assert.equal(matchesAllergies(recipe, ['Milk']), false);
  assert.equal(matchesAllergies(recipe, ['Gluten']), false);
  assert.equal(matchesAllergies(recipe, ['Peanut']), true);
  assert.equal(
    matchesAllergies({ Filters, enrichment: unreviewed }, ['Peanut']),
    false
  );
  assert.equal(matchesAllergies({ Filters }, []), true);
});

test('pregnancy matching requires a review and no risk ingredients', () => {
  const pregnancy = { status: 'No risk ingredients found', reasons: [] };
  assert.equal(matchesPregnancy({ pregnancy, enrichment: reviewed }), true);
  assert.equal(matchesPregnancy({ pregnancy, enrichment: unreviewed }), false);
  assert.equal(
    matchesPregnancy({
      pregnancy: { status: 'OK with changes', reasons: [] },
      enrichment: reviewed,
    }),
    false
  );
});
