// Tests for sign-up, login, sessions and password reset.
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import session from 'express-session';
import bcrypt from 'bcrypt';
import UserModel from '../../src/models/userSchema.ts';
import { createApp } from '../../src/app.js';
import { hashPassword, validPassword } from '../../src/utils/password.js';

const origin = 'http://localhost:3000';
const password = 'a long test password 123';
const secret = 'test-secret-only-with-more-than-32-bytes';

async function fixture(t, appOrigin = origin) {
  const clientDirectory = await mkdtemp(join(tmpdir(), 'recipeme-auth-test-'));
  await writeFile(
    join(clientDirectory, 'index.html'),
    '<!doctype html><title>Recipe Me test</title>'
  );
  t.after(() => rm(clientDirectory, { recursive: true, force: true }));
  const records = [];
  const User = {
    async create(data) {
      if (records.some((record) => record.email === data.email)) {
        throw Object.assign(new Error('duplicate'), { code: 11000 });
      }
      const record = { ...data, _id: String(records.length + 1) };
      records.push(record);
      return record;
    },
    findOne({ email }) {
      return {
        select: async () =>
          records.find((record) => record.email === email) || null,
      };
    },
    findById(id) {
      const find = async () =>
        records.find((record) => record._id === id) || null;
      return {
        select: find,
        then: (resolve, reject) => find().then(resolve, reject),
      };
    },
    async updateOne(query, update) {
      const record = records.find(
        (item) =>
          (!query._id || item._id === query._id) &&
          (!query.passwordResetHash ||
            item.passwordResetHash === query.passwordResetHash) &&
          (!query.passwordResetExpires ||
            item.passwordResetExpires > query.passwordResetExpires.$gt) &&
          (!query.password?.$exists || !!item.password)
      );
      if (!record) return { matchedCount: 0, modifiedCount: 0 };
      Object.assign(record, update.$set || {});
      for (const key of Object.keys(update.$unset || {})) delete record[key];
      return { matchedCount: 1, modifiedCount: 1 };
    },
  };
  const emails = [];
  const server = createApp({
    sendEmail: async (email) => emails.push(email),
    User,
    sessionStore: new session.MemoryStore(),
    sessionSecret: secret,
    appOrigin,
    clientDirectory,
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
  const request = (
    path,
    { method = 'GET', body, cookie, requestOrigin = appOrigin } = {}
  ) =>
    fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: requestOrigin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { request, records, base, emails, User };
}

const registration = {
  username: 'Test Cook',
  email: 'COOK@example.com',
  phone: '555-0100',
  password,
};

function emailToken(email) {
  return new URL(email.text.match(/https?:\/\/[^\s]+/)[0]).hash.slice(
    '#token='.length
  );
}

async function registerAndVerify(request, emails) {
  const response = await request('/api/auth/register', {
    method: 'POST',
    body: registration,
  });
  assert.equal(response.status, 202);
  return request('/api/auth/verify-email', {
    method: 'POST',
    body: { token: emailToken(emails.at(-1)), password },
  });
}

test('bcrypt hashes and verifies, with byte-aware password limits', async () => {
  const hash = await hashPassword(password);
  assert.notEqual(hash, password);
  assert.equal(bcrypt.getRounds(hash), 12);
  assert.equal(await bcrypt.compare(password, hash), true);
  assert.equal(await bcrypt.compare('wrong password', hash), false);
  assert.equal(validPassword('short'), false);
  assert.equal(validPassword('1234567'), false);
  assert.equal(validPassword('12345678'), true);
  const eightCharacterHash = await hashPassword('12345678');
  assert.equal(await bcrypt.compare('12345678', eightCharacterHash), true);
  assert.equal(validPassword('x'.repeat(73)), false);
  assert.equal(validPassword('🙂'.repeat(19)), false);
  assert.equal(validPassword('x'.repeat(72)), true);
  const doc = new UserModel({ ...registration, password: hash });
  await doc.validate();
  assert.equal('password' in doc.toJSON(), false);
  await assert.rejects(new UserModel(registration).validate(), (error) =>
    Boolean(error.errors.password)
  );
});

test('registration, login, session rotation, current user, and logout', async (t) => {
  const { request, records, emails } = await fixture(t);
  assert.equal((await request('/')).status, 200);
  assert.equal((await request('/login')).status, 200);
  assert.equal((await request('/grocery-list')).status, 200);
  assert.equal((await request('/recipes')).status, 404);
  assert.equal((await request('/src/App.tsx')).status, 404);
  assert.equal((await request('/api/unknown')).status, 404);
  assert.equal((await request('/api/auth/me')).status, 401);
  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: registration,
  });
  assert.equal(registered.status, 202);
  assert.equal(records.length, 0);
  assert.equal(
    (
      await request('/api/auth/login', {
        method: 'POST',
        body: { email: registration.email, password },
      })
    ).status,
    401
  );
  const token = emailToken(emails[0]);
  const verified = await request('/api/auth/verify-email', {
    method: 'POST',
    body: { token, password },
  });
  assert.equal(verified.status, 201);
  assert.equal('password' in (await verified.clone().json()).user, false);
  assert.equal(
    (
      await request('/api/auth/me', {
        cookie: verified.headers.get('set-cookie').split(';')[0],
      })
    ).status,
    200
  );
  assert.equal(records[0].email, 'cook@example.com');
  assert.equal(records[0].emailVerified, true);
  assert.equal(await bcrypt.compare(password, records[0].password), true);
  assert.equal(
    (
      await request('/api/auth/verify-email', {
        method: 'POST',
        body: { token, password },
      })
    ).status,
    409
  );
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: ' COOK@example.com ', password },
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const shortExpiry = new Date(/Expires=([^;]+)/i.exec(setCookie)[1]);
  assert.ok(shortExpiry.getTime() - Date.now() <= 8 * 60 * 60 * 1000);
  let cookie = setCookie.split(';')[0];
  assert.equal('password' in (await login.json()).user, false);
  const me = await request('/api/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal('password' in (await me.json()).user, false);
  const loginAgain = await request('/api/auth/login', {
    method: 'POST',
    body: { email: registration.email, password, rememberMe: true },
    cookie,
  });
  const rememberedCookie = loginAgain.headers.get('set-cookie');
  const longExpiry = new Date(/Expires=([^;]+)/i.exec(rememberedCookie)[1]);
  assert.ok(longExpiry.getTime() - Date.now() > 29 * 24 * 60 * 60 * 1000);
  const newCookie = rememberedCookie.split(';')[0];
  assert.notEqual(newCookie, cookie);
  assert.equal((await request('/api/auth/me', { cookie })).status, 401);
  cookie = newCookie;
  assert.equal(
    (await request('/api/auth/logout', { method: 'POST', cookie })).status,
    204
  );
  assert.equal((await request('/api/auth/me', { cookie })).status, 401);
});

