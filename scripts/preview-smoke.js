// Smoke test that checks the main pages of a Vercel preview deployment.
import assert from 'node:assert/strict';

const argument = process.argv[2];
assert.ok(argument, 'Pass the HTTPS URL of a Vercel preview.');
const preview = new URL(argument);
assert.equal(preview.protocol, 'https:', 'Use an HTTPS preview URL.');
const request = (path) =>
  fetch(new URL(path, preview), {
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });

for (const path of [
  '/',
  '/login',
  '/favorites',
  '/history',
  '/grocery-list',
  '/settings',
]) {
  const response = await request(path);
  assert.equal(response.status, 200, path);
  assert.match(await response.text(), /id="root"/, path);
}
const asset = await request('/design/recipe-placeholder.svg');
assert.equal(asset.status, 200);
assert.match(asset.headers.get('content-type'), /^image\/svg\+xml/);
const recipes = await request('/api/recipes?view=summary');
assert.equal(recipes.status, 200);
assert.ok(Array.isArray((await recipes.json()).recipes));
assert.equal((await request('/api/auth/me')).status, 401);
assert.equal((await request('/api/unknown-recipeme-smoke-route')).status, 404);
console.log(
  'Preview page routes, static asset, recipe API, and guest session checks passed.'
);
