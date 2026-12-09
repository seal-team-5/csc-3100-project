// Browser tests for recipe dialog states and actions.
import { expect, test } from '@playwright/test';
import { snapshotCoverage } from './coverage.js';

const pasta = {
  id: 'pasta',
  name: 'Tomato Pasta',
  image: '/design/recipe-placeholder.svg',
  filters: [{ type: 'cuisine', name: 'Italian' }],
};
const soup = { ...pasta, id: 'soup', name: 'Tomato Soup' };
const filterGroups = { cuisine: ['Italian', 'Japanese'] };
const detail = (recipe) => ({
  ...recipe,
  ingredients: ['1 tomato'],
  instructions: ['Cook and serve.'],
});
const button = (page, name) => page.getByRole('button', { name, exact: true });
const card = (page, recipe) =>
  button(page, `View ingredients and directions for ${recipe.name}`);

const summaries = (page, recipes, groups = filterGroups) =>
  page.route('**/api/recipes?view=summary', (route) =>
    route.fulfill({ json: { recipes, filterGroups: groups } })
  );

test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await snapshotCoverage(page);
});

test('paginate ranked recipes and reset to page one when filtering', async ({
  page,
}) => {
  const recipes = Array.from({ length: 49 }, (_, index) => ({
    ...pasta,
    id: `recipe-${index}`,
    name: `Ranked recipe ${index + 1}`,
    averageRating: 5 - index / 100,
    reviewCount: 1,
    image: index === 0 ? '/missing-recipe-image.png' : pasta.image,
    filters: index === 48 ? pasta.filters : [],
  }));
  await summaries(page, recipes);
  await page.goto('/');

  const navigation = page.getByRole('navigation', { name: 'Recipe pages' });
  await expect(button(navigation, 'Previous')).toBeDisabled();
  await expect(navigation.getByText('…')).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'No image available for Ranked recipe 1' })
  ).toBeVisible();
  await expect(card(page, recipes[0])).toContainText('5.0 (1)');
  await expect(card(page, recipes[12])).toHaveCount(0);

  await button(navigation, 'Next').click();
  await expect(button(navigation, 'Page 2')).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(card(page, recipes[12])).toBeVisible();
  await button(navigation, 'Page 5').click();
  await expect(button(navigation, 'Next')).toBeDisabled();
  await expect(card(page, recipes[48])).toBeVisible();
  await button(navigation, 'Previous').click();
  await expect(button(navigation, 'Page 4')).toHaveAttribute(
    'aria-current',
    'page'
  );

  await button(page, 'Add Filter…').click();
  await page
    .getByRole('searchbox', { name: 'Search filters' })
    .fill('unknown cuisine');
  await expect(page.getByText('No filters match your search.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search filters' }).fill('Italian');
  await page.getByRole('checkbox', { name: 'Italian', exact: true }).check();
  await expect(navigation).toHaveCount(0);
  await expect(card(page, recipes[48])).toBeVisible();
  await page.getByRole('button', { name: /remove.*Italian/i }).click();
  await expect(button(navigation, 'Page 1')).toHaveAttribute(
    'aria-current',
    'page'
  );
});

test('explain closest matches, retry details and reroll after a history failure', async ({
  page,
}) => {
  await summaries(page, [pasta, soup]);
  await page.route('**/api/recipe-history', (route) =>
    route.fulfill({ status: 503, json: {} })
  );
  await page.route('**/api/recipes/*', (route) => {
    const recipe = new URL(route.request().url()).pathname.endsWith('/pasta')
      ? pasta
      : soup;
    return route.fulfill({ json: { recipe: detail(recipe) } });
  });
  await page.route(
    '**/api/recipes/*',
    (route) => route.fulfill({ status: 404, json: {} }),
    { times: 1 }
  );
  await page.route('**/api/recipes/*/reviews', (route) =>
    route.fulfill({
      json: { reviews: [], averageRating: null, reviewCount: 0 },
    })
  );
  await page.goto('/');
  await button(page, 'Add Filter…').click();
  await page.getByRole('checkbox', { name: 'Japanese', exact: true }).check();
  await expect(
    page.getByText('No matching recipes', { exact: true })
  ).toBeVisible();
  const suggest = button(page, 'Show me a recipe!');
  await suggest.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByText('Closest match', { exact: true })
  ).toBeVisible();
  await expect(dialog.getByText(/does not match:.*Japanese/)).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText(
    'This recipe is no longer available'
  );
  await button(dialog, 'Retry').click();
  await expect(dialog.getByText('Cook and serve.')).toBeVisible();

  const firstRecipe = await dialog
    .getByRole('heading', { level: 2 })
    .textContent();
  await button(dialog, 'Show me another recipe').click();
  await expect(dialog.getByRole('heading', { level: 2 })).not.toHaveText(
    firstRecipe
  );
  await expect(dialog.getByText('Cook and serve.')).toBeVisible();

  const close = button(dialog, 'Close recipe');
  // Guests get a log-in link instead of the Favorite and Status controls, so
  // it is the last stop in the dialog's focus loop.
  await expect(button(dialog, 'Favorite')).toHaveCount(0);
  await expect(
    dialog.getByText(/to favorite recipes, track your/)
  ).toBeVisible();
  const logIn = dialog.getByRole('link', { name: 'Log in', exact: true });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(logIn).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(suggest).toBeFocused();
  await expect(
    page.getByText('This recipe could not be saved to History.')
  ).toBeVisible();
  await button(page, 'Clear filters').click();
  await expect(
    page.getByRole('heading', { name: 'Discover Recipes' })
  ).toBeVisible();
});

