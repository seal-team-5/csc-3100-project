// Browser tests for account, history and login-guard screens.
import { expect, test } from '@playwright/test';
import { snapshotCoverage } from './coverage.js';

const cook = {
  id: 'cook',
  username: 'Fixture Cook',
  email: 'cook@example.test',
};
const image = '/design/recipe-placeholder.svg';
const button = (page, name) => page.getByRole('button', { name, exact: true });

test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await snapshotCoverage(page);
});

test('surface login and logout errors, then update the home and navigation session', async ({
  page,
}) => {
  let signedIn = false;
  await page.route('**/api/auth/me', (route) =>
    signedIn
      ? route.fulfill({ json: { user: cook } })
      : route.fulfill({ status: 401, json: {} })
  );
  await page.route('**/api/auth/login', (route) => {
    signedIn = true;
    return route.fulfill({ json: { user: cook } });
  });
  await page.route('**/api/auth/login', (route) => route.abort(), { times: 1 });
  await page.route(
    '**/api/auth/login',
    (route) =>
      route.fulfill({
        status: 401,
        json: { error: 'Invalid email or password.' },
      }),
    { times: 1 }
  );
  await page.route('**/api/auth/logout', (route) => {
    signedIn = false;
    return route.fulfill({ json: {} });
  });
  await page.route(
    '**/api/auth/logout',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );

  await page.goto('/login?error=google_cancelled');
  const navigation = page.getByRole('navigation', { name: '', exact: true });
  const loginLink = navigation.getByRole('link', {
    name: 'Login',
    exact: true,
  });
  const error = page.getByRole('alert');
  await expect(error).toHaveText('Google sign-in was cancelled.');
  await expect(loginLink).toHaveAttribute('aria-current', 'page');
  await button(page, 'Create an account').click();
  await expect(
    page.getByRole('heading', { name: 'Create an account' })
  ).toBeVisible();
  await button(page, 'Sign in').click();
  await expect(page.getByLabel('Username')).toHaveCount(0);

  await page.getByLabel('Email', { exact: true }).fill(cook.email);
  await page.getByLabel('Password', { exact: true }).fill('fixture-password');
  const signIn = button(page, 'Sign in');
  await signIn.click();
  await expect(error).toHaveText('Invalid email or password.');
  await signIn.click();
  await expect(error).toHaveText('Cannot reach the server. Please try again.');
  await signIn.click();
  await expect(
    page.getByRole('heading', { name: 'Hello, Fixture Cook!' })
  ).toBeVisible();
  await expect(loginLink).toHaveCount(0);
  // Signing out now happens from the Settings page.
  await page.route('**/api/settings', (route) =>
    route.fulfill({
      json: { ...cook, settings: { preferredFilters: [] } },
    })
  );
  await navigation.getByRole('link', { name: 'Settings', exact: true }).click();
  const signOut = button(page, 'Sign Out');
  await signOut.click();
  await expect(error).toHaveText('Unable to sign out. Please try again.');
  await expect(signOut).toBeVisible();
  await signOut.click();
  await expect(
    page.getByRole('heading', { name: 'Welcome to RecipeMe' })
  ).toBeVisible();
  await expect(loginLink).toHaveAttribute('aria-current', 'page');
});

