// Browser tests for password flows and error handling.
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

test('change password: request an email link, showing errors and the sending state', async ({
  page,
}) => {
  let release;
  const held = new Promise((resolve) => (release = resolve));
  const responses = [
    {
      status: 503,
      json: { error: 'Unable to send the email. Please try again.' },
    },
    {
      status: 400,
      json: {
        error:
          'This account uses Google sign-in and does not have a password to change.',
      },
    },
    { status: 500, json: {} },
    { json: { message: 'Check your email for a password change link.' } },
  ];
  let sent = 0;
  await page.route('**/api/auth/request-password-change', async (route) => {
    sent += 1;
    expect(route.request().method()).toBe('POST');
    // Hold the last request so the sending state can be checked.
    if (responses.length === 1) await held;
    return route.fulfill(responses.shift());
  });
  await openSettings(page);

  const alert = page.locator('.change-password').getByRole('alert');
  const status = page.locator('.change-password').getByRole('status');

  await button(page, 'Change password').click();
  await expect(alert).toHaveText('Unable to send the email. Please try again.');
  await button(page, 'Change password').click();
  await expect(alert).toHaveText(
    'This account uses Google sign-in and does not have a password to change.'
  );
  await button(page, 'Change password').click();
  await expect(alert).toHaveText('Unable to send the email.');

  // While sending, the button is disabled and the old error is cleared.
  await button(page, 'Change password').click();
  await expect(button(page, 'Sending…')).toBeDisabled();
  await expect(alert).toHaveCount(0);
  release();
  await expect(status).toHaveText(
    'Check your email for a password change link.'
  );
  await expect(button(page, 'Change password')).toBeEnabled();
  expect(sent).toBe(4);
});

test('reset password page: validate, show server errors, and succeed', async ({
  page,
}) => {
  const token = 'a'.repeat(64);
  const requests = [];
  const responses = [
    { status: 400, json: { error: 'This link is invalid or expired.' } },
    { json: { message: 'Password changed. You can now sign in.' } },
  ];
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, json: {} })
  );
  await page.route('**/api/auth/reset-password', (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill(responses.shift());
  });
  await page.goto(`/reset-password#token=${token}`);

  await expect(
    page.getByRole('heading', { name: 'Change password', level: 1 })
  ).toBeVisible();
  // The token is removed from the address bar once it has been read.
  await expect(page).toHaveURL(/\/reset-password$/);

  const password = page.getByLabel('New password', { exact: true });
  const confirm = page.getByLabel('Confirm password', { exact: true });
  const save = button(page, 'Save password');
  const alert = page.getByRole('alert');

  // The browser blocks a password under 8 characters.
  await password.fill('short');
  await confirm.fill('short');
  await save.click();
  expect(requests).toHaveLength(0);

  // Mismatched passwords are caught before anything is sent.
  await password.fill('brand new password');
  await confirm.fill('different password');
  await save.click();
  await expect(alert).toHaveText('Passwords do not match.');
  expect(requests).toHaveLength(0);

  await confirm.fill('brand new password');
  await save.click();
  await expect(alert).toHaveText('This link is invalid or expired.');
  await expect(password).toHaveValue('brand new password');

  await save.click();
  await expect(page.getByRole('status')).toHaveText(
    'Password changed. You can now sign in.'
  );
  await expect(password).toHaveCount(0);
  expect(requests).toEqual([
    { token, newPassword: 'brand new password' },
    { token, newPassword: 'brand new password' },
  ]);
  await page.getByRole('link', { name: 'Go to login' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('reset password page without a token explains the link is invalid', async ({
  page,
}) => {
  let sent = 0;
  await page.route('**/api/auth/reset-password', (route) => {
    sent += 1;
    return route.fulfill({ json: {} });
  });
  await page.goto('/reset-password');
  await expect(page.getByRole('alert')).toHaveText(
    'This link is invalid. Request a new link in settings.'
  );
  await expect(button(page, 'Save password')).toBeDisabled();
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