test('invalid credentials use the same error and repeated failures are limited', async (t) => {
  const { request, emails } = await fixture(t);
  await registerAndVerify(request, emails);
  const wrong = await request('/api/auth/login', {
    method: 'POST',
    body: { email: registration.email, password: 'incorrect' },
  });
  const absent = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'absent@example.com', password },
  });
  assert.equal(wrong.status, 401);
  assert.equal(absent.status, 401);
  assert.deepEqual(await wrong.json(), await absent.json());
  for (let i = 0; i < 8; i++) {
    assert.equal(
      (
        await request('/api/auth/login', {
          method: 'POST',
          body: { email: 'bad' },
        })
      ).status,
      401
    );
  }
  assert.equal(
    (await request('/api/auth/login', { method: 'POST', body: {} })).status,
    429
  );
});

test('rejects cross-origin writes, bad registration, and malformed JSON', async (t) => {
  const { request, base } = await fixture(t);
  assert.equal(
    (
      await request('/api/auth/register', {
        method: 'POST',
        body: registration,
        requestOrigin: 'https://other.example',
      })
    ).status,
    403
  );
  for (const invalid of ['', 'not-an-email', 'x'.repeat(255)]) {
    assert.equal(
      (
        await request('/api/auth/register', {
          method: 'POST',
          body: { ...registration, email: invalid },
        })
      ).status,
      400
    );
  }
  const response = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(response.status, 400);
  assert.throws(() => createApp({ sessionSecret: 'short', appOrigin: origin }));
  assert.throws(() =>
    createApp({ sessionSecret: secret, appOrigin: origin, production: true })
  );
});

// The preview URL and Origin must match exactly; localhost and 127.0.0.1 differ.
test('accepts the configured preview origin and rejects a different host alias', async (t) => {
  const { request, emails } = await fixture(t, 'http://127.0.0.1:5173');
  const accepted = await registerAndVerify(request, emails);
  assert.equal(accepted.status, 201);
  const rejected = await request('/api/auth/login', {
    method: 'POST',
    body: { email: registration.email, password },
    requestOrigin: 'http://localhost:5173',
  });
  assert.equal(rejected.status, 403);
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: registration.email, password },
  });
  assert.equal(login.status, 200);
});

test('confirmation rejects tampered, expired and invalid-password requests', async (t) => {
  const { request, records, emails } = await fixture(t);
  await request('/api/auth/register', { method: 'POST', body: registration });
  const token = emailToken(emails[0]);
  const verify = (candidate, pass = password) =>
    request('/api/auth/verify-email', {
      method: 'POST',
      body: { token: candidate, password: pass },
    });
  assert.equal((await verify(token + 'x')).status, 400);
  assert.equal((await verify(token, 'short')).status, 400);
  const payload = Buffer.from(
    JSON.stringify({
      username: 'Test',
      email: 'cook@example.com',
      expires: Date.now() - 1000,
    })
  ).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`signup:${payload}`)
    .digest('base64url');
  assert.equal((await verify(`${payload}.${signature}`)).status, 400);
  assert.equal(records.length, 0);
});