test('retry settings, send typed preferences, and keep edits after a failed save', async ({
  page,
}) => {
  let submitted;
  let saves = 0;
  await page.route('**/api/recipes?view=summary', (route) =>
    route.fulfill({
      json: { recipes: [], filterGroups: { cuisine: ['Italian', 'Japanese'] } },
    })
  );
  await page.route('**/api/settings', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        json: {
          ...cook,
          settings: {
            servingSize: 2,
            unitSystem: 'us',
            location: '',
            preferredFilters: [{ type: 'cuisine', name: 'Italian' }],
          },
        },
      });
    }
    submitted = route.request().postDataJSON();
    saves += 1;
    if (saves === 2) return route.abort();
    return saves === 1
      ? route.fulfill({ status: 502, body: 'invalid JSON' })
      : route.fulfill({ json: {} });
  });
  await page.route(
    '**/api/settings',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );
  await page.route('**/api/auth/logout', (route) => route.abort());

  await page.goto('/settings');
  await expect(page.getByRole('alert')).toContainText(
    'Unable to load your settings'
  );
  await button(page, 'Try again').click();
  const italian = page.getByRole('checkbox', { name: 'Italian', exact: true });
  await expect(italian).toBeChecked();
  await italian.uncheck();
  await page.getByRole('checkbox', { name: 'Japanese', exact: true }).check();
  await page.getByLabel('Default Serving Size').fill('4');
  await page.getByLabel('Location').fill('Seattle');
  await page.getByLabel('Preferred Unit System').selectOption('metric');
  await page.getByLabel('Dislikes').fill(' Olives, , Celery ');
  await page
    .getByRole('checkbox', { name: /weekly meal planning summary/i })
    .check();
  const save = button(page, 'Save Changes');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('Unable to save settings.');
  await expect(page.getByLabel('Location')).toHaveValue('Seattle');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Cannot reach the server. Please try again.'
  );
  await save.click();
  await expect(
    page.getByText('Settings saved.', { exact: true })
  ).toBeVisible();
  expect(submitted).toMatchObject({
    username: cook.username,
    servingSize: 4,
    location: 'Seattle',
    unitSystem: 'metric',
    preferredFilters: [{ type: 'cuisine', name: 'Japanese' }],
    dislikes: ['Olives', 'Celery'],
    notifications: {
      dailySuggestions: true,
      groceryItems: true,
      weeklySummary: true,
      marketing: false,
    },
  });
  await button(page, 'Sign Out').click();
  await expect(page.getByRole('alert')).toHaveText(
    'Unable to sign out. Please try again.'
  );
});

test('retry groceries and update grouped and combined checklists independently', async ({
  page,
}) => {
  await page.route('**/api/recipe-progress', (route) =>
    route.fulfill({
      json: {
        recipeProgress: [
          { recipeName: 'Tomato Soup', status: 'in-progress' },
          { recipeName: 'Tomato Pasta', status: 'in-progress' },
          { recipeName: 'Omelette', status: 'completed' },
        ],
      },
    })
  );
  await page.route('**/api/recipes', (route) =>
    route.fulfill({
      json: [
        {
          name: 'Tomato Soup',
          ingredients: ['1 tomato', '   ', '1 tomato', 'salt'],
        },
        { name: 'Tomato Pasta', ingredients: ['2 tomatoes'] },
        { name: 'Omelette', ingredients: ['1 egg'] },
      ],
    })
  );
  await page.route(
    '**/api/recipes',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );

  await page.goto('/grocery-list');
  await expect(page.getByRole('alert')).toContainText(
    'Could not load your grocery list'
  );
  await button(page, 'Retry').click();
  const progress = page.getByRole('progressbar', {
    name: 'Grocery list completion',
  });
  await expect(progress).toHaveAttribute('aria-valuemax', '3');
  const grouped = page.getByRole('checkbox', { name: '1 tomato', exact: true });
  await grouped.check();
  await expect(progress).toHaveAttribute('aria-valuenow', '1');
  await grouped.uncheck();
  await grouped.check();
  await button(page, 'Combined').click();
  const combined = page.getByRole('checkbox', { name: /3 tomato.*2 recipes/i });
  await expect(combined).not.toBeChecked();
  await expect(
    page.getByRole('checkbox', { name: 'Salt', exact: true })
  ).toBeVisible();
  await combined.check();
  await combined.uncheck();
  await combined.check();
  await button(page, 'Uncheck all').click();
  await expect(combined).not.toBeChecked();
  await button(page, 'By recipe').click();
  await expect(grouped).not.toBeChecked();
  await expect(page.getByText('Omelette')).toHaveCount(0);
});

