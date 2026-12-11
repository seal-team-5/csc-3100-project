// Tests for the sign-up routes: validation, email failures and token checks.
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import session from 'express-session';
import { createApp } from '../../src/app.js';

const origin = 'http://localhost:3000';
const secret = 'test-secret-only-with-more-than-32-bytes';
const password = 'a long test password 123';

// Every call builds a fresh app, so each test gets fresh rate limits
// (5 sign-ups per hour and 10 failed confirmations per 15 minutes).
async function fixture(t, { appOrigin = origin, sendEmail } = {}) {
  const records = [];
  const emails = [];
  const User = {
    async create(data) {
      if (User.createError) throw User.createError;
      if (records.some((record) => record.email === data.email)) {
        throw Object.assign(new Error('duplicate'), { code: 11000 });
      }
      const record = { ...data, _id: String(records.length + 1) };
      records.push(record);
      return record;
    },
  };
  const server = createApp({
    User,
    sendEmail: sendEmail ?? (async (email) => emails.push(email)),
    sessionStore: new session.MemoryStore(),
    sessionSecret: secret,
    appOrigin,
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
  const post = (path, body) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    });
  return {
    User,
    records,
    emails,
    register: (body) => post('/api/auth/register', body),
    verify: (token, pass = password) =>
      post('/api/auth/verify-email', { token, password: pass }),
  };
}

const person = { username: 'Test Cook', email: 'cook@example.com' };

function sign(payload) {
  return createHmac('sha256', secret)
    .update(`signup:${payload}`)
    .digest('base64url');
}

// A token with a correct signature around any payload text.
function signedToken(payloadText) {
  const payload = Buffer.from(payloadText).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function tokenFor(data) {
  return signedToken(JSON.stringify(data));
}

function tokenFromEmail(email) {
  return new URL(email.text.match(/https?:\/\/[^\s]+/)[0]).hash.slice(
    '#token='.length
  );
}

test('registration rejects a bad username or email without sending mail', async (t) => {
  const { register, emails } = await fixture(t);
  const bad = [
    { ...person, username: 'x'.repeat(81) },
    { ...person, username: '   ' },
    { ...person, username: 42 },
    { ...person, email: `${'a'.repeat(250)}@x.co` },
    { ...person, email: 'not-an-email' },
  ];
  for (const body of bad) {
    const response = await register(body);
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await response.json(), {
      error: 'Enter a valid username and email address.',
    });
  }
  assert.equal(emails.length, 0);
});

test('registration rejects a missing email and an empty body', async (t) => {
  const { register, emails } = await fixture(t);
  assert.equal((await register({ username: 'Test Cook' })).status, 400);
  assert.equal((await register({})).status, 400);
  assert.equal(emails.length, 0);
});

test('registration emails a link that uses only the app origin', async (t) => {
  const { register, emails } = await fixture(t, {
    appOrigin: 'http://localhost:3000/some/path?ignored=1',
  });
  const response = await register({
    username: '  Test Cook  ',
    email: '  COOK@Example.com ',
  });
  assert.equal(response.status, 202);
  assert.match((await response.json()).message, /Check your email/);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, 'cook@example.com');
  assert.equal(emails[0].subject, 'Confirm your RecipeMe email');
  assert.match(emails[0].text, /^Open this link[^]*30 minutes/);
  assert.match(
    emails[0].text,
    /http:\/\/localhost:3000\/verify-email#token=[\w-]+\.[\w-]+/
  );
  assert.doesNotMatch(emails[0].text, /some\/path/);
});

test('email failures return 503 and log only a generic reason', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
  const messages = [
    ['You can only send testing emails to your own address', 'test sender'],
    ['The example.com domain is not verified', 'sender domain'],
    ['API key is invalid', 'API key'],
  ];
  let next = 0;
  const { register } = await fixture(t, {
    sendEmail: async () => {
      throw new Error(messages[next++][0]);
    },
  });
  for (const [message, reason] of messages) {
    const response = await register(person);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: 'Unable to send the email. Please try again.',
    });
    assert.match(logged.at(-1), new RegExp(`Signup email failed: .*${reason}`));
    assert.ok(!logged.at(-1).includes(message), 'provider text is not logged');
  }
});

