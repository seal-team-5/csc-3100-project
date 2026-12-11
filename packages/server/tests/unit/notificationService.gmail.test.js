// Tests for sending email through Gmail, and the remaining Resend branches.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import nodemailer from 'nodemailer';
import { sendNotificationEmail } from '../../src/services/notificationService.js';

const email = {
  to: 'cook@example.test',
  subject: 'Your grocery list',
  text: '1 tomato',
};

const ENV_KEYS = [
  'GMAIL_USER',
  'GMAIL_APP_PASSWORD',
  'RESEND_API_KEY',
  'EMAIL_FROM',
];

// Runs a test with exactly these email variables set, then restores them.
async function withEnv(values, run) {
  const saved = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]])
  );
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
  try {
    await run();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

const gmail = { GMAIL_USER: 'recipeme@example.test', GMAIL_APP_PASSWORD: 'pw' };

// The service keeps its Gmail transporter between calls, so one fake
// transporter is shared by every test in this file.
const sent = [];
const transport = { sendMail: async (message) => sent.push(message) };
let created = 0;

test('sends through Gmail when its variables are set, and reuses the connection', async (t) => {
  const createTransport = t.mock.method(nodemailer, 'createTransport', () => {
    created++;
    return transport;
  });
  await withEnv(gmail, async () => {
    await sendNotificationEmail(email);
    await sendNotificationEmail({ ...email, subject: 'Second' });
  });
  assert.equal(created, 1, 'the transporter is created once');
  assert.deepEqual(createTransport.mock.calls[0].arguments[0], {
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: gmail.GMAIL_USER, pass: gmail.GMAIL_APP_PASSWORD },
  });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], {
    from: `RecipeMe <${gmail.GMAIL_USER}>`,
    ...email,
  });
  assert.equal(sent[1].subject, 'Second');
});

test('Gmail is preferred over Resend when both are configured', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  sent.length = 0;
  await withEnv(
    { ...gmail, RESEND_API_KEY: 'key', EMAIL_FROM: 'a@example.test' },
    () => sendNotificationEmail(email)
  );
  assert.equal(sent.length, 1);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Gmail failures are reported by name without provider details', async () => {
  const original = transport.sendMail;
  try {
    await withEnv(gmail, async () => {
      for (const [code, name] of [
        ['EAUTH', 'GmailAuthError'],
        ['ECONNECTION', 'GmailError'],
        [undefined, 'GmailError'],
      ]) {
        transport.sendMail = async () => {
          throw Object.assign(new Error('535 secret-password-detail'), {
            code,
          });
        };
        const error = await sendNotificationEmail(email).then(
          () => assert.fail('expected a rejection'),
          (caught) => caught
        );
        assert.equal(error.name, name);
        assert.equal(error.message, 'Email provider rejected the request.');
        assert.doesNotMatch(String(error), /secret-password-detail/);
      }
    });
  } finally {
    transport.sendMail = original;
  }
});

test('Gmail needs both its user and its app password', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  sent.length = 0;
  for (const partial of [
    { GMAIL_USER: gmail.GMAIL_USER },
    { GMAIL_APP_PASSWORD: gmail.GMAIL_APP_PASSWORD },
  ]) {
    await withEnv(partial, async () => {
      await assert.rejects(sendNotificationEmail(email), /not configured/);
    });
  }
  assert.equal(sent.length, 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test('Resend needs both its API key and a sender address', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  await withEnv({ RESEND_API_KEY: 'key' }, async () => {
    await assert.rejects(sendNotificationEmail(email), /not configured/);
  });
  await withEnv({ EMAIL_FROM: 'a@example.test' }, async () => {
    await assert.rejects(sendNotificationEmail(email), /not configured/);
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test('Resend errors keep a safe provider error name and drop unsafe ones', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  await withEnv(
    { RESEND_API_KEY: 'key', EMAIL_FROM: 'recipes@example.test' },
    async () => {
      for (const [body, name] of [
        [
          { name: 'validation_error', message: 'bad field' },
          'validation_error',
        ],
        [{ name: 'Not Safe!', message: 'bad field' }, 'EmailProviderError'],
        [{ message: 'no name at all' }, 'EmailProviderError'],
        [{ name: 'rate_limit_exceeded' }, 'rate_limit_exceeded'],
      ]) {
        fetch.mock.mockImplementation(async () =>
          Response.json(body, { status: 422 })
        );
        const error = await sendNotificationEmail(email).then(
          () => assert.fail('expected a rejection'),
          (caught) => caught
        );
        assert.equal(error.name, name, JSON.stringify(body));
        assert.equal(error.message, 'Email provider rejected the request.');
      }
    }
  );
});
