// Builds the Express app. Each feature registers its own API routes from
// the routes/ folder; this file only wires them together.
import { configureServer, finishServer } from './config/serverSetup.js';
import { sendNotificationEmail } from './services/notificationService.js';
import { registerAuth } from './routes/auth.js';
import { registerChangePassword } from './routes/changePassword.js';
import { registerGoogleAuth } from './routes/googleAuth.js';
import { registerHistory } from './routes/history.js';
import { registerProfiles } from './routes/profiles.js';
import { registerRecipes } from './routes/recipes.js';
import { registerReviews } from './routes/reviews.js';
import { registerSettings } from './routes/settings.js';
import { registerSignup } from './routes/signup.js';
import { registerUpload } from './routes/upload.js';
import { registerUser } from './routes/user.js';

export function createApp(options) {
  const {
    User,
    Recipe,
    production = false,
    sendEmail = sendNotificationEmail,
  } = options;

  // The signed-in user's document, or null for guests.
  async function getAuthenticatedUser(req) {
    if (!req.session?.userId) return null;
    return User.findById(req.session.userId);
  }

  const { app, loginLimiter, registerLimiter } = configureServer(options);
  const deps = { User, Recipe, getAuthenticatedUser, sendEmail };

  registerChangePassword(app, User, {
    sendEmail,
    appOrigin: options.appOrigin,
  });
  registerUser(app, deps);
  registerUpload(app, deps);
  registerRecipes(app, deps);
  registerHistory(app, deps);
  registerSignup(app, {
    User,
    sendEmail,
    appOrigin: options.appOrigin,
    sessionSecret: options.sessionSecret,
    registerLimiter,
    loginLimiter,
  });
  registerAuth(app, { User, loginLimiter, production });
  registerReviews(app, deps);
  registerSettings(app, deps);
  registerProfiles(app, deps);

  // Google sign-in. Does nothing useful unless the client ID and secret are set.
  registerGoogleAuth(app, {
    User,
    clientId: options.googleClientId,
    clientSecret: options.googleClientSecret,
    appOrigin: options.appOrigin,
    sessionSecret: options.sessionSecret,
    production,
    fetchImpl: options.fetchImpl,
  });

  return finishServer(app, options);
}
