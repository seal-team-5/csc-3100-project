// Tests for the settings and preferences endpoints.
//settings.test.js
//Testing for Settings & Preferences page

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcrypt';
import session from 'express-session';
import UserModel from '../../src/models/userSchema.ts';
import { createApp } from '../../src/app.js';

const origin = 'http://localhost:3000';
const userId = '100000000000000000000001';
const password = 'test password for settings';
const passwordHash = await bcrypt.hash(password, 12);

// In-memory users built from the real Mongoose model, so schema defaults and
// validation run without a database.
async function fixture(t) {
  const users = new Map();
  function addUser(id = userId, fields = {}) {
    const user = new UserModel({
      _id: id,
      username: 'Test Cook',
      email: 'cook@example.test',
      password: passwordHash,
      ...fields,
    });
    user.save = async () => {
      await user.validate();
      return user;
    };
    users.set(id, user);
    return user;
  }
  const User = {
    findById: async (id) => users.get(String(id)) || null,
    findOne: ({ email }) => ({
      select: async () =>
        [...users.values()].find((user) => user.email === email) || null,
    }),
  };
  const server = createApp({
    User,
    Recipe: {},
    sessionStore: new session.MemoryStore(),
    sessionSecret: 'settings-test-secret-at-least-32-bytes-long',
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
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  async function login() {
    const response = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'cook@example.test', password },
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  return { users, addUser, request, login };
}

test('settings endpoints require login', async (t) => {
  const api = await fixture(t);
  assert.equal((await api.request('/api/settings')).status, 401);
  const response = await api.request('/api/settings', {
    method: 'PUT',
    body: {},
  });
  assert.equal(response.status, 401);
});

test('a user with no saved settings gets the defaults', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const cookie = await api.login();
  const response = await api.request('/api/settings', { cookie });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.deepEqual(payload.settings, {
    preferredFilters: [],
    notifications: {
      dailySuggestions: true,
      groceryItems: true,
      weeklySummary: false,
      marketing: false,
    },
  });
  assert.equal(payload.username, 'Test Cook');
  assert.equal(payload.email, 'cook@example.test');
});

const validBody = {
  username: 'Test Cook',
  preferredFilters: [{ name: 'Italian', type: 'cuisine' }],
};

test('PUT saves every field the page sends and GET returns them', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const cookie = await api.login();
  const body = {
    username: 'New Name',
    preferredFilters: [{ name: 'Italian', type: 'cuisine' }],
    notifications: {
      dailySuggestions: false,
      groceryItems: true,
      weeklySummary: true,
      marketing: false,
    },
  };
  const response = await api.request('/api/settings', {
    method: 'PUT',
    cookie,
    body,
  });
  assert.equal(response.status, 200);

  const payload = await (await api.request('/api/settings', { cookie })).json();
  assert.equal(payload.username, 'New Name');
  assert.deepEqual(payload.settings.preferredFilters, body.preferredFilters);
  assert.deepEqual(payload.settings.notifications, body.notifications);
});

test('PUT without notifications keeps the saved notifications', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const cookie = await api.login();
  await api.request('/api/settings', {
    method: 'PUT',
    cookie,
    body: {
      ...validBody,
      notifications: {
        dailySuggestions: false,
        groceryItems: false,
        weeklySummary: true,
        marketing: true,
      },
    },
  });

  const response = await api.request('/api/settings', {
    method: 'PUT',
    cookie,
    body: validBody,
  });
  assert.equal(response.status, 200);

  const { settings } = await (
    await api.request('/api/settings', { cookie })
  ).json();
  assert.equal(settings.notifications.weeklySummary, true);
  assert.equal(settings.notifications.marketing, true);
});

test('fields removed from the settings page are ignored', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const cookie = await api.login();
  const response = await api.request('/api/settings', {
    method: 'PUT',
    cookie,
    body: {
      ...validBody,
      servingSize: 10,
      location: 'Somewhere',
      unitSystem: 'metric',
      allergies: ['Peanuts'],
    },
  });
  assert.equal(response.status, 200);

  // The schema no longer has these fields, so nothing is stored.
  const stored = api.users.get(userId).settings;
  assert.equal(stored.servingSize, undefined);
  assert.equal(stored.location, undefined);
  assert.equal(stored.unitSystem, undefined);
  assert.equal(stored.allergies, undefined);
});

test('PUT rejects an invalid username, filters or notifications without saving', async (t) => {
  const api = await fixture(t);
  const user = api.addUser();
  const cookie = await api.login();
  const invalid = [
    { username: '   ' },
    { username: 42 },
    { username: 'x'.repeat(81) },
    { preferredFilters: 'Italian' },
    { preferredFilters: [null] },
    { preferredFilters: [{ name: 5, type: 'cuisine' }] },
    { preferredFilters: [{ name: 'Italian', type: 'x'.repeat(61) }] },
    {
      preferredFilters: Array.from({ length: 51 }, (_, i) => ({
        name: `Filter ${i}`,
        type: 'cuisine',
      })),
    },
    { notifications: null },
    { notifications: 'off' },
    // Every notification key must be present and boolean.
    {
      notifications: {
        dailySuggestions: true,
        groceryItems: 'yes',
        weeklySummary: false,
        marketing: false,
      },
    },
    { notifications: { dailySuggestions: true } },
  ];
  for (const extra of invalid) {
    const response = await api.request('/api/settings', {
      method: 'PUT',
      cookie,
      body: { ...validBody, ...extra },
    });
    assert.equal(response.status, 400, JSON.stringify(extra));
    assert.deepEqual(await response.json(), { error: 'Invalid settings.' });
  }
  // Nothing from the rejected requests was written.
  assert.equal(user.username, 'Test Cook');
  assert.deepEqual([...user.settings.preferredFilters], []);
  assert.equal(user.settings.notifications.groceryItems, true);
});
