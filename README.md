# RecipeMe ![CI](https://github.com/seal-team-5/scheduling-project/actions/workflows/ci-testing.yml/badge.svg)

| Live Deployed Application | [RecipeMe](https://recipe-me-one.vercel.app/) |
| Project Storyboards | [View Storyboards](https://docs.google.com/presentation/d/1b7oeCzfKdJEQcCVTSTVfzaZrkeR57z2XwsTsLqYWcfw/edit?usp=sharing) |
| Technical Specifications | [View Tech Specs](https://docs.google.com/document/d/1pdIhC4JA-qxDZK-3LEjxrh3H4m4STZ7NmyCCVDjdrKY/edit?tab=t.0) |

## About RecipeMe

RecipeMe is a personalized recipe recommendation application. Users enter their meal preferences, including dietary restrictions, cuisine preferences, dietary goals, time commitment, taste profile, specific food preferences, budget, cooking expertise, available appliances, themed-food preferences, serving size, and number of pots used.

The application generates recipe suggestions based on these preferences.

Features include:

- Personalized recipe recommendations based on user preferences.
- Grocery lists for each recipe, including nearby stores where ingredients can be purchased.
- The ability to save favorite recipes.
- Recipe ratings that influence future recommendation frequency.
- The ability to add recipes to a cart.

## Run Locally

### Install Dependencies

Install dependencies from the project root:

```bash
npm install
npm --prefix packages/client install
```

### Environment Variables

Set `MONGODB_URL` (or `MONGO_URI`) in the root `.env` file to your MongoDB connection string, including the database name containing the recipes collection:

```env
MONGODB_URL=mongodb+srv://<username>:<password>@<cluster>/<database>
SESSION_SECRET=<random-secret-at-least-32-bytes-long>
```

To enable recipe photo uploads locally, also add the Vercel Blob token to `.env`:

```env
BLOB_READ_WRITE_TOKEN=<vercel_blob_rw_...>
```

Generate a session secret with:

```bash
node -p "require('crypto').randomBytes(32).toString('hex')"
```

Save the output as `SESSION_SECRET` in `.env`.

Keep the existing database name if your recipes are already populated. A URL without a database name uses `test`.

### Start the Application

Start the API in one terminal from the project root:

```bash
npm run dev:server
```

Start the frontend in a second terminal from the project root:

```bash
npm run dev:client
```

Open the URL printed by Vite (`http://127.0.0.1:5173`).

Vite forwards `/api` requests to the API on port 3000. If you set a different `PORT` for the API, update the target in `packages/client/vite.config.ts` to match.

Development login expects the browser origin `http://127.0.0.1:5173`. Set `APP_ORIGIN` in `.env` if you use a different browser URL. Both authentication and recipes use the same backend.

Alternatively, `npm run dev` also starts the backend.

### Build and Run

To serve the built frontend through the backend, run:

```bash
npm run build
```

Then start the application:

```bash
APP_ORIGIN=http://localhost:3000 npm start
```

Open `http://localhost:3000`.

### Tests

Run authentication checks:

```bash
npm test
```

Run a read-only integration check against the MongoDB configured in `.env`:

```bash
npm run test:recipes
```

---

## Recipe Data

`GET /api/recipes` reads the MongoDB recipes collection.

Both filter options and recipe suggestions come exclusively from those records; there is no sample data fallback.

An empty collection shows an empty state, and a failed request shows a retry option. Exact matches and closest matches use the loaded database records.

Reload the page to pick up later database changes.

For an empty database, the optional command below imports real recipes from TheMealDB into the configured database. It writes recipe records, so run it only when you intend to populate that database:

```bash
npx tsx packages/server/scripts/seed.ts
```

---

## Google Login (Optional)

The login page has a "Continue with Google" link. It uses a server-side OAuth flow, so no Google script is loaded in the browser and the Content-Security-Policy is unchanged.

If the two variables below are not set, the link sends the user back to the login page with a "not set up" message.

### Google OAuth Setup

1. In Google Cloud Console, create a project and configure the OAuth consent screen (audience: External).
2. While the app is in Testing, add every account that should sign in under Test users.
3. Go to APIs & Services → Credentials → Create Credentials → OAuth client ID.
4. Choose the type Web application.
5. Leave Authorized JavaScript origins empty.
6. Under Authorized redirect URIs, add `<APP_ORIGIN>/api/auth/google/callback` for each environment.

For example:

```text
http://127.0.0.1:5173/api/auth/google/callback
https://recipe-me-one.vercel.app/api/auth/google/callback
```

Copy the client ID and secret into `.env` (and into Vercel, see below), then restart the server:

```env
GOOGLE_CLIENT_ID=<client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<client-secret>
```

The redirect URI must match `APP_ORIGIN` exactly, including `http` vs `https`.

Locally, open the app at `http://127.0.0.1:5173` (not `localhost`).

### How Google Login Works

`GET /api/auth/google` redirects to Google (with PKCE, state, and nonce, stored in a short-lived signed cookie).

Google redirects back to `GET /api/auth/google/callback`, where the server exchanges the code for an ID token, checks it, and signs the user in with the normal session cookie.

A user is matched by Google ID; otherwise a new account without a password is created.

If an account with the same email already exists, Google sign-in is refused and the user is asked to log in with their password. This is because emails are not verified at registration, so accounts are never linked automatically.

---

## User Accounts and Favorites

### User Information

`GET /api/user` returns the currently signed-in user's public account data, including their saved favorite recipe IDs.

Requests require an active session. Users who are not signed in receive an unauthorized response.

### Favorites

`POST /api/favorites` adds or removes a recipe from the signed-in user's favorites.

The request body must include a valid MongoDB recipe ID:

```json
{
  "recipeId": "..."
}
```

If the recipe is already saved, the endpoint removes it; otherwise, it adds it.

The response returns the updated favorites array. Favorites are stored on the user document as recipe IDs and are shown on the user's profile page.

---

## Profiles

Every user has a profile page at:

```text
/profile/<user id>
```

The ID is the user's MongoDB user ID.

`/profile` (and the old `/favorites` URL) redirect a signed-in user to their own profile.

A profile shows:

- Display name
- Short description
- Month they joined
- Favorite recipes

Profiles are public: anyone with the link can view one. Only the username, description, member-since date, and favorite recipes are exposed. Email addresses are never exposed.

### Profile API Endpoints

`GET /api/profiles/:id` returns that public data. `isOwn` is true when the viewer is signed in as the profile owner.

Favorites are returned newest first as recipe summaries, and the profile page paginates them.

`GET /api/profiles/:id/reviews?page=1` returns the reviews that user wrote, newest first, five per page, with the recipe name and image for each.

The response includes `total`, `page`, and `pageCount`. Out-of-range pages are clamped to the last page.

`PUT /api/profile` updates the signed-in user's description.

The user comes from the session, never from the URL, so nobody can edit another person's profile.

Request body:

```json
{
  "bio": "Weeknight cook. Love spicy food."
}
```

The description is plain text of at most 500 characters. An empty string clears it. The display name is changed in Settings.

---

## Sending Email (Sign-up and Password Reset)

Sign-up confirmation and password change links are sent by email. The server picks the provider from its environment variables:

- **Gmail (simplest):** set `GMAIL_USER` to a dedicated Gmail address and `GMAIL_APP_PASSWORD` to a 16-character [App Password](https://myaccount.google.com/apppasswords) (requires 2-Step Verification). Mail is sent through `smtp.gmail.com` and can reach any recipient.
- **Resend:** set `RESEND_API_KEY` and `EMAIL_FROM`. The test sender `onboarding@resend.dev` only delivers to the email address of the Resend account owner, so verify your own domain in Resend to email other people.

If both are set, Gmail is used. Add the variables in Vercel under Settings > Environment Variables (Production) and redeploy for them to take effect. Never commit these values.

## Deployment (Vercel)

The frontend is served as static files from `packages/client/dist`, and the Express API runs as a single Vercel serverless function (`api/index.js`) that Vercel reaches through the `/api/*` rewrite in `vercel.json`.

### Environment Variables

Set these environment variables in Vercel under Settings → Environment Variables → Production, then redeploy.

| Variable                | Value                                                           |
| ----------------------- | --------------------------------------------------------------- |
| `MONGO_URI`             | MongoDB Atlas connection string, including the database name    |
| `SESSION_SECRET`        | Random secret, at least 32 bytes                                |
| `APP_ORIGIN`            | Exact production URL, for example `https://your-app.vercel.app` |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob read-write token (enables recipe photo uploads)     |
| `GOOGLE_CLIENT_ID`      | Optional. Google OAuth client ID (enables Google login)         |
| `GOOGLE_CLIENT_SECRET`  | Optional. Google OAuth client secret                            |

In MongoDB Atlas, open Network Access and allow `0.0.0.0/0`, because Vercel uses changing IP addresses.

Leave Root Directory empty in the Vercel project settings so the repository root is used.

---

## Recipe Photo Uploads (Vercel Blob)

Photos for new recipes are uploaded from the browser straight to Vercel Blob.

The Express API never receives the image bytes, which avoids the 4.5 MB request limit on Vercel functions.

The recipe stores only the resulting `https://` image URL in its Image field, so existing recipes and `POST /api/recipes` are unchanged.

### How It Works

1. The user picks an image in the "Add a recipe" dialog (JPEG, PNG, WebP or GIF, up to 5 MB). The file is not uploaded until they click Save.
2. The client calls `upload()` from `@vercel/blob/client`, which first asks `POST /api/upload-image` for a short-lived upload token.
3. That route requires a signed-in user and issues a token limited to those image types, the 5 MB size cap, and a random filename suffix.
4. The browser uploads the file directly to Blob, then sends the returned URL to `POST /api/recipes`.

### Setup

1. In the Vercel dashboard, open Storage, create a Blob store with Public access, and connect it to this project.
2. Tick "Add a read-write token env var" to this connection and enable the Development environment too.
3. If only `VERCEL_OIDC_TOKEN` appears, the token checkbox was not selected. Use the store's Projects tab → Update Project Connection to add it.
4. Copy `BLOB_READ_WRITE_TOKEN` into the root `.env` for local use (`npx vercel env pull .env.local` shows it) and restart the server, because `.env` is only read at startup.
5. Production gets the variable from Vercel automatically; redeploy after connecting the store.

`@vercel/blob` must be installed in both the root `package.json` (server) and `packages/client/package.json` (client).

Run `npm install` and `npm --prefix packages/client install` to install dependencies.

The Content-Security-Policy in `packages/server/src/config/serverSetup.js` allows `blob:` images (for the local preview) and connections to `vercel.com` and `*.vercel-storage.com` (for the upload itself).

Do not use the Vercel OIDC token for this: `handleUpload` requires a read-write token.

---

## Rebuilding the API Bundle

`api/index.js` is a generated file. Vercel cannot run the server's TypeScript files directly, so `npm run build:api` bundles `vercel/entry.js` and the server code into plain JavaScript.

The generated file is committed to the repository.

After changing anything in `packages/server`, `packages/shared`, or `vercel/`, run:

```bash
npm run build:api
git add api/index.js
```

Client-only changes do not need this step.

A pre-commit hook in `.githooks/` does it automatically when server files are part of a commit. It is enabled by `npm install`, or manually with:

```bash
git config core.hooksPath .githooks
```

---

## Code Style

This project follows the [Google JavaScript Style Guide](https://google.github.io/styleguide/jsguide.html).

Code style is enforced automatically via ESLint and Prettier.
