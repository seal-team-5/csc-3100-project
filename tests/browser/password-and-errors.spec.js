import { expect, test } from '@playwright/test';
import { snapshotCoverage } from './coverage.js';

const cook = {
  id: 'cook',
  username: 'Fixture Cook',
  email: 'cook@example.test',
};
const settings = {
  servingSize: 2,
  unitSystem: 'us',
  location: '',
  preferredFilters: [],
};
const button = (page, name) => page.getByRole('button', { name, exact: true });

test.afterEach(async ({ page }) => {
  if (!page.isClosed()) await snapshotCoverage(page);
});

async function openSettings(page, filterGroups = { cuisine: ['Italian'] }) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: cook } })
  );
  await page.route('**/api/settings', (route) =>
    route.fulfill({ json: { ...cook, settings } })
  );
  await page.route('**/api/recipes?view=summary', (route) =>
    route.fulfill({ json: { recipes: [], filterGroups } })
  );
  await page.goto('/settings');
}

test('change password: validate, show server errors, cancel, and succeed', async ({
  page,
}) => {
  const requests = [];
  const responses = [
    { status: 400, json: { error: 'Current password is incorrect.' } },
    {
      status: 409,
      json: { error: 'Your password changed. Please try again.' },
    },
    { status: 500, json: {} },
    { json: { message: 'Password changed.' } },
  ];
  await page.route('**/api/auth/change-password', (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill(responses.shift());
  });
  await openSettings(page);

  const dialog = page.getByRole('dialog', { name: 'Change password' });
  const current = page.getByLabel('Current password', { exact: true });
  const next = page.getByLabel('New password', { exact: true });
  const confirm = page.getByLabel('Confirm new password', { exact: true });
  const save = button(page, 'Save password');
  const alert = dialog.getByRole('alert');

  await button(page, 'Change password').click();
  await expect(dialog).toBeVisible();

  // Mismatched passwords are caught before anything is sent.
  await current.fill('old password 123');
  await next.fill('new password 123');
  await confirm.fill('new password 456');
  await save.click();
  await expect(alert).toHaveText('New passwords do not match.');
  expect(requests).toHaveLength(0);

  // Server errors keep the dialog open with the typed values.
  await confirm.fill('new password 123');
  await save.click();
  await expect(alert).toHaveText('Current password is incorrect.');
  await expect(current).toHaveValue('old password 123');
  await save.click();
  await expect(alert).toHaveText('Your password changed. Please try again.');
  await save.click();
  await expect(alert).toHaveText('Unable to change password.');
  expect(requests).toHaveLength(3);
  expect(requests[0]).toEqual({
    currentPassword: 'old password 123',
    newPassword: 'new password 123',
  });

  // Cancel closes the dialog and clears every field and the error.
  await button(page, 'Cancel').click();
  await expect(dialog).toBeHidden();
  await button(page, 'Change password').click();
  await expect(current).toHaveValue('');
  await expect(next).toHaveValue('');
  await expect(confirm).toHaveValue('');
  await expect(alert).toHaveCount(0);

  // Escape also closes it.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await button(page, 'Change password').click();
  await current.fill('old password 123');
  await next.fill('brand new password');
  await confirm.fill('brand new password');
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('status').filter({ hasText: 'Password changed.' })
  ).toBeVisible();
  expect(requests.at(-1)).toEqual({
    currentPassword: 'old password 123',
    newPassword: 'brand new password',
  });
});

test('change password: the browser blocks a new password under 8 characters', async ({
  page,
}) => {
  let sent = 0;
  await page.route('**/api/auth/change-password', (route) => {
    sent += 1;
    return route.fulfill({ json: {} });
  });
  await openSettings(page);
  await button(page, 'Change password').click();
  await page
    .getByLabel('Current password', { exact: true })
    .fill('old password 123');
  await page.getByLabel('New password', { exact: true }).fill('short');
  await page.getByLabel('Confirm new password', { exact: true }).fill('short');
  await button(page, 'Save password').click();
  await expect(
    page.getByRole('dialog', { name: 'Change password' })
  ).toBeVisible();
  expect(sent).toBe(0);
});

test('a crashing page shows the error screen, keeps navigation, and recovers', async ({
  page,
}) => {
  page.on('pageerror', () => {});
  // A filter group that is a string instead of a list makes Settings throw
  // while rendering.
  await openSettings(page, { cuisine: 'Italian' });

  await expect(
    page.getByRole('heading', { name: 'Something went wrong' })
  ).toBeVisible();
  await expect(
    page.getByText('This page ran into an unexpected problem.')
  ).toBeVisible();

  // Home reads the same filter groups, so serve valid data before leaving.
  const serveFilterGroups = async (filterGroups) => {
    await page.unroute('**/api/recipes?view=summary');
    await page.route('**/api/recipes?view=summary', (route) =>
      route.fulfill({ json: { recipes: [], filterGroups } })
    );
  };
  const crashed = page.getByRole('heading', { name: 'Something went wrong' });

  // The navbar still works and the boundary resets on a new route.
  await serveFilterGroups({ cuisine: ['Italian'] });
  await page
    .getByRole('navigation')
    .getByRole('link', { name: 'Home', exact: true })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(crashed).toHaveCount(0);

  // Break the data again: going back to Settings crashes it a second time.
  await serveFilterGroups({ cuisine: 'Italian' });
  await page.goBack();
  await expect(crashed).toBeVisible();

  // Once the data is fixed, "Reload page" brings the page back.
  await serveFilterGroups({ cuisine: ['Italian'] });
  await button(page, 'Reload page').click();
  await expect(
    page.getByRole('heading', { name: 'Settings', level: 1 })
  ).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: 'Italian', exact: true })
  ).toBeVisible();
});
