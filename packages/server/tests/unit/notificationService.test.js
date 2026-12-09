// Tests for the notification email service.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendNotificationEmail } from '../../src/services/notificationService.js';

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

test('submits the email and reports provider rejections without their details', async (t) => {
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
    // Provider messages are not passed on; the error name says what went wrong.
    const rejectWith = async (message, statusCode = 403) => {
      fetch.mock.mockImplementation(async () =>
        Response.json(
          { name: 'Rejected by provider!', message },
          { status: statusCode }
        )
      );
      return sendNotificationEmail(email).then(
        () => assert.fail('expected a rejection'),
        (error) => error
      );
    };
    let error = await rejectWith('Sender rejected: secret-api-detail');
    assert.equal(error.message, 'Email provider rejected the request.');
    assert.equal(error.name, 'EmailProviderError');
    assert.doesNotMatch(String(error), /secret-api-detail/);

    error = await rejectWith(
      'You can only send testing emails to your own email address'
    );
    assert.equal(error.name, 'ResendTestRecipientRestriction');

    error = await rejectWith('The example.test domain is not verified');
    assert.equal(error.name, 'ResendDomainError');
  } finally {
    for (const key of ['RESEND_API_KEY', 'EMAIL_FROM']) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
