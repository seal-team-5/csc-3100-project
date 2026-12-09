// Tests for tracking in-progress and completed recipes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcrypt';
import session from 'express-session';
import { createApp } from '../../src/app.js';

const origin = 'http://localhost:3000';
const password = 'test password for progress';
const passwordHash = await bcrypt.hash(password, 12);
const pasta = '000000000000000000000001';
const soup = '000000000000000000000002';
const stewA = '000000000000000000000003';
const stewB = '000000000000000000000004';

async function fixture(t, recipeProgress, emailSender) {
  const user = {
    _id: '1',
    username: 'Cook',
    email: 'cook@example.test',
    password: passwordHash,
    recipeProgress,
    settings: {
      notifications: {
        groceryItems: true,
      },
    },
    async save() {},
  };

  const User = {
    findById: async (id) => (String(id) === '1' ? user : null),
    findOne: ({ email }) => ({
      select: async () => (email === user.email ? user : null),
    }),
  };
  const names = { [pasta]: 'Pasta', [soup]: 'Soup' };
  // Two recipes share the name "Stew" so legacy name lookups are ambiguous.
  const catalog = [
    { _id: pasta, Name: 'Pasta' },
    { _id: soup, Name: 'Soup' },
    { _id: stewA, Name: 'Stew' },
    { _id: stewB, Name: 'Stew' },
  ];
  const Recipe = {
    findById: async (id) =>
      names[String(id)]
        ? {
            _id: id,
            Name: names[String(id)],
            Ingredients: ['Pasta', 'Tomato sauce'],
          }
        : null,
    findOne: async ({ Name }) =>
      Object.entries(names)
        .filter(([, name]) => name === Name)
        .map(([id, name]) => ({ _id: id, Name: name, Ingredients: [] }))[0] ||
      null,
    find: ({ Name }) => ({
      select: () => ({
        lean: async () =>
          catalog.filter((recipe) => Name.$in.includes(recipe.Name)),
      }),
    }),
  };

  const sentEmails = [];

  const sendEmail =
    emailSender ||
    (async (email) => {
      sentEmails.push(email);
    });

  const server = createApp({
    User,
    Recipe,
    sendEmail,
    sessionStore: new session.MemoryStore(),
    sessionSecret: 'progress-test-secret-at-least-32-bytes!!',
    appOrigin: origin,
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      })
  );
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const login = async () => {
    const response = await request('/api/auth/login', {
      method: 'POST',
      body: { email: user.email, password },
    });
    return response.headers.get('set-cookie').split(';')[0];
  };
  return { request, login, user, sentEmails };
}

test('DELETE /api/recipe-progress/:id requires login', async (t) => {
  const { request } = await fixture(t, []);
  const response = await request(`/api/recipe-progress/${pasta}`, {
    method: 'DELETE',
  });
  assert.equal(response.status, 401);
});

test('DELETE /api/recipe-progress/:id rejects invalid IDs', async (t) => {
  const { request, login } = await fixture(t, []);
  const cookie = await login();
  const response = await request('/api/recipe-progress/not-an-id', {
    method: 'DELETE',
    cookie,
  });
  assert.equal(response.status, 400);
});

test('DELETE removes only that recipe, including legacy name-only entries', async (t) => {
  const { request, login, user } = await fixture(t, [
    { recipeId: pasta, recipeName: 'Pasta', status: 'completed' },
    { recipeId: soup, recipeName: 'Soup', status: 'in-progress' },
  ]);
  const cookie = await login();
  let response = await request(`/api/recipe-progress/${pasta}`, {
    method: 'DELETE',
    cookie,
  });
  assert.equal(response.status, 200);
  const { recipeProgress } = await response.json();
  assert.deepEqual(
    recipeProgress.map((item) => item.recipeName),
    ['Soup']
  );
  assert.equal(user.recipeProgress.length, 1);

  // legacy entry saved before recipeId existed.
  user.recipeProgress = [{ recipeName: 'Soup', status: 'completed' }];
  response = await request(`/api/recipe-progress/${soup}`, {
    method: 'DELETE',
    cookie,
  });
  assert.deepEqual((await response.json()).recipeProgress, []);
});

test('DELETE for a recipe with no progress is a harmless no-op', async (t) => {
  const { request, login } = await fixture(t, [
    { recipeId: soup, recipeName: 'Soup', status: 'completed' },
  ]);
  const cookie = await login();
  const response = await request(`/api/recipe-progress/${pasta}`, {
    method: 'DELETE',
    cookie,
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).recipeProgress.length, 1);
});

test('POST sends a grocery notification when enabled', async (t) => {
  const { request, login, sentEmails } = await fixture(t, []);
  const cookie = await login();

  const response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: {
      recipeId: pasta,
      status: 'in-progress',
    },
  });

  assert.equal(response.status, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, 'cook@example.test');
  assert.equal(sentEmails[0].subject, 'Grocery list updated: Pasta');
  assert.match(sentEmails[0].text, /Tomato sauce/);
});

