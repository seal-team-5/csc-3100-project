// Unit tests for merging ingredient lists into a grocery list.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { combineIngredients } from './groceryCombine.ts';

const find = (result: ReturnType<typeof combineIngredients>, name: string) =>
  result.find((item) => item.name === name);

describe('combineIngredients', () => {
  it('returns an empty list for no recipes', () => {
    assert.deepEqual(combineIngredients([]), []);
  });

  it('keeps different units side by side', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1 cup Sugar'] },
      { name: 'B', ingredients: ['1 tablespoon Sugar'] },
    ]);
    assert.equal(result.length, 1);
    assert.equal(find(result, 'Sugar')?.amount, '1 cup + 1 tbsp');
  });

  it('adds up matching units and normalizes spelling variants', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1 tablespoon Olive Oil'] },
      { name: 'B', ingredients: ['3 tablespoons Olive Oil'] },
      { name: 'C', ingredients: ['1 tbs Olive Oil'] },
    ]);
    assert.equal(find(result, 'Olive oil')?.amount, '5 tbsp');
  });

  it('ignores letter case when matching names', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['100g FLOUR'] },
      { name: 'B', ingredients: ['50g flour'] },
    ]);
    assert.equal(result.length, 1);
    assert.equal(result[0].amount, '150 g');
  });

  it('handles fractions and pluralizes the unit', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1/2 cup Flour'] },
      { name: 'B', ingredients: ['1 1/2 cups Flour'] },
    ]);
    assert.equal(result[0].amount, '2 cups');
  });

  it('handles unicode fractions', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['½ cup Milk'] },
      { name: 'B', ingredients: ['½ cup Milk'] },
    ]);
    assert.equal(result[0].amount, '1 cup');
  });

  it('merges singular and plural names and drops prep words', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1 chopped Onion'] },
      { name: 'B', ingredients: ['2 onions'] },
    ]);
    assert.equal(result.length, 1);
    assert.equal(result[0].amount, '3');
  });

  it('merges "to serve" lines into the same ingredient', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1 tablespoon Soy Sauce'] },
      { name: 'B', ingredients: ['To serve Soy Sauce'] },
    ]);
    assert.equal(result.length, 1);
    assert.equal(result[0].amount, '1 tbsp');
    assert.deepEqual(result[0].sources, ['A', 'B']);
  });

  it('lists items with no quantity without an amount', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['To serve Basil Leaves'] },
    ]);
    assert.equal(result[0].name, 'Basil leaves');
    assert.equal(result[0].amount, '');
  });

  it('parses units with no space after the number', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['900g Potatoes'] },
    ]);
    assert.equal(result[0].amount, '900 g');
  });

  it('sorts results alphabetically', () => {
    const result = combineIngredients([
      { name: 'A', ingredients: ['1 Zucchini', '1 Apple', '1 Mango'] },
    ]);
    assert.deepEqual(
      result.map((item) => item.name),
      ['Apple', 'Mango', 'Zucchini']
    );
  });
});
