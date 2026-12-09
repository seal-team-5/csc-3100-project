// Integration test that boots the real server entry point.
import UserModel from '../../src/models/userSchema.ts';
import { hashPassword } from '../../src/utils/password.js';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import '../../src/db/database.ts';

const exec = promisify(execFile);
const entry = fileURLToPath(new URL('../../src/index.js', import.meta.url));

test('server entry point refuses invalid startup configuration', async () => {
  const env = { ...process.env, MONGO_URI: '', MONGODB_URL: '' };
  const start = (overrides) =>
    exec(process.execPath, [entry], {
      env: { ...env, ...overrides },
      timeout: 5000,
    });
  await assert.rejects(start({}), /Set MONGO_URI or MONGODB_URL/);

  const uri = process.env.MONGO_URI;
  assert.match(uri ?? '', /^mongodb:\/\/127\.0\.0\.1:\d+\/recipeme_test$/);
  const secret = randomBytes(32).toString('hex');
  for (const invalidSecret of ['', 'short', 'replace-with-' + secret]) {
    await assert.rejects(
      start({ MONGO_URI: uri, SESSION_SECRET: invalidSecret }),
      /SESSION_SECRET/
    );
  }
  await assert.rejects(
    start({
      MONGO_URI: uri,
      SESSION_SECRET: secret,
      NODE_ENV: 'production',
      APP_ORIGIN: '',
    }),
    /Set APP_ORIGIN/
  );
});

test('server entry point starts its Mongo-backed API and issues secure sessions', async (t) => {
  assert.match(
    process.env.MONGO_URI ?? '',
    /^mongodb:\/\/127\.0\.0\.1:\d+\/recipeme_test$/
  );
  const keys = [
    'SESSION_SECRET',
    'NODE_ENV',
    'APP_ORIGIN',
    'PORT',
    'TRUST_PROXY',
  ];
  const saved = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.SESSION_SECRET = randomBytes(32).toString('hex');
  process.env.NODE_ENV = 'production';
  const origin = 'https://recipes.example.test';
  process.env.APP_ORIGIN = origin;
  process.env.PORT = '0';
  process.env.TRUST_PROXY = 'loopback';
  const listen = express.application.listen;
  let server;
  t.mock.method(express.application, 'listen', function (port, callback) {
    server = listen.call(this, port, '127.0.0.1', callback);
    return server;
  });
  t.after(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  });

  await import('../../src/index.js');
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = {
    Origin: origin,
    'Content-Type': 'application/json',
    'X-Forwarded-Proto': 'https',
  };
  const body = {
    username: 'Startup Fixture',
    phone: '555-0110',
    email: 'startup@example.test',
    password: 'startup-test-password',
  };
  await UserModel.create({
    username: body.username,
    phone: body.phone,
    email: body.email,
    password: await hashPassword(body.password),
    emailVerified: true,
  });
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email: body.email, password: body.password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /; Secure(?:;|$)/);
  const session = await fetch(base + '/api/auth/me', {
    headers: { Cookie: cookie.split(';')[0] },
  });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).user.email, body.email);
});
