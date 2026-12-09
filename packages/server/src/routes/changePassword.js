// Routes for changing and resetting a user password.
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, validPassword } from '../utils/password.js';

const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

export function registerChangePassword(app, User, { sendEmail, appOrigin }) {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });

  app.post('/api/auth/request-password-change', limiter, async (req, res) => {
    if (!req.session?.userId)
      return res.status(401).json({ error: 'Please log in.' });
    const user = await User.findById(req.session.userId).select('+password');
    if (!user) return res.status(401).json({ error: 'Please log in.' });
    if (!user.password)
      return res.status(400).json({
        error:
          'This account uses Google sign-in and does not have a password to change.',
      });

    const token = randomBytes(32).toString('hex');
    const hash = tokenHash(token);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetHash: hash,
          passwordResetExpires: new Date(Date.now() + 15 * 60 * 1000),
        },
      }
    );
    const link = `${new URL(appOrigin).origin}/reset-password#token=${token}`;
    try {
      await sendEmail({
        to: user.email,
        subject: 'Change your RecipeMe password',
        text: `Open this link to change your RecipeMe password. It expires in 15 minutes.\n\n${link}\n\nIf you did not request this, you can ignore this email.`,
      });
    } catch (error) {
      console.error('Password change email failed:', error.name);
      await User.updateOne(
        { _id: user._id, passwordResetHash: hash },
        { $unset: { passwordResetHash: '', passwordResetExpires: '' } }
      );
      return res
        .status(503)
        .json({ error: 'Unable to send the email. Please try again.' });
    }
    return res.json({
      message: 'Check your email for a password change link.',
    });
  });

  app.post('/api/auth/reset-password', limiter, async (req, res) => {
    const { token, newPassword } = req.body || {};
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
      return res
        .status(400)
        .json({ error: 'This link is invalid or expired.' });
    if (!validPassword(newPassword))
      return res.status(400).json({
        error: 'Use at least 8 characters and no more than 72 UTF-8 bytes.',
      });
    const password = await hashPassword(newPassword);
    const result = await User.updateOne(
      {
        passwordResetHash: tokenHash(token),
        passwordResetExpires: { $gt: new Date() },
        password: { $exists: true },
      },
      {
        $set: { password },
        $unset: { passwordResetHash: '', passwordResetExpires: '' },
      }
    );
    if (!result.modifiedCount)
      return res
        .status(400)
        .json({ error: 'This link is invalid or expired.' });
    return res.json({ message: 'Password changed. You can now sign in.' });
  });
}
