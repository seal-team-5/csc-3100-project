// Vercel serverless entry point; bundled into api/index.js.
import mongoose from 'mongoose';
import MongoStore from 'connect-mongo';
import connectDB from '../packages/server/src/db/database.ts';
import User from '../packages/server/src/models/userSchema.ts';
import Recipe from '../packages/server/src/models/recipeSchema.ts';
import { createApp } from '../packages/server/src/app.js';

let appPromise;

async function buildApp() {
  await connectDB();
  await User.init();
  const app = createApp({
    User,
    Recipe,
    sessionStore: MongoStore.create({
      client: mongoose.connection.getClient(),
    }),
    sessionSecret: process.env.SESSION_SECRET,
    appOrigin: process.env.APP_ORIGIN,
    production: true,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  });
  app.set('trust proxy', 1);
  return app;
}

export default async function handler(req, res) {
  try {
    appPromise ??= buildApp();
    const app = await appPromise;
    return app(req, res);
  } catch (error) {
    appPromise = undefined;
    console.error('API startup failed:', error);
    res.statusCode = 500;
    return res.end('Server failed to start.');
  }
}
