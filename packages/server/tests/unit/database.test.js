// Tests for the shared MongoDB connection helper.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import connectDB from '../../src/db/database.ts';

test('requires a Mongo URL and retries once after a shared connection attempt fails', async (t) => {
  const { MONGO_URI, MONGODB_URL } = process.env;
  t.after(() => {
    if (MONGO_URI === undefined) delete process.env.MONGO_URI;
    else process.env.MONGO_URI = MONGO_URI;
    if (MONGODB_URL === undefined) delete process.env.MONGODB_URL;
    else process.env.MONGODB_URL = MONGODB_URL;
  });
  const connect = t.mock.method(mongoose, 'connect', async () => {
    throw new Error('Unexpected Mongo connection attempt');
  });
  delete process.env.MONGO_URI;
  delete process.env.MONGODB_URL;
  await assert.rejects(connectDB(), /Set MONGO_URI or MONGODB_URL/);
  assert.equal(connect.mock.callCount(), 0);

  const failure = new Error('Fixture connection failed');
  const waitForConnection = Promise.withResolvers();
  connect.mock.mockImplementationOnce(() => waitForConnection.promise);
  process.env.MONGODB_URL = 'mongodb://127.0.0.1:27017/fallback';
  const first = connectDB();
  const second = connectDB();
  assert.equal(connect.mock.callCount(), 1);
  assert.equal(connect.mock.calls[0].arguments[0], process.env.MONGODB_URL);
  waitForConnection.reject(failure);
  await Promise.all([
    assert.rejects(first, failure),
    assert.rejects(second, failure),
  ]);

  process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/preferred';
  connect.mock.mockImplementation(async () => mongoose);
  assert.equal(await connectDB(), mongoose);
  assert.deepEqual(connect.mock.calls[1].arguments, [
    process.env.MONGO_URI,
    { serverSelectionTimeoutMS: 10000 },
  ]);
});
