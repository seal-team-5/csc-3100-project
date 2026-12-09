// Tests for public profiles and editing your own bio.
// Tests for the public profile page: GET /api/profiles/:id and PUT /api/profile

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import bcrypt from 'bcrypt';
import session from 'express-session';
import UserModel from '../../src/models/userSchema.ts';
import { createApp } from '../../src/app.js';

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
    Reviews: [
      {
        userId: userId,
        rating: 5,
        note: 'Loved it',
        createdAt: '2026-03-01T00:00:00.000Z',
      },
      {
        userId: otherId,
        rating: 4,
        note: 'Good',
        createdAt: '2026-03-02T00:00:00.000Z',
      },
    ],
  },
  {
    _id: recipeB,
    Name: 'Green Salad',
    Image: '/design/recipe-placeholder.svg',
    Filters: [],
    Reviews: [
      {
        userId: userId,
        rating: 3,
        note: '',
        createdAt: '2026-04-01T00:00:00.000Z',
      },
    ],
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
    find: (query) => ({
      select: () => ({
        lean: async () => {
          if (query._id) {
            return recipes.filter((recipe) =>
              query._id.$in.includes(recipe._id)
            );
          }
          // Reviews by one user: keep only that user's review of each recipe.
          const wanted = String(query['Reviews.userId']);
          return recipes.flatMap((recipe) => {
            const mine = recipe.Reviews.filter(
              (review) => String(review.userId) === wanted
            );
            return mine.length
              ? [{ ...recipe, Reviews: mine.slice(0, 1) }]
              : [];
          });
        },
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
    'myRecipes',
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
  assert.equal(profile.favorites[0].averageRating, 3);
  assert.equal(profile.favorites[0].reviewCount, 1);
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

test("a profile's reviews are listed newest first with recipe details", async (t) => {
  const api = await fixture(t);
  api.addUser();
  const response = await api.request(`/api/profiles/${userId}/reviews`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.total, 2);
  assert.equal(payload.page, 1);
  assert.equal(payload.pageCount, 1);
  assert.deepEqual(
    payload.reviews.map((review) => [review.recipeName, review.rating]),
    [
      ['Green Salad', 3],
      ['Tomato Pasta', 5],
    ]
  );
  assert.equal(payload.reviews[1].note, 'Loved it');
  assert.equal(payload.reviews[1].recipeId, recipeA);
  // Only this user's review: nothing from other reviewers, no private fields.
  const text = JSON.stringify(payload);
  assert.ok(!text.includes('Good'));
  assert.ok(!text.includes('cook@example.test'));
});

test('review pages are 5 at a time and the page number is clamped', async (t) => {
  const api = await fixture(t);
  api.addUser();
  const original = recipes.slice();
  t.after(() => recipes.splice(0, recipes.length, ...original));
  for (let index = 0; index < 10; index++) {
    recipes.push({
      _id: String(index).padStart(24, 'd'),
      Name: `Extra ${index}`,
      Image: '',
      Filters: [],
      Reviews: [
        {
          userId,
          rating: 4,
          note: '',
          createdAt: new Date(2026, 5, index + 1).toISOString(),
        },
      ],
    });
  }
  const first = await (
    await api.request(`/api/profiles/${userId}/reviews`)
  ).json();
  assert.equal(first.total, 12);
  assert.equal(first.pageCount, 3);
  assert.equal(first.reviews.length, 5);
  assert.equal(first.reviews[0].recipeName, 'Extra 9');
  const last = await (
    await api.request(`/api/profiles/${userId}/reviews?page=3`)
  ).json();
  assert.equal(last.reviews.length, 2);
  const clamped = await (
    await api.request(`/api/profiles/${userId}/reviews?page=99`)
  ).json();
  assert.equal(clamped.page, 3);
  const bad = await (
    await api.request(`/api/profiles/${userId}/reviews?page=abc`)
  ).json();
  assert.equal(bad.page, 1);
});

test('a user with no reviews gets an empty list; bad ids are rejected', async (t) => {
  const api = await fixture(t);
  const quietId = '100000000000000000000003';
  api.addUser(quietId, {
    username: 'Quiet Cook',
    email: 'quiet@example.test',
  });
  const empty = await (
    await api.request(`/api/profiles/${quietId}/reviews`)
  ).json();
  assert.deepEqual(empty, { reviews: [], total: 0, page: 1, pageCount: 1 });
  assert.equal(
    (await api.request('/api/profiles/not-an-id/reviews')).status,
    400
  );
  assert.equal(
    (await api.request('/api/profiles/300000000000000000000003/reviews'))
      .status,
    404
  );
});
