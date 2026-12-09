// Sign-up and email verification routes.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { hashPassword, validPassword } from '../utils/password.js';

const LINK_LIFETIME_MS = 30 * 60 * 1000;

function signature(payload, secret) {
  return createHmac('sha256', secret)
    .update(`signup:${payload}`)
    .digest('base64url');
}

function readToken(token, secret) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const [payload, signed, extra] = token.split('.');
  if (!payload || !signed || extra !== undefined) return null;
  const expected = Buffer.from(signature(payload, secret));
  const received = Buffer.from(signed);
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  )
    return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (
      typeof data.email !== 'string' ||
      typeof data.username !== 'string' ||
      typeof data.expires !== 'number' ||
      data.expires <= Date.now()
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

export function registerSignup(
  app,
  { User, sendEmail, appOrigin, sessionSecret, registerLimiter, loginLimiter }
) {
  app.post('/api/auth/register', registerLimiter, async (req, res) => {
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    if (
      !username ||
      username.length > 80 ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res
        .status(400)
        .json({ error: 'Enter a valid username and email address.' });
    }
    const payload = Buffer.from(
      JSON.stringify({
        username,
        email,
        expires: Date.now() + LINK_LIFETIME_MS,
      })
    ).toString('base64url');
    const token = `${payload}.${signature(payload, sessionSecret)}`;
    const link = `${new URL(appOrigin).origin}/verify-email#token=${token}`;
    try {
      await sendEmail({
        to: email,
        subject: 'Confirm your RecipeMe email',
        text: `Open this link to confirm your email and finish creating your account. It expires in 30 minutes.\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      const message = String(error.message || '').toLowerCase();
      let reason = 'other email service error';
      if (message.includes('testing emails') || message.includes('own email')) {
        reason = 'test sender recipient restriction';
      } else if (message.includes('domain')) {
        reason = 'sender domain problem';
      } else if (message.includes('api key')) {
        reason = 'API key problem';
      } else if (message.includes('invalid')) {
        reason = 'invalid email request';
      }
      console.error('Signup email failed:', reason);
      return res
        .status(503)
        .json({ error: 'Unable to send the email. Please try again.' });
    }
    return res.status(202).json({
      message: 'Check your email for a link to finish creating your account.',
    });
  });

  app.post('/api/auth/verify-email', loginLimiter, async (req, res) => {
    const data = readToken(req.body?.token, sessionSecret);
    if (!data)
      return res.status(400).json({
        error: 'This link is invalid or expired. Please sign up again.',
      });
    if (!validPassword(req.body?.password))
      return res.status(400).json({
        error: 'Use at least 8 characters and no more than 72 UTF-8 bytes.',
      });
    const password = await hashPassword(req.body.password);
    let user;
    try {
      user = await User.create({
        username: data.username,
        email: data.email,
        password,
        emailVerified: true,
      });
    } catch (error) {
      if (error.code === 11000)
        return res.status(409).json({
          error: 'An account with this email already exists. Please sign in.',
        });
      throw error;
    }
    await new Promise((resolve, reject) =>
      req.session.regenerate((error) => (error ? reject(error) : resolve()))
    );
    req.session.userId = String(user._id);
    req.session.cookie.maxAge = 8 * 60 * 60 * 1000;
    await new Promise((resolve, reject) =>
      req.session.save((error) => (error ? reject(error) : resolve()))
    );
    return res.status(201).json({
      user: {
        id: String(user._id),
        username: user.username,
        email: user.email,
      },
    });
  });
}
