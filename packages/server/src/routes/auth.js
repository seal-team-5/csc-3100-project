// Email and password login, the current-user check, and logout.
import bcrypt from 'bcrypt';
import { cookieName, cookieOptions } from '../config/serverSetup.js';
import { BCRYPT_ROUNDS } from '../utils/password.js';
import { publicUser } from '../utils/publicData.js';
import { normalizeEmail, validEmail } from '../utils/validation.js';

const REMEMBER_ME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

// Compared against when the email is unknown, so a failed login takes the
// same time whether or not the account exists.
const dummyHash = await bcrypt.hash(
  'unused-password-for-timing-only',
  BCRYPT_ROUNDS
);

export function registerAuth(app, { User, loginLimiter, production }) {
  // Find the user and compare the entered password with the hash.
  app.post('/api/auth/login', loginLimiter, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    if (
      !validEmail(email) ||
      typeof password !== 'string' ||
      !password.length ||
      Buffer.byteLength(password, 'utf8') > 72
    ) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = await User.findOne({ email }).select('+password');
    const matches = await bcrypt.compare(password, user?.password || dummyHash);

    if (!user || !matches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Give the user a new session ID, then save it before returning success.
    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });

    req.session.userId = String(user._id);
    req.session.cookie.maxAge =
      req.body.rememberMe === true
        ? REMEMBER_ME_MAX_AGE_MS
        : SESSION_MAX_AGE_MS;

    await new Promise((resolve, reject) => {
      req.session.save((error) => (error ? reject(error) : resolve()));
    });

    return res.json({ user: publicUser(user) });
  });

  // Read the signed-in user. The Home page calls this after login.
  app.get('/api/auth/me', async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: 'Please log in.' });
    }

    const user = await User.findById(req.session.userId);

    if (!user) {
      return res.status(401).json({ error: 'Please log in.' });
    }

    return res.json({ user: publicUser(user) });
  });

  // Log out: delete the server session and clear the cookie.
  app.post('/api/auth/logout', async (req, res) => {
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => (error ? reject(error) : resolve()));
    });

    res.clearCookie(cookieName, { ...cookieOptions, secure: production });

    return res.sendStatus(204);
  });
}
