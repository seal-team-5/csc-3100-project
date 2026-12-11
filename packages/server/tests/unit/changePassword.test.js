// Tests for the password-change email failure path and malformed reset links.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import session from 'express-session';
import { createApp } from '../../src/app.js';
import { hashPassword } from '../../src/utils/password.js';

const origin = 'http://localhost:3000';
const secret = 'test-secret-only-with-more-than-32-bytes';
const password = 'a long test password 123';
const passwordHash = await hashPassword(password);

async function fixture(t, sendEmail) {
  const records = [
    {
      _id: '1',
      username: 'Test Cook',
      email: 'cook@example.test',
      password: passwordHash,
    },
  ];
  const User = {
    findOne: ({ email }) => ({
      select: async () => records.find((item) => item.email === email) || null,
    }),
    findById(id) {
      const find = async () => records.find((item) => item._id === id) || null;
      return { select: find, then: (ok, fail) => find().then(ok, fail) };
    },
    async updateOne(query, update) {
      const record = records.find(
        (item) =>
          (!query._id || item._id === query._id) &&
          (!query.passwordResetHash ||
            item.passwordResetHash === query.passwordResetHash)
      );
      if (!record) return { matchedCount: 0, modifiedCount: 0 };
      Object.assign(record, update.$set || {});
      for (const key of Object.keys(update.$unset || {})) delete record[key];
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
  const server = createApp({
    User,
    sendEmail,
    sessionStore: new session.MemoryStore(),
    sessionSecret: secret,
    appOrigin: origin,
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      })
  );
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, cookie) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        Origin: origin,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const login = async () => {
    const response = await post('/api/auth/login', {
      email: 'cook@example.test',
      password,
    });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  };
  return { records, post, login };
}

test('a failed password-change email returns 503 and discards the reset link', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
  const { records, post, login } = await fixture(t, async () => {
    throw Object.assign(new Error('smtp password=hunter2 rejected'), {
      name: 'GmailError',
    });
  });
  const cookie = await login();

  const response = await post('/api/auth/request-password-change', {}, cookie);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: 'Unable to send the email. Please try again.',
  });
  // Nobody received the link, so the stored token must not stay usable.
  assert.equal(records[0].passwordResetHash, undefined);
  assert.equal(records[0].passwordResetExpires, undefined);
  // Only the error name is logged, never the provider's message.
  assert.deepEqual(logged, ['Password change email failed: GmailError']);
});

test('reset-password rejects malformed links without touching the account', async (t) => {
  const { records, post } = await fixture(t, async () => {});
  const validShape = 'a'.repeat(64);
  const malformed = [
    undefined,
    12345,
    ['array'],
    '',
    'a'.repeat(63),
    'A'.repeat(64), // uppercase is never issued
    `${validShape}z`,
    'g'.repeat(64), // right length, not hexadecimal
  ];
  for (const token of malformed) {
    const response = await post('/api/auth/reset-password', {
      token,
      newPassword: 'a brand new password 456',
    });
    assert.equal(response.status, 400, `token ${String(token).slice(0, 12)}`);
    assert.deepEqual(await response.json(), {
      error: 'This link is invalid or expired.',
    });
  }
  assert.equal(records[0].password, passwordHash, 'password is unchanged');
});

test('reset-password treats a request with no body as an invalid link', async (t) => {
  const { post } = await fixture(t, async () => {});
  const response = await post('/api/auth/reset-password');
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: 'This link is invalid or expired.',
  });
});
