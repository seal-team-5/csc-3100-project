# csc-3100 project ![CI](https://github.com/seal-team-5/scheduling-project/actions/workflows/ci-testing.yml/badge.svg)

**DEPLOYED AT: https://recipe-me-one.vercel.app/grocery-list**

# RecipeMe

RecipeMe: a user puts in their meal preferences (could be dietary restrictions, cuisine type, dietary goals, time commitment, taste profile, specific food preferences, budget, store preferences, expertise, appliances, themed-food, serving size, amount of pots used)

- App will output recipe ideas based on preferences
- Each recipe will come with a grocery list (with stores nearby = - - where you can purchase the items), prioritize one store
- Save recipes that you really like to your favorites
- Rate recipes to change their recommendation frequency.
  Can add recipes to cart

Storyboards: https://docs.google.com/presentation/d/1b7oeCzfKdJEQcCVTSTVfzaZrkeR57z2XwsTsLqYWcfw/edit?usp=sharing
Tech Specs: https://docs.google.com/document/d/1pdIhC4JA-qxDZK-3LEjxrh3H4m4STZ7NmyCCVDjdrKY/edit?tab=t.0

## Run locally

Install dependencies from the project root:

```bash
npm install
npm --prefix packages/client install
```

Set `MONGODB_URL` (or `MONGO_URI`) in the root `.env` file to your MongoDB connection string,
including the database name containing the `recipes` collection:

```env
MONGODB_URL=mongodb+srv://<username>:<password>@<cluster>/<database>
SESSION_SECRET=<random-secret-at-least-32-bytes-long>
```