test('validate recipe drafts, preserve edits after rejection, and cancel', async ({
  page,
}) => {
  await summaries(page, [pasta]);
  let submitted;
  await page.route('**/api/recipes', async (route) => {
    expect(route.request().method()).toBe('POST');
    submitted = route.request().postDataJSON();
    await route.fulfill({
      status: 422,
      json: { error: 'Recipe draft rejected.' },
    });
  });
  await page.goto('/');
  const add = button(page, 'Add a recipe');
  await add.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Recipe name').fill('   ');
  await dialog
    .getByLabel('Ingredients', { exact: true })
    .fill('  1 tomato\n\n 2 carrots ');
  await dialog
    .getByLabel('Directions', { exact: true })
    .fill(' Slice.\n\n Serve. ');
  await button(dialog, 'Save recipe').click();
  await expect(dialog.getByRole('alert')).toContainText('Enter a recipe name');
  expect(submitted).toBeUndefined();

  await dialog.getByLabel('Recipe name').fill('Tomato Salad');

  // Photos are checked in the browser before anything is uploaded.
  const photo = dialog.getByLabel('Photo (optional)');
  const alert = dialog.getByRole('alert');
  await photo.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not an image'),
  });
  await expect(alert).toHaveText('Choose a JPEG, PNG, WebP or GIF image.');
  await photo.setInputFiles({
    name: 'huge.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
  });
  await expect(alert).toHaveText(
    'That image is larger than 5 MB. Choose a smaller one.'
  );
  await photo.setInputFiles({
    name: 'salad.png',
    mimeType: 'image/png',
    buffer: Buffer.from('small fake png'),
  });
  await expect(alert).toHaveCount(0);
  const preview = dialog.getByRole('img', {
    name: 'Preview of the selected recipe photo',
  });
  await expect(preview).toBeVisible();
  await button(dialog, 'Remove photo').click();
  await expect(preview).toHaveCount(0);

  // At least one preference filter is required.
  await button(dialog, 'Save recipe').click();
  await expect(alert).toHaveText('Choose at least one preference filter.');
  expect(submitted).toBeUndefined();
  await dialog.getByText('Preference filters (required)').click();
  const italian = dialog.getByRole('checkbox', {
    name: 'Italian',
    exact: true,
  });
  await italian.check();
  await italian.uncheck();
  await dialog.getByRole('checkbox', { name: 'Japanese', exact: true }).check();
  await button(dialog, 'Save recipe').click();
  await expect(dialog.getByRole('alert')).toHaveText('Recipe draft rejected.');
  expect(submitted).toEqual({
    name: 'Tomato Salad',
    image: '',
    ingredients: ['1 tomato', '2 carrots'],
    instructions: ['Slice.', 'Serve.'],
    filters: [{ type: 'cuisine', name: 'Japanese' }],
  });
  await expect(dialog.getByLabel('Recipe name')).toHaveValue('Tomato Salad');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
});