test('retry history and edit your own review after retrying a failed load and save', async ({
  page,
}) => {
  const recipe = { id: 'soup', name: 'Tomato Soup', image, filters: [] };
  const completedAt = '2020-01-01T12:00:00.000Z';
  const generatedRecipes = Array.from({ length: 10 }, (_, index) => ({
    recipeId: `previous-${index}`,
    recipeName: `Previous recipe ${index}`,
    image,
  }));
  let review = {
    username: cook.username,
    note: 'Initial review',
    rating: 5,
    isOwn: true,
    createdAt: completedAt,
  };
  let saves = 0;
  await page.route('**/api/recipes?view=summary', (route) =>
    route.fulfill({ json: { recipes: [recipe], filterGroups: {} } })
  );
  await page.route('**/api/recipe-progress', (route) =>
    route.fulfill({
      json: {
        recipeProgress: [
          {
            recipeId: recipe.id,
            recipeName: recipe.name,
            status: 'completed',
            completedAt,
          },
          { recipeName: 'Legacy dish', status: 'completed' },
        ],
      },
    })
  );
  await page.route(
    '**/api/recipe-progress',
    (route) =>
      route.fulfill({
        status: 503,
        json: { error: 'History service unavailable.' },
      }),
    { times: 1 }
  );
  await page.route('**/api/recipe-history', (route) =>
    route.fulfill({ json: { generatedRecipes } })
  );
  await page.route(
    '**/api/recipe-history',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );
  await page.route('**/api/recipes/soup/reviews', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({
        json: {
          reviews: [review],
          averageRating: review.rating,
          reviewCount: 1,
        },
      });
    }
    saves += 1;
    if (saves === 1) return route.fulfill({ status: 401, json: {} });
    review = { ...review, ...route.request().postDataJSON() };
    return route.fulfill({ json: {} });
  });
  await page.route(
    '**/api/recipes/soup/reviews',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );

  await page.goto('/history');
  await expect(page.getByText('History service unavailable.')).toBeVisible();
  await expect(
    page.getByText('Unable to load generated recipes.')
  ).toBeVisible();
  await button(page, 'Retry generated recipes').click();
  await expect(
    page.getByRole('heading', { name: 'Legacy dish' })
  ).toBeVisible();
  await expect(
    page.getByText(
      'This recipe is no longer available or cannot be identified uniquely.'
    )
  ).toBeVisible();
  const lastRecipe = page.getByRole('button', {
    name: /directions for Previous recipe 9$/,
  });
  const firstRecipe = page.getByRole('button', {
    name: /directions for Previous recipe 0$/,
  });
  // Ten suggestions split into two pages of six.
  const pages = page.getByRole('navigation', {
    name: 'Generated recipe pages',
  });
  await expect(firstRecipe).toBeVisible();
  await expect(lastRecipe).toHaveCount(0);
  await expect(button(pages, 'Previous')).toBeDisabled();
  await button(pages, 'Next').click();
  await expect(lastRecipe).toBeVisible();
  await expect(firstRecipe).toHaveCount(0);
  await expect(button(pages, 'Next')).toBeDisabled();
  await expect(pages.getByRole('button', { name: 'Page 2' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await button(pages, 'Page 1').click();
  await expect(firstRecipe).toBeVisible();
  await expect(lastRecipe).toHaveCount(0);

  await button(page, 'Review recipe').click();
  const panel = page.getByRole('region', { name: 'Review a past recipe' });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await button(panel, 'Retry loading reviews').click();
  await expect(
    panel.getByRole('listitem').getByText('Initial review', { exact: true })
  ).toBeVisible();

  await button(panel, 'Edit your review').click();
  const note = dialog.getByLabel('Review note (optional)');
  await expect(note).toHaveValue('Initial review');
  await note.fill('Updated review');
  const submit = button(dialog, 'Submit review');
  await submit.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Please log in to continue.'
  );
  await expect(note).toHaveValue('Updated review');
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(
    panel.getByRole('listitem').getByText('Updated review', { exact: true })
  ).toBeVisible();
  expect(review.note).toBe('Updated review');
  await button(panel, 'Close review').click();
  await expect(panel).toHaveCount(0);
});

test('guide guests from protected screens back to sign in', async ({
  page,
}) => {
  await page.goto('/settings');
  const main = page.getByRole('main');
  const navigation = page.getByRole('navigation');
  await expect(main.getByText(/log in to manage your settings/i)).toBeVisible();
  await navigation.getByRole('link', { name: 'History', exact: true }).click();
  await expect(
    main.getByText(
      'Log in to see the recipes you have completed and generated.'
    )
  ).toBeVisible();
  // Favorites moved to the profile page; guests see no Profile link, and the
  // old /favorites address asks them to log in.
  await expect(
    navigation.getByRole('link', { name: 'Profile', exact: true })
  ).toHaveCount(0);
  await page.goto('/favorites');
  await expect(
    main.getByText('Log in to see your profile and favorite recipes.')
  ).toBeVisible();
  await main.getByRole('link', { name: /log in/i }).click();
  await expect(
    main.getByRole('heading', { name: 'Welcome to RecipeMe' })
  ).toBeVisible();
});
