import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendNotificationEmail } from './notificationService.js';

const email = {
  to: 'cook@example.test',
  subject: 'Your grocery list',
  text: '1 tomato',
};

test('rejects unconfigured delivery without contacting the provider', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  const previous = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    await assert.rejects(sendNotificationEmail(email), /not configured/);
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    if (previous !== undefined) process.env.RESEND_API_KEY = previous;
  }
});

test('submits the email and reports provider rejection', async (t) => {
  const previous = { ...process.env };
  process.env.RESEND_API_KEY = 'test-only-key';
  process.env.EMAIL_FROM = 'recipes@example.test';
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      from: process.env.EMAIL_FROM,
      ...email,
    });
    return Response.json({ id: 'test-message' });
  });
  try {
    assert.deepEqual(await sendNotificationEmail(email), {
      id: 'test-message',
    });
    assert.match(fetch.mock.calls[0].arguments[0], /\/emails$/);
    fetch.mock.mockImplementation(async () =>
      Response.json({ message: 'Sender rejected' }, { status: 403 })
    );
    await assert.rejects(sendNotificationEmail(email), /Sender rejected/);
  } finally {
    for (const key of ['RESEND_API_KEY', 'EMAIL_FROM']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
