// Starts the test server and MongoDB used by the browser tests.
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { createApp } from '../packages/server/src/app.js';
import Recipe from '../packages/server/src/models/recipeSchema.ts';
import User from '../packages/server/src/models/userSchema.ts';
import { createTestDatabase } from '../packages/server/tests/helpers/database.js';
import { recordEmail, resetEmails } from './emails.js';

const origin = 'http://127.0.0.1:38080';
await resetEmails();
const mongo = await createTestDatabase();
let server;
try {
  await mongoose.connect(mongo.getUri('recipeme_test'));
  await User.init();
  const app = createApp({
    User,
    Recipe,
    sessionStore: MongoStore.create({
      client: mongoose.connection.getClient(),
    }),
    sessionSecret: randomBytes(32).toString('hex'),
    appOrigin: origin,
    sendEmail: recordEmail,
    clientDirectory:
      process.env.BROWSER_COVERAGE === '1'
        ? fileURLToPath(
            new URL(
              '../packages/client/dist-test-coverage/',
              import.meta.url
            )
          )
        : undefined,
  });
  server = app.listen(38080, '127.0.0.1');
  await once(server, 'listening');
  await new Promise((resolve) => {
    process.once('SIGTERM', resolve);
    process.once('SIGINT', resolve);
  });
} finally {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  await mongo.stop();
}
