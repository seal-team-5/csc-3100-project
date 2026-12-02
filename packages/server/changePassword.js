import bcrypt from 'bcrypt';
import { rateLimit } from 'express-rate-limit';
import { hashPassword, validPassword } from './password.js';

export function registerChangePassword(app, User) {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });
  app.post('/api/auth/change-password', limiter, async (req, res) => {
    if (!req.session?.userId)
      return res.status(401).json({ error: 'Please log in.' });
    const { currentPassword, newPassword } = req.body || {};
    if (
      typeof currentPassword !== 'string' ||
      !currentPassword ||
      Buffer.byteLength(currentPassword, 'utf8') > 72
    )
      return res.status(400).json({ error: 'Enter your current password.' });
    if (!validPassword(newPassword))
      return res
        .status(400)
        .json({
          error:
            'New password must be at least 8 characters and no more than 72 UTF-8 bytes.',
        });
    const user = await User.findById(req.session.userId).select('+password');
    if (!user) return res.status(401).json({ error: 'Please log in.' });
    if (!user.password)
      return res
        .status(400)
        .json({
          error:
            'This account uses Google sign-in and does not have a password to change.',
        });
    if (!(await bcrypt.compare(currentPassword, user.password)))
      return res.status(400).json({ error: 'Current password is incorrect.' });
    const password = await hashPassword(newPassword);
    const updated = await User.updateOne(
      { _id: user._id, password: user.password },
      { $set: { password } }
    );
    if (!updated.matchedCount)
      return res
        .status(409)
        .json({ error: 'Your password changed. Please try again.' });
    return res.json({ message: 'Password changed.' });
  });
}