To enable recipe photo uploads locally, also add the Vercel Blob token to `.env`
(see [Recipe photo uploads](#recipe-photo-uploads-vercel-blob)):

```env
BLOB_READ_WRITE_TOKEN=<vercel_blob_rw_...>
```

Generate a session secret with `node -p "require('crypto').randomBytes(32).toString('hex')"`
and save the output as `SESSION_SECRET` in `.env`. Keep the existing database name
if your recipes are already populated (a URL without a database name uses `test`).

Start the API in one terminal from the project root:

```bash
npm run dev:server
```

Start the frontend in a second terminal from the project root:

```bash
npm run dev:client
```

Open the URL printed by Vite (`http://127.0.0.1:5173`). Vite forwards
`/api` requests to the API on port 3000. If you set a different `PORT` for the
API, update the target in `packages/client/vite.config.ts` to match. Development login expects the browser origin `http://127.0.0.1:5173`;
set `APP_ORIGIN` in `.env` if you use a different browser URL. Both authentication
and recipes use the same backend. `npm run dev` also starts that backend.

To serve the built frontend through the backend, run `npm run build`, then start
with `APP_ORIGIN=http://localhost:3000 npm start` and open `http://localhost:3000`.

Run `npm test` for authentication checks and `npm run test:recipes` for a read-only
integration check against the MongoDB configured in `.env`.

`GET /api/recipes` reads the MongoDB `recipes` collection. Both filter options
and recipe suggestions come exclusively from those records; there is no sample
data fallback. An empty collection shows an empty state, and a failed request
shows a retry option. Exact matches and closest matches use the loaded database
records. Reload the page to pick up later database changes.

### Google login (optional)

The login page has a "Continue with Google" link. It uses a server-side OAuth
flow, so no Google script is loaded in the browser and the Content-Security-Policy
is unchanged. If the two variables below are not set, the link sends the user back
to the login page with a "not set up" message.

1. In [Google Cloud Console](https://console.cloud.google.com), create a project
   and configure the OAuth consent screen (audience: External). While the app is
   in Testing, add every account that should sign in under Test users.
2. Go to APIs & Services, Credentials, Create Credentials, OAuth client ID, and
   choose the type **Web application**.
3. Leave **Authorized JavaScript origins** empty. Under **Authorized redirect
   URIs**, add `<APP_ORIGIN>/api/auth/google/callback` for each environment, for
   example:
   - `http://127.0.0.1:5173/api/auth/google/callback` (local)
   - `https://recipe-me-one.vercel.app/api/auth/google/callback` (production)
4. Copy the client ID and secret into `.env` (and into Vercel, see below), then
   restart the server:

```env
GOOGLE_CLIENT_ID=<client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<client-secret>
```

The redirect URI must match `APP_ORIGIN` exactly, including `http` vs `https`.
Locally, open the app at `http://127.0.0.1:5173` (not `localhost`).

How it works: `GET /api/auth/google` redirects to Google (with PKCE, `state`, and
`nonce`, stored in a short-lived signed cookie). Google redirects back to
`GET /api/auth/google/callback`, where the server exchanges the code for an ID
token, checks it, and signs the user in with the normal session cookie. A user is
matched by Google ID; otherwise a new account without a password is created. If an
account with the same email already exists, Google sign-in is refused (the user is
asked to log in with their password) because emails are not verified at
registration, so accounts are never linked automatically.

`GET /api/user` returns the currently signed-in user’s public account data,
including their saved favorite recipe IDs. Requests require an active session;
users who are not signed in receive an unauthorized response.

`POST /api/favorites` adds or removes a recipe from the signed-in user’s
favorites. The request body must include a valid MongoDB recipe ID:

```json
{ "recipeId": "..." }
```

If the recipe is already saved, the endpoint removes it; otherwise, it adds it.
The response returns the updated favorites array. Favorites are stored on the
user document as recipe IDs and are shown on the user's profile page.

### Profiles

Every user has a profile page at `/profile/<user id>`, where the id is their
MongoDB user id. `/profile` (and the old `/favorites` URL) redirect a signed-in
user to their own profile. A profile shows the display name, a short
description, the month they joined, and their favorite recipes. Profiles are
public: anyone with the link can view one, so only the username, description,
member-since date and favorite recipes are exposed (never the email address).

`GET /api/profiles/:id` returns that public data. `isOwn` is true when the
viewer is signed in as the profile owner. Favorites are returned newest first as
recipe summaries, and the profile page paginates them.

`GET /api/profiles/:id/reviews?page=1` returns the reviews that user wrote,
newest first, five per page, with the recipe name and image for each. The
response includes `total`, `page` and `pageCount`; out-of-range pages are
clamped to the last page.

`PUT /api/profile` updates the signed-in user's description. The user comes from
the session, never from the URL, so nobody can edit another person's profile.

```json
{ "bio": "Weeknight cook. Love spicy food." }
```

The description is plain text of at most 500 characters; an empty string clears
it. The display name is changed in Settings.

For an empty database, the optional command below imports real recipes from
TheMealDB into the configured database. It writes recipe records, so run it only
when you intend to populate that database:

```bash
npx tsx packages/server/seed.ts
```

## Deployment (Vercel)

The frontend is served as static files from `packages/client/dist`, and the
Express API runs as a single Vercel serverless function (`api/index.js`) that
Vercel reaches through the `/api/*` rewrite in `vercel.json`.

Set these environment variables in Vercel (Settings, Environment Variables,
Production), then redeploy:

| Variable                | Value                                                                  |
| ----------------------- | ---------------------------------------------------------------------- |
| `MONGO_URI`             | MongoDB Atlas connection string, including the database name           |
| `SESSION_SECRET`        | Random secret, at least 32 bytes                                       |
| `APP_ORIGIN`            | Exact production URL, for example `https://your-app.vercel.app`        |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob read-write token (enables recipe photo uploads, see below) |
| `GOOGLE_CLIENT_ID`      | Optional. Google OAuth client ID (enables Google login)                |
| `GOOGLE_CLIENT_SECRET`  | Optional. Google OAuth client secret                                   |

In MongoDB Atlas, open Network Access and allow `0.0.0.0/0`, because Vercel
uses changing IP addresses. Leave Root Directory empty in the Vercel project
settings so the repository root is used.

### Recipe photo uploads (Vercel Blob)

Photos for new recipes are uploaded from the browser straight to
[Vercel Blob](https://vercel.com/docs/vercel-blob). The Express API never
receives the image bytes, which avoids the 4.5 MB request limit on Vercel
functions. The recipe stores only the resulting `https://` image URL in its
`Image` field, so existing recipes and `POST /api/recipes` are unchanged.

How it works:

1. The user picks an image in the "Add a recipe" dialog (JPEG, PNG, WebP or GIF,
   up to 5 MB). The file is not uploaded until they click Save.
2. The client calls `upload()` from `@vercel/blob/client`, which first asks
   `POST /api/upload-image` for a short-lived upload token.
3. That route requires a signed-in user and issues a token limited to those image
   types, the 5 MB size cap, and a random filename suffix.
4. The browser uploads the file directly to Blob, then sends the returned URL to
   `POST /api/recipes`.

Setup:

1. In the Vercel dashboard, open Storage, create a **Blob** store with **Public**
   access, and connect it to this project. Tick **Add a read-write token env var
   to this connection** and enable the Development environment too. If only
   `VERCEL_OIDC_TOKEN` appears, the token checkbox was not selected. Use the
   store's Projects tab, Update Project Connection, to add it.
2. Copy `BLOB_READ_WRITE_TOKEN` into the root `.env` for local use
   (`npx vercel env pull .env.local` shows it) and restart the server, because
   `.env` is only read at startup. Production gets the variable from Vercel
   automatically; redeploy after connecting the store.
3. `@vercel/blob` must be installed in both the root `package.json` (server) and
   `packages/client/package.json` (client). `npm install` and
   `npm --prefix packages/client install` cover both.

The Content-Security-Policy in `packages/server/serverSetup.js` allows
`blob:` images (for the local preview) and connections to `vercel.com` and
`*.vercel-storage.com` (for the upload itself). Do not use the Vercel OIDC token
for this: `handleUpload` requires a read-write token.

### Rebuilding the API bundle

`api/index.js` is a generated file. Vercel cannot run the server's TypeScript
files directly, so `npm run build:api` bundles `vercel/entry.js` and the server
code into plain JavaScript. The generated file is committed to the repository.

After changing anything in `packages/server`, `packages/shared`, or `vercel/`,
run:

```bash
npm run build:api
git add api/index.js
```

Client-only changes do not need this step. A pre-commit hook in `.githooks/`
does it automatically when server files are part of a commit. It is enabled by
`npm install`, or manually with `git config core.hooksPath .githooks`.

## Code Style:

This project follows the Google JavaScript Style Guide (https://google.github.io/styleguide/jsguide.html).
Code style will be enforced automatically via ESLint and Prettier.
