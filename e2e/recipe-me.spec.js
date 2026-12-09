// Browser tests for the main recipe flows, with accessibility scans.
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { recipeName } from '../packages/server/tests/helpers/database.js';
import { snapshotCoverage } from './coverage.js';
import { waitForEmailLink } from './emails.js';

const groceryPrompt =
  'Log in to see the grocery list for your in-progress recipes.';

test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await snapshotCoverage(page);
});

test('register, cook a recipe, leave a review, and manage settings', async ({
  page,
}) => {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const heading = (name) => page.getByRole('heading', { name, exact: true });
  const nav = (name) =>
    page
      .getByRole('navigation')
      .getByRole('link', { name, exact: true })
      .click();
  const recipeButton = (name) =>
    button('View ingredients and directions for ' + name);
  const email = `cook-${randomUUID()}@example.test`;
  const password = 'Test-account-password!24';
  const newRecipe = `Fixture Citrus Salad ${randomUUID()}`;
  const dialog = page.getByRole('dialog');

  await page.goto('/grocery-list');
  await expect(page.getByText(groceryPrompt)).toBeVisible();
  await nav('Login');
  await button('Create an account').click();
  await page.getByLabel('Username').fill('Fixture Cook');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await button('Create account').click();
  await expect(page.getByRole('status')).toHaveText(/Check your email/);
  // Open the confirmation link the server "emailed", then choose a password.
  await page.goto(await waitForEmailLink(email));
  await expect(heading('Confirm your email')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await button('Confirm and sign in').click();
  await expect(heading('Hello, Fixture Cook!')).toBeVisible();

  await button('Add Filter…').click();
  await page.getByRole('searchbox', { name: 'Search filters' }).fill('Italian');
  const italian = page.getByRole('checkbox', { name: 'Italian', exact: true });
  await italian.check();
  await expect(italian).toBeChecked();
  await button('Show me a recipe!').click();
  await expect(dialog.getByRole('heading', { name: recipeName })).toBeVisible();
  await expect(dialog.getByText('1 tomato', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await recipeButton(recipeName).click();
  await button('Favorite').click();
  await expect(button('Unfavorite')).toBeVisible();
  const status = dialog.getByRole('combobox', { name: /Status/ });
  await status.selectOption('in-progress');
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('in-progress');
  await button('Close recipe').click();
  // Favorites now live on the profile page.
  await nav('Profile');
  await expect(heading('Fixture Cook')).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: /Your favorite recipes/ })
      .getByRole('button', {
        name: 'View ingredients and directions for ' + recipeName,
      })
  ).toBeVisible();

  await nav('Grocery List');
  await expect(heading(recipeName)).toBeVisible();
  await button('Combined').click();
  const tomato = page.getByRole('checkbox', { name: /tomato/i });
  await tomato.check();
  await expect(tomato).toBeChecked();

  await nav('Home');
  await page
    .getByRole('region', { name: 'Active Recipes' })
    .getByRole('button', {
      name: 'View ingredients and directions for ' + recipeName,
    })
    .click();
  await status.selectOption('completed');
  await expect(status).toBeEnabled();
  await expect(status).toHaveValue('completed');
  await button('Close recipe').click();

  await nav('History');
  await expect(heading('Completed recipes')).toBeVisible();
  await button('Review recipe').click();
  await expect(button('Submit review')).toBeEnabled();
  const rating = page.getByRole('radio', { name: '4 stars' });
  await page.locator('label').filter({ has: rating }).click();
  await expect(rating).toBeChecked();
  const review = `Smoke test review ${randomUUID()}.`;
  await page.getByLabel('Review note (optional)').fill(review);
  await button('Submit review').click();
  await expect(
    page.getByRole('listitem').getByText(review, { exact: true })
  ).toBeVisible();

  await nav('Home');
  await button('Add a recipe').click();
  await page.getByLabel('Recipe name').fill(newRecipe);
  await page.getByLabel('Ingredients', { exact: true }).fill('2 oranges');
  await page.getByLabel('Directions', { exact: true }).fill('Slice and serve.');
  // At least one preference filter is required.
  await button('Save recipe').click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Choose at least one preference filter.'
  );
  await dialog.getByText('Preference filters (required)').click();
  // Japanese, so parallel runs never add another Italian suggestion.
  await dialog.getByRole('checkbox', { name: 'Japanese', exact: true }).check();
  await button('Save recipe').click();
  await expect(dialog.getByRole('heading', { name: newRecipe })).toBeVisible();
  await button('Close recipe').click();
  await expect(recipeButton(newRecipe)).toBeVisible();

  await nav('Settings');
  const username = page.getByLabel('Username');
  await username.fill('Updated Fixture Cook');
  await button('Save Changes').click();
  await expect(
    page.getByText('Settings saved.', { exact: true })
  ).toBeVisible();
  await snapshotCoverage(page);
  await page.reload();
  await expect(username).toHaveValue('Updated Fixture Cook');
  await button('Sign Out').click();
  await nav('Grocery List');
  await expect(page.getByText(groceryPrompt)).toBeVisible();
});

test('recover from a failed recipe request', async ({ page }) => {
  // Fail the recipe summaries request once and let the retry reach Express.
  await page.route('**/api/recipes?view=summary', (route) => route.abort(), {
    times: 1,
  });
  await page.goto('/');
  const error = page.getByRole('alert');
  await expect(error).toBeVisible();
  await error.getByRole('button').click();
  await expect(
    page.getByRole('button', {
      name: 'View ingredients and directions for ' + recipeName,
    })
  ).toBeVisible();
  await expect(error).toHaveCount(0);
});

test('check mobile navigation and record home and login accessibility findings', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Show me a recipe!' })
  ).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true);
  for (const name of ['Home', 'Login']) {
    if (name === 'Login') {
      await page.getByRole('navigation').getByRole('link', { name }).click();
      await expect(
        page.getByRole('heading', { name: 'Welcome to RecipeMe' })
      ).toBeVisible();
    }
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    await test.info().attach(`axe-${name.toLowerCase()}`, {
      body: JSON.stringify(violations, null, 2),
      contentType: 'application/json',
    });
    expect(violations, `Accessibility violations on ${name}`).toEqual([]);
  }
  await page.evaluate(() => {
    history.pushState({}, '', '/smoke-missing');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(
    page.getByRole('heading', { name: 'Page not found' })
  ).toBeVisible();
  expect(errors).toEqual([]);
});
