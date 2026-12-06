// Tests for the public profile page: GET /api/profiles/:id and PUT /api/profile

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcrypt';
import session from 'express-session';
import UserModel from './userSchema.ts';
import { createApp } from './app.js';

const origin = 'http://localhost:3000';
const userId = '100000000000000000000001';
const otherId = '100000000000000000000002';
const recipeA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const recipeB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const password = 'test password for profiles';
const passwordHash = await bcrypt.hash(password, 12);

const recipes = [
  {
    _id: recipeA,
    Name: 'Tomato Pasta',
    Image: 'https://example.test/pasta.jpg',
    Filters: [{ type: 'cuisine', name: 'Italian' }],
    Reviews: [{ rating: 5 }, { rating: 4 }],
  },
  {
    _id: recipeB,
    Name: 'Green Salad',
    Image: '/design/recipe-placeholder.svg',
    Filters: [],
    Reviews: [],
  },
];

async function fixture(t) {
  const users = new Map();
  function addUser(id = userId, fields = {}) {
    const user = new UserModel({
      _id: id,
      username: id === userId ? 'Test Cook' : 'Other Cook',
      email: id === userId ? 'cook@example.test' : 'other@example.test',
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
  const Recipe = {
    find: ({ _id }) => ({
      select: () => ({
        lean: async () =>
          recipes.filter((recipe) => _id.$in.includes(recipe._id)),
      }),
    }),
  };
  const server = createApp({
    User,
    Recipe,
    sessionStore: new session.MemoryStore(),
    sessionSecret: 'profile-test-secret-at-least-32-bytes-long',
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
  async function login(email = 'cook@example.test') {
    const response = await request('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  return { users, addUser, request, login };
}

test('a profile is public and exposes only safe fields', async (t) => {
  const api = await fixture(t);
  api.addUser(userId, { bio: 'I cook pasta.' });
  const response = await api.request(`/api/profiles/${userId}`);
  assert.equal(response.status, 200);
  const { profile } = await response.json();
  assert.equal(profile.id, userId);
  assert.equal(profile.username, 'Test Cook');
  assert.equal(profile.bio, 'I cook pasta.');
  assert.equal(profile.isOwn, false);
  assert.ok(!Number.isNaN(Date.parse(profile.memberSince)));
  assert.deepEqual(Object.keys(profile).sort(), [
    'bio',
    'favorites',
    'id',
    'isOwn',
    'memberSince',
    'username',
  ]);
  const text = JSON.stringify(profile);
  assert.ok(!text.includes('cook@example.test'));
  assert.ok(!text.includes(passwordHash));
});

test('a new profile has an empty description and no favorites', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const { profile } = await (
    await api.request(`/api/profiles/${userId}`)
  ).json();
  assert.equal(profile.bio, '');
  assert.deepEqual(profile.favorites, []);
});

test('favorites are returned newest first with ratings, skipping deleted recipes', async (t) => {
  const api = await fixture(t);
  api.addUser(userId, {
    favorites: [recipeA, 'cccccccccccccccccccccccc', recipeB],
  });
  const { profile } = await (
    await api.request(`/api/profiles/${userId}`)
  ).json();
  assert.deepEqual(
    profile.favorites.map((recipe) => recipe.name),
    ['Green Salad', 'Tomato Pasta']
  );
  const pasta = profile.favorites[1];
  assert.equal(pasta.averageRating, 4.5);
  assert.equal(pasta.reviewCount, 2);
  assert.equal(pasta.id, recipeA);
  assert.equal(profile.favorites[0].averageRating, null);
});

test('isOwn is true only for the signed-in profile owner', async (t) => {
  const api = await fixture(t);
  api.addUser();
  api.addUser(otherId);
  const cookie = await api.login();
  const own = await (
    await api.request(`/api/profiles/${userId}`, { cookie })
  ).json();
  const other = await (
    await api.request(`/api/profiles/${otherId}`, { cookie })
  ).json();
  assert.equal(own.profile.isOwn, true);
  assert.equal(other.profile.isOwn, false);
});

test('bad or unknown profile ids are rejected', async (t) => {
  const api = await fixture(t);
  assert.equal((await api.request('/api/profiles/not-an-id')).status, 400);
  assert.equal((await api.request(`/api/profiles/${otherId}`)).status, 404);
});

test('editing a description requires login', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const response = await api.request('/api/profile', {
    method: 'PUT',
    body: { bio: 'hi' },
  });
  assert.equal(response.status, 401);
});

test('PUT saves a trimmed description to the signed-in user only', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const other = api.addUser(otherId, { bio: 'untouched' });
  const cookie = await api.login();
  const response = await api.request('/api/profile', {
    method: 'PUT',
    cookie,
    body: { bio: '  Weeknight cook.\nLove spicy food.  ' },
  });
  assert.equal(response.status, 200);
  assert.equal(
    (await response.json()).profile.bio,
    'Weeknight cook.\nLove spicy food.'
  );
  assert.equal(api.users.get(userId).bio, 'Weeknight cook.\nLove spicy food.');
  assert.equal(other.bio, 'untouched');
  const again = await (await api.request(`/api/profiles/${userId}`)).json();
  assert.equal(again.profile.bio, 'Weeknight cook.\nLove spicy food.');
});

test('an empty description clears it', async (t) => {
  const api = await fixture(t);
  api.addUser(userId, { bio: 'old' });
  const cookie = await api.login();
  const response = await api.request('/api/profile', {
    method: 'PUT',
    cookie,
    body: { bio: '   ' },
  });
  assert.equal(response.status, 200);
  assert.equal(api.users.get(userId).bio, '');
});

test('invalid descriptions are rejected', async (t) => {
  const api = await fixture(t);
  api.addUser(userId, { bio: 'keep me' });
  const cookie = await api.login();
  for (const bio of ['x'.repeat(501), 42, null, ['a'], undefined]) {
    const response = await api.request('/api/profile', {
      method: 'PUT',
      cookie,
      body: { bio },
    });
    assert.equal(response.status, 400, JSON.stringify(bio));
  }
  const ok = await api.request('/api/profile', {
    method: 'PUT',
    cookie,
    body: { bio: 'x'.repeat(500) },
  });
  assert.equal(ok.status, 200);
});

test('cross-origin edits are blocked', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const cookie = await api.login();
  const response = await fetch(
    `${(await api.request('/api/auth/me', { cookie })).url.replace('/api/auth/me', '')}/api/profile`,
    {
      method: 'PUT',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
        Cookie: cookie,
      },
      body: JSON.stringify({ bio: 'hacked' }),
    }
  );
  assert.equal(response.status, 403);
});