test('other email failures are grouped under their own reasons', async (t) => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
  const failures = [
    [new Error('Send to your own email only'), 'test sender'],
    [new Error('Invalid "to" field'), 'invalid email request'],
    [new Error('Something unexpected'), 'other email service error'],
    [{}, 'other email service error'],
  ];
  let next = 0;
  const { register } = await fixture(t, {
    sendEmail: async () => {
      throw failures[next++][0];
    },
  });
  for (const [, reason] of failures) {
    assert.equal((await register(person)).status, 503);
    assert.match(logged.at(-1), new RegExp(`Signup email failed: ${reason}`));
  }
});

test('a valid link creates a verified account and signs the user in', async (t) => {
  const { register, verify, emails, records } = await fixture(t);
  await register(person);
  const response = await verify(tokenFromEmail(emails[0]));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    user: { id: '1', username: 'Test Cook', email: 'cook@example.com' },
  });
  assert.equal(records.length, 1);
  assert.equal(records[0].emailVerified, true);
  assert.notEqual(records[0].password, password, 'password is stored hashed');
  assert.match(response.headers.get('set-cookie'), /recipeme\.sid=.*HttpOnly/);
});

test('confirming the same email twice is refused with 409', async (t) => {
  const { register, verify, emails, records } = await fixture(t);
  await register(person);
  const token = tokenFromEmail(emails[0]);
  assert.equal((await verify(token)).status, 201);
  const again = await verify(token);
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /already exists/);
  assert.equal(records.length, 1);
});

test('database errors other than duplicates become a generic 500', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { verify, User } = await fixture(t);
  User.createError = new Error('connection string mongodb://secret@db');
  const response = await verify(
    tokenFor({ ...person, expires: Date.now() + 1e5 })
  );
  assert.equal(response.status, 500);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), {
    error: 'Something went wrong. Please try again.',
  });
  assert.doesNotMatch(text, /secret/);
});

test('confirmation rejects malformed tokens', async (t) => {
  const { verify, records } = await fixture(t);
  const valid = tokenFor({ ...person, expires: Date.now() + 1e5 });
  const [payload, signature] = valid.split('.');
  const rejected = [
    undefined,
    12345,
    ['array'],
    '',
    'no-dot-at-all',
    `${payload}.`,
    `.${signature}`,
    `${valid}.extra`,
    `${payload}.${signature.slice(0, -2)}`,
  ];
  for (const token of rejected) {
    const response = await verify(token);
    assert.equal(response.status, 400, `token ${String(token).slice(0, 30)}`);
    assert.match((await response.json()).error, /invalid or expired/);
  }
  assert.equal(records.length, 0);
});

test('confirmation rejects oversized, wrongly signed and unreadable tokens', async (t) => {
  const { verify, records } = await fixture(t);
  const future = Date.now() + 1e5;
  const wrongSecret = createHmac(
    'sha256',
    'a-different-secret-of-32-bytes-or-more'
  )
    .update('signup:abc')
    .digest('base64url');
  const rejected = [
    'a'.repeat(2049),
    `abc.${wrongSecret}`,
    // Correct signature, but the content cannot be used:
    signedToken('this is not json'),
    tokenFor({ username: 'A', expires: future }),
    tokenFor({ email: 'a@b.co', expires: future }),
    tokenFor({ username: 'A', email: 'a@b.co', expires: String(future) }),
    tokenFor({ username: 'A', email: 'a@b.co', expires: Date.now() }),
    tokenFor({ username: 1, email: 'a@b.co', expires: future }),
  ];
  for (const token of rejected) {
    const response = await verify(token);
    assert.equal(response.status, 400, `token ${String(token).slice(0, 30)}`);
  }
  assert.equal(records.length, 0);
});

test('confirmation checks the password after the token', async (t) => {
  const { verify, records } = await fixture(t);
  const token = tokenFor({ ...person, expires: Date.now() + 1e5 });
  for (const bad of ['short', 'x'.repeat(73), null, 12345678]) {
    const response = await verify(token, bad);
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /at least 8 characters/);
  }
  assert.equal(records.length, 0);
});