test('POST does not send duplicate grocery notifications', async (t) => {
  const { request, login, sentEmails } = await fixture(t, [
    {
      recipeId: pasta,
      recipeName: 'Pasta',
      status: 'in-progress',
    },
  ]);

  const cookie = await login();

  const response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: { recipeId: pasta, status: 'in-progress' },
  });

  assert.equal(response.status, 200);
  assert.equal(sentEmails.length, 0);
});

test('POST does not send grocery notifications when disabled', async (t) => {
  const { request, login, user, sentEmails } = await fixture(t, []);

  user.settings.notifications.groceryItems = false;

  const cookie = await login();

  const response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: { recipeId: pasta, status: 'in-progress' },
  });

  assert.equal(response.status, 200);
  assert.equal(sentEmails.length, 0);
});

test('POST succeeds even when grocery notification email fails', async (t) => {
  const failingEmailSender = async () => {
    throw new Error('Email provider unavailable');
  };

  const { request, login, user } = await fixture(t, [], failingEmailSender);

  const cookie = await login();

  const response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: { recipeId: pasta, status: 'in-progress' },
  });

  assert.equal(response.status, 200);
  assert.equal(user.recipeProgress.length, 1);
  assert.equal(user.recipeProgress[0].status, 'in-progress');
});

test('GET /api/recipe-progress requires login', async (t) => {
  const { request } = await fixture(t, []);
  assert.equal((await request('/api/recipe-progress')).status, 401);
});

test('GET returns stored IDs as strings and resolves only unambiguous legacy names', async (t) => {
  const { request, login } = await fixture(t, [
    {
      recipeId: { toString: () => pasta },
      recipeName: 'Pasta',
      status: 'completed',
    },
    { recipeName: 'Soup', status: 'in-progress' },
    { recipeName: 'Stew', status: 'completed' },
    { recipeName: 'Deleted dish', status: 'completed' },
  ]);
  const cookie = await login();
  const response = await request('/api/recipe-progress', { cookie });
  assert.equal(response.status, 200);
  const { recipeProgress } = await response.json();
  assert.deepEqual(
    recipeProgress.map(({ recipeName, recipeId }) => [recipeName, recipeId]),
    [
      ['Pasta', pasta],
      ['Soup', soup],
      // Two recipes are named Stew, so the server does not guess.
      ['Stew', undefined],
      ['Deleted dish', undefined],
    ]
  );
});

test('POST validates the status, ID and name before touching the database', async (t) => {
  const { request, login, user, sentEmails } = await fixture(t, []);
  const cookie = await login();
  const post = (body) =>
    request('/api/recipe-progress', { method: 'POST', cookie, body });

  for (const [body, error] of [
    [{ recipeId: pasta, status: 'abandoned' }, 'Invalid recipe progress.'],
    [{ recipeId: pasta }, 'Invalid recipe progress.'],
    [{ recipeId: 'not-an-id', status: 'completed' }, 'Invalid recipe ID.'],
    [{ recipeId: 42, status: 'completed' }, 'Invalid recipe ID.'],
    [{ status: 'completed' }, 'A recipe ID or name is required.'],
    [
      { recipeName: '   ', status: 'completed' },
      'A recipe ID or name is required.',
    ],
  ]) {
    const response = await post(body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal((await response.json()).error, error);
  }
  assert.deepEqual(user.recipeProgress, []);
  assert.equal(sentEmails.length, 0);
});

test('POST returns 404 for an unknown recipe ID or name', async (t) => {
  const { request, login, user } = await fixture(t, []);
  const cookie = await login();
  for (const body of [
    { recipeId: '0000000000000000000000ff', status: 'completed' },
    { recipeName: 'Mystery Meal', status: 'completed' },
  ]) {
    const response = await request('/api/recipe-progress', {
      method: 'POST',
      cookie,
      body,
    });
    assert.equal(response.status, 404);
  }
  assert.deepEqual(user.recipeProgress, []);
});

test('POST by legacy name trims it, then completing sets completedAt', async (t) => {
  const { request, login, user } = await fixture(t, []);
  user.settings.notifications.groceryItems = false;
  const cookie = await login();
  let response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: { recipeName: '  Soup  ', status: 'in-progress' },
  });
  assert.equal(response.status, 200);
  assert.equal(user.recipeProgress.length, 1);
  assert.equal(user.recipeProgress[0].recipeId, soup);
  assert.equal(user.recipeProgress[0].completedAt, undefined);

  response = await request('/api/recipe-progress', {
    method: 'POST',
    cookie,
    body: { recipeId: soup, status: 'completed' },
  });
  assert.equal(response.status, 200);
  assert.equal(user.recipeProgress.length, 1);
  assert.equal(user.recipeProgress[0].status, 'completed');
  assert.ok(user.recipeProgress[0].completedAt instanceof Date);
});