test('password changes require a single-use email link', async (t) => {
  const { request, records, emails } = await fixture(t);
  const send = (path, body, cookie) =>
    request(path, { method: 'POST', body, cookie });
  assert.equal((await send('/api/auth/request-password-change')).status, 401);
  await registerAndVerify(request, emails);
  emails.length = 0;
  const login = await send('/api/auth/login', {
    email: registration.email,
    password,
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal(
    (await send('/api/auth/request-password-change', {}, cookie)).status,
    200
  );
  const token = new URL(
    emails[0].text.match(/https?:\/\/[^\s]+/)[0]
  ).hash.slice('#token='.length);
  assert.notEqual(records[0].passwordResetHash, token);
  assert.equal(
    (await send('/api/auth/reset-password', { token, newPassword: 'short' }))
      .status,
    400
  );
  assert.equal(
    (
      await send('/api/auth/reset-password', {
        token,
        newPassword: 'new password 123',
      })
    ).status,
    200
  );
  assert.equal(
    await bcrypt.compare('new password 123', records[0].password),
    true
  );
  assert.equal(
    (
      await send('/api/auth/reset-password', {
        token,
        newPassword: 'another password',
      })
    ).status,
    400
  );
  assert.equal(
    (
      await send(
        '/api/auth/change-password',
        { currentPassword: password, newPassword: 'another password' },
        cookie
      )
    ).status,
    404
  );
  assert.equal(
    (await send('/api/auth/login', { email: registration.email, password }))
      .status,
    401
  );
  assert.equal(
    (
      await send('/api/auth/login', {
        email: registration.email,
        password: 'new password 123',
      })
    ).status,
    200
  );
  delete records[0].password;
  assert.match(
    (await (await send('/api/auth/request-password-change', {}, cookie)).json())
      .error,
    /Google sign-in/
  );
});

test('hashPassword refuses passwords that are too short, too long or not strings', async () => {
  for (const bad of [
    'short',
    'a'.repeat(73),
    '😀'.repeat(19),
    undefined,
    12345678,
  ]) {
    await assert.rejects(hashPassword(bad), /at least 8 characters/);
  }
});

test('current user returns 401 once the signed-in account has been deleted', async (t) => {
  const { request, records, emails } = await fixture(t);
  await registerAndVerify(request, emails);
  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: registration.email, password },
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/api/auth/me', { cookie })).status, 200);
  records.length = 0;
  const response = await request('/api/auth/me', { cookie });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: 'Please log in.' });
});

test('oversized bodies get 413 and unexpected errors get a generic 500', async (t) => {
  const { request, User } = await fixture(t);
  const tooLarge = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'cook@example.com', password: 'x'.repeat(9000) },
  });
  assert.equal(tooLarge.status, 413);
  assert.deepEqual(await tooLarge.json(), { error: 'Request is too large.' });

  const errors = [];
  t.mock.method(console, 'error', (...args) => errors.push(args));
  User.findOne = () => ({
    select: async () => {
      throw new Error('connection string mongodb://secret@db');
    },
  });
  const failed = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'cook@example.com', password },
  });
  assert.equal(failed.status, 500);
  const text = await failed.text();
  assert.deepEqual(JSON.parse(text), {
    error: 'Something went wrong. Please try again.',
  });
  assert.doesNotMatch(text, /secret/);
  // Only the error name is logged, never the message with database details.
  assert.doesNotMatch(JSON.stringify(errors), /secret/);
});

test('expired and replaced password change links cannot be used', async (t) => {
  const { request, records, emails } = await fixture(t);
  const send = (path, body, cookie) =>
    request(path, { method: 'POST', body, cookie });
  await registerAndVerify(request, emails);
  emails.length = 0;
  const login = await send('/api/auth/login', {
    email: registration.email,
    password,
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await send('/api/auth/request-password-change', {}, cookie);
  await send('/api/auth/request-password-change', {}, cookie);
  const token = (i) =>
    new URL(emails[i].text.match(/https?:\/\/[^\s]+/)[0]).hash.slice(
      '#token='.length
    );
  assert.equal(
    (
      await send('/api/auth/reset-password', {
        token: token(0),
        newPassword: 'new password 123',
      })
    ).status,
    400
  );
  records[0].passwordResetExpires = new Date(0);
  assert.equal(
    (
      await send('/api/auth/reset-password', {
        token: token(1),
        newPassword: 'new password 123',
      })
    ).status,
    400
  );
});