test('recover favorites, remove a favorite and handle failed progress updates', async ({
  page,
}) => {
  await summaries(page, [pasta]);
  // Favorites now live on the signed-in user's profile page.
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      json: { user: { id: 'cook', username: 'Fixture Cook' } },
    })
  );
  await page.route('**/api/profiles/cook', (route) =>
    route.fulfill({
      json: {
        profile: {
          id: 'cook',
          username: 'Fixture Cook',
          bio: '',
          memberSince: '2026-01-15T12:00:00.000Z',
          isOwn: true,
          favorites: [pasta],
          myRecipes: [],
        },
      },
    })
  );
  await page.route(
    '**/api/profiles/cook',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );
  await page.route('**/api/profiles/cook/reviews*', (route) =>
    route.fulfill({ json: { reviews: [], total: 0, page: 1, pageCount: 1 } })
  );
  await page.route('**/api/user', (route) =>
    route.fulfill({ json: { user: { favorites: [pasta.id] } } })
  );
  await page.route('**/api/recipes/pasta', (route) =>
    route.fulfill({ json: { recipe: detail(pasta) } })
  );
  await page.route('**/api/recipe-progress', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            recipeProgress: [
              {
                recipeId: pasta.id,
                recipeName: pasta.name,
                status: 'in-progress',
              },
            ],
          },
        })
      : route.fulfill({ status: 503, json: {} })
  );
  await page.route('**/api/recipe-progress/pasta', (route) => {
    expect(route.request().method()).toBe('DELETE');
    return route.fulfill({ json: { recipeProgress: [] } });
  });
  await page.route('**/api/favorites', (route) =>
    route.fulfill({ json: { favorites: [] } })
  );
  await page.route(
    '**/api/favorites',
    (route) => route.fulfill({ status: 401, json: {} }),
    { times: 1 }
  );
  // The old /favorites address redirects to your own profile.
  await page.goto('/favorites');
  await expect(page).toHaveURL(/\/profile\/cook$/);
  await expect(page.getByRole('alert')).toContainText(
    'Could not load this profile.'
  );
  await button(page, 'Try again').click();
  await card(
    page.getByRole('region', { name: /Your favorite recipes/ }),
    pasta
  ).click();

  const dialog = page.getByRole('dialog');
  const progress = dialog.getByRole('combobox', { name: /Status/ });
  await expect(progress).toHaveValue('in-progress');
  await progress.selectOption('completed');
  await expect(
    dialog.getByText('Could not update recipe progress. Please try again.')
  ).toBeVisible();
  await expect(progress).toHaveValue('in-progress');
  await progress.selectOption('none');
  await expect(
    dialog.getByText('Recipe removed from your progress.')
  ).toBeVisible();
  await button(dialog, 'Unfavorite').click();
  await expect(dialog.getByText('Please log in to continue.')).toBeVisible();
  await expect(button(dialog, 'Unfavorite')).toBeVisible();
  await button(dialog, 'Unfavorite').click();
  await expect(
    dialog.getByText('Recipe removed from favorites.')
  ).toBeVisible();
  await button(dialog, 'Close recipe').click();
  await expect(
    page.getByText('No favorites yet', { exact: true })
  ).toBeVisible();
});

test('keep excluded allergens and pregnancy requirements when no suggestion is safe', async ({
  page,
}) => {
  await summaries(
    page,
    [
      {
        ...pasta,
        filters: [...pasta.filters, { type: 'allergen', name: 'Peanut' }],
      },
    ],
    { ...filterGroups, life_stage: ['Pregnancy'] }
  );
  await page.goto('/');
  await button(page, 'Add Filter…').click();
  await page.getByRole('checkbox', { name: 'Peanut', exact: true }).check();
  await expect(page.getByRole('note')).toContainText('Allergen info');
  const suggest = button(page, 'Show me a recipe!');
  await suggest.click();
  await expect(
    page.getByText('No recipes are free of the allergens you chose.')
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Clear all').click();
  await page.getByRole('checkbox', { name: 'Pregnancy', exact: true }).check();
  await suggest.click();
  await expect(
    page.getByText('No recipes are currently tagged for Pregnancy.')
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('show an empty recipe collection and open its add-recipe form', async ({
  page,
}) => {
  await summaries(page, [], {});
  await page.goto('/');
  await expect(button(page, 'Show me a recipe!')).toBeDisabled();
  const collection = page.getByRole('region', { name: 'Discover Recipes' });
  await expect(
    collection.getByText('No recipes yet', { exact: true })
  ).toBeVisible();
  await button(collection, 'Add a recipe').click();
  const dialog = page.getByRole('dialog', { name: 'Add a recipe' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Preference filters (optional)')).toHaveCount(
    0
  );
  await button(dialog, 'Cancel').click();
  await expect(dialog).toHaveCount(0);
});
