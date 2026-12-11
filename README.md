# RecipeMe

[![CI](https://github.com/seal-team-5/csc-3100-project/actions/workflows/ci-testing.yml/badge.svg?branch=main)](https://github.com/seal-team-5/csc-3100-project/actions/workflows/ci-testing.yml)

RecipeMe turns a person's meal constraints into recipe ideas they can actually cook, with a grocery list built from the recipes they are making.

Seal Team 5: Aidan, Ammara, Chloe, Jacob, Sahar.

## Links

| What                               | Link                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend (deployed)                | [https://recipe-me-one.vercel.app/](https://recipe-me-one.vercel.app/)                                                                                                                                                                                                                                                                                            |
| Backend API (deployed)             | [https://recipe-me-one.vercel.app/api/](https://recipe-me-one.vercel.app/api/recipes?view=summary)                                                                                                                                                                                                                                                                |
| Technical specification (current)  | [UPDATED VERSION: RecipeMe Technical Specification](https://docs.google.com/document/d/1DRptVOUUmUf0mAtlUBaFLrLPvavOb39Z3QFGFTC38wI/edit)                                                                                                                                                                                                                         |
| Technical specification (original) | [RecipeMe Technical Specification Draft](https://docs.google.com/document/d/1pdIhC4JA-qxDZK-3LEjxrh3H4m4STZ7NmyCCVDjdrKY/edit?tab=t.0)                                                                                                                                                                                                                            |
| Acceptance criteria                | [RecipeMe Acceptance Criteria Spec](https://docs.google.com/document/d/19a7mDKGOceGNsv50r3KpevgfEMk_5tmM47MFcdxRkFA/edit)                                                                                                                                                                                                                                         |
| Storyboards                        | [View Storyboards](https://docs.google.com/presentation/d/1b7oeCzfKdJEQcCVTSTVfzaZrkeR57z2XwsTsLqYWcfw/edit?usp=sharing)                                                                                                                                                                                                                                          |
| UI prototype (Figma)               | [Storyboard-1](https://www.figma.com/design/bt7AqE4yvD7TB9anCqOMdd/Storyboard-1?node-id=0-1&t=mrxUZdsHRtguJ98J-1)                                                                                                                                                                                                                                                 |
| CI runs                            | [GitHub Actions](https://github.com/seal-team-5/csc-3100-project/actions/workflows/ci-testing.yml)                                                                                                                                                                                                                                                                |
| Issues                             | [GitHub Issues](https://github.com/seal-team-5/csc-3100-project/issues?q=is%3Aissue)                                                                                                                                                                                                                                                                              |
| Sprint Boards                      | [Sprint 1](https://github.com/orgs/seal-team-5/projects/1) [Sprint 2](https://github.com/orgs/seal-team-5/projects/2) [Sprint 3](https://github.com/orgs/seal-team-5/projects/3) [Sprint 4](https://github.com/orgs/seal-team-5/projects/4) [Sprint 5](https://github.com/orgs/seal-team-5/projects/5) [Sprint 6](https://github.com/orgs/seal-team-5/projects/8) |

The frontend and the API are deployed together on Vercel: the frontend is served from the site root and the API from `/api` on the same domain.

## Features

- **Recipe finder.** Pick preferences from filter groups (dietary restrictions, allergies, pregnancy, cuisine and region, main ingredient, meal and dish type, taste, cooking method, appliances, occasion and season). RecipeMe suggests an exact match, or the closest match with the unmet preferences listed. Allergy exclusions are never relaxed.
- **Recipe grid.** Search recipes by name or filter, sorted by average rating, with pagination.
- **Grocery list.** Ingredients of every recipe marked in progress, shown per recipe or combined into one list, with checkboxes.
- **Favorites, ratings and reviews.** Save recipes, rate them 1 to 5 stars and write a review. Submitting again updates your review.
- **History.** Suggestions you were given (newest 100) and recipes you marked in progress or completed.
- **Create recipes.** Signed-in users can share their own recipes, with an optional photo.
- **Public profiles.** Display name, description, favorites, created recipes and reviews.
- **Accounts.** Sign-up with email confirmation, password login, optional Google sign-in, and password change by email link.
- **Settings.** Username, saved filter preferences (selected automatically on the home page) and notification emails.

Not implemented (see Future goals in the technical specification): nearby stores, online grocery carts, budget, time, skill, serving-size and pot-count filters, and weekly summary emails.

## Tech Stack

| Layer         | Choice                                                                      |
| ------------- | --------------------------------------------------------------------------- |
| Frontend      | React 19 + TypeScript, built with Vite, React Router                        |
| Backend       | Express 5 (JavaScript) with Mongoose models in TypeScript                   |
| Database      | MongoDB Atlas (`users`, `recipes`, `sessions` collections)                  |
| Hosting       | Vercel (static frontend + one serverless function for the API), Vercel Blob |
| Email         | Gmail (App Password) or Resend                                              |
| Tests         | Node test runner, Jest, Playwright, axe-core, mongodb-memory-server         |
| CI            | GitHub Actions                                                              |
| Lint / format | ESLint (Google style), Oxlint, Prettier, EditorConfig                       |

## Project Structure

```text
.
├── packages/
│   ├── client/                 React frontend (Vite)
│   │   └── src/
│   │       ├── pages/          One component per page (Home, History, Profile, ...)
│   │       ├── components/     Shared UI (recipe cards, dialogs, pagination, ...)
│   │       └── lib/            Client logic with unit tests (grocery combining, recipe matching)
│   ├── server/                 Express API
│   │   ├── src/
│   │   │   ├── app.js          Builds the app and registers each route module
│   │   │   ├── index.js        Local/server entry point (reads .env, connects to MongoDB)
│   │   │   ├── config/         Security headers, sessions, rate limits, static files
│   │   │   ├── routes/         One file per feature (auth, recipes, reviews, profiles, ...)
│   │   │   ├── models/         Mongoose schemas (User, Recipe)
│   │   │   ├── services/       Email sending
│   │   │   └── utils/          Validation, public JSON shapes, password hashing
│   │   ├── scripts/            seed.ts (import recipes), demo.js (API without a database)
│   │   └── tests/              unit/, integration/, ta7/ (Jest), helpers/
│   └── shared/                 Filter logic used by both client and server
├── e2e/                        Playwright end-to-end tests and their test server
├── api/index.js                Generated Vercel bundle of the API (do not edit)
├── vercel/entry.js             Source for api/index.js
└── .github/workflows/          CI workflow
```

## Development Setup

### Prerequisites

- Node.js 22.18 or newer (CI uses Node 22) and npm
- A MongoDB database: a local MongoDB server, or a MongoDB Atlas cluster
- Git

### 1. Install dependencies

From the project root:

```bash
npm install
npm --prefix packages/client install
```

`npm install` also enables the pre-commit hook in `.githooks/` (see [Rebuilding the API Bundle](#rebuilding-the-api-bundle)).

### 2. Create `.env`

Copy the example file and fill in the values:

```bash
cp .env.example .env
```

Generate a session secret with:

```bash
node -p "require('crypto').randomBytes(32).toString('hex')"
```

| Variable                           | Required | Description                                                                                         |
| ---------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `MONGO_URI` (or `MONGODB_URL`)     | Yes      | MongoDB connection string including the database name. A URL without a database name uses `test`.   |
| `SESSION_SECRET`                   | Yes      | Random secret, at least 32 bytes.                                                                   |
| `PORT`                             | No       | API port. Defaults to `3000`.                                                                       |
| `APP_ORIGIN`                       | No       | Browser URL of the app. Defaults to `http://127.0.0.1:5173` in development. Required in production. |
| `NODE_ENV`                         | No       | `development` locally, `production` when deployed.                                                  |
| `GOOGLE_CLIENT_ID`                 | No       | Enables Google sign-in. See [Google Login](#google-login-optional).                                 |
| `GOOGLE_CLIENT_SECRET`             | No       | Enables Google sign-in.                                                                             |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | No       | Sends email through Gmail. See [Sending Email](#sending-email).                                     |
| `RESEND_API_KEY`, `EMAIL_FROM`     | No       | Sends email through Resend.                                                                         |
| `BLOB_READ_WRITE_TOKEN`            | No       | Enables recipe photo uploads. See [Recipe Photo Uploads](#recipe-photo-uploads-vercel-blob).        |

Never commit `.env`. It is listed in `.gitignore`.

### 3. Load recipes (empty database only)

The app reads recipes only from MongoDB; there is no sample data fallback. For an empty database, import real recipes from TheMealDB:

```bash
npx tsx packages/server/scripts/seed.ts
```

This writes to the configured database, so skip it if your recipes are already loaded.

### 4. Run the app

Start the API in one terminal:

```bash
npm run dev:server
```

Start the frontend in a second terminal:

```bash
npm run dev:client
```

Open `http://127.0.0.1:5173` (use `127.0.0.1`, not `localhost`, so the session cookie and Google sign-in work).

Vite forwards `/api` requests to the API on port 3000. If you change `PORT`, update the proxy target in `packages/client/vite.config.ts`.

To try the API without any database, `npm run dev:demo` starts it with in-memory users. Data disappears when it stops.

### Run a production build locally

```bash
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

Open `http://localhost:3000`. The API serves the built frontend from `packages/client/dist`.

## Testing

| Command                                | What it runs                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm test`                             | Fast unit tests (server routes with mocked models, shared filters, client logic). No database needed.         |
| `npm run test:coverage`                | Unit + HTTP integration tests against a temporary in-memory MongoDB, with coverage. **This is what CI runs.** |
| `npm run test:integration`             | Integration tests only, against a temporary in-memory MongoDB.                                                |
| `npm run test:jest`                    | Jest database tests (`packages/server/tests/ta7`).                                                            |
| `npm run test:browser`                 | Playwright end-to-end tests in Chromium, Firefox and WebKit, with axe accessibility scans.                    |
| `npm run test:browser:coverage`        | Same as above against an instrumented build, collecting frontend coverage.                                    |
| `npm run test:coverage:browser-report` | Builds the HTML frontend coverage report after `test:browser:coverage`.                                       |
| `npm run test:all`                     | `test:coverage`, `test:jest` and `test:browser:coverage` in sequence.                                         |
| `npm run test:recipes`                 | Read-only check of the recipes API against the MongoDB in your `.env`.                                        |
| `npm run test:reviews:db`              | Review persistence check against the MongoDB in your `.env`. Creates and removes its own test collections.    |
| `npm run test:preview -- <https-url>`  | Smoke test of the main pages of a deployed Vercel URL.                                                        |

Before running browser tests the first time, install the browsers:

```bash
npx playwright install --with-deps chromium firefox webkit
```

The in-memory MongoDB (`mongodb-memory-server`) downloads a MongoDB binary on its first run, so the first test run needs internet access.

The browser tests start their own server on `http://127.0.0.1:38080` with a temporary database, so they never touch your `.env` database.

### Test reports and coverage

| Report                               | Location                                                                |
| ------------------------------------ | ----------------------------------------------------------------------- |
| Backend and shared coverage (LCOV)   | `test-results/node/lcov.info`                                           |
| Backend test results (JUnit)         | `test-results/node/results.xml`                                         |
| Playwright HTML report               | `playwright-report/index.html` (open with `npx playwright show-report`) |
| Frontend coverage from browser tests | `test-results/browser-coverage/`                                        |

The coverage summary table is also printed at the end of `npm run test:coverage`. In CI, the same reports are uploaded as the `node-tests-and-coverage` and `browser-tests-and-coverage` artifacts of each workflow run.

## Code Style

This project follows the [Google JavaScript Style Guide](https://google.github.io/styleguide/jsguide.html), enforced by:

- **ESLint** (`eslint.config.js`): JavaScript and TypeScript rules for the whole repository.
- **Oxlint** (`packages/client/.oxlintrc.json`): extra React rules for the frontend.
- **Prettier** (`.prettierrc`, `.prettierignore`): formatting. `api/index.js` is generated and ignored.
- **EditorConfig** (`.editorconfig`): line endings, indentation and final newlines in your editor.

| Command                                 | Purpose                                     |
| --------------------------------------- | ------------------------------------------- |
| `npm run lint`                          | ESLint and Prettier check (fails on issues) |
| `npm --prefix packages/client run lint` | Oxlint for the frontend                     |
| `npm run format`                        | Rewrite all files with Prettier             |

CI fails if ESLint, Oxlint or the Prettier check fails, so run `npm run format` and `npm run lint` before pushing. In VS Code, install the ESLint and Prettier extensions and turn on Format on Save.

## Continuous Integration

The workflow in `.github/workflows/ci-testing.yml` runs on every push and pull request to `main`. The badge at the top of this README shows the result of the latest run on `main`.

**`test-and-build` job**

1. Installs dependencies with `npm ci` (root and client).
2. Runs ESLint, Oxlint and the Prettier check.
3. Builds the client.
4. Rebuilds `api/index.js` and fails if it differs from the committed file.
5. Runs `npm run test:coverage` (all backend unit and integration tests, with coverage).
6. Runs `test:recipes` and `test:reviews:db` against a real MongoDB 8 service container.
7. Runs the Jest tests.
8. Uploads test results and coverage.

**`browser` job**

Installs Chromium, Firefox and WebKit, runs the Playwright tests against an instrumented build, and uploads the Playwright report and frontend coverage.

**`deploy` job**

Runs only for pushes to `main`, and only after `test-and-build` and `browser` both pass. It pulls the production settings from Vercel, builds with the Vercel CLI, and deploys the prebuilt output to production (see [Deployment](#deployment-vercel)).

To see why a run failed, open the run under the repository's **Actions** tab and expand the failing step. Download the artifacts from the bottom of the run page for full reports.

To add a required check before merging, go to **Settings → Branches → Branch protection rules** for `main` and require the `test-and-build` and `browser` checks.

## Deployment (Vercel)

The app is deployed on Vercel by GitHub Actions, only after the tests pass:

- **Frontend:** [https://recipe-me-one.vercel.app/](https://recipe-me-one.vercel.app/), served as static files from `packages/client/dist`.
- **Backend API:** [https://recipe-me-one.vercel.app/api/](https://recipe-me-one.vercel.app/api/recipes?view=summary), the Express app running as one Vercel serverless function (`api/index.js`), reached through the `/api/*` rewrite in `vercel.json`.

Every push to `main` runs the `test-and-build` and `browser` jobs. When both pass, the `deploy` job in `.github/workflows/ci-testing.yml` builds the project with the Vercel CLI and deploys it to production. If either test job fails, `deploy` is skipped and the live site does not change. Vercel's own automatic Git deployments are turned off (`git.deploymentEnabled` is `false` in `vercel.json`), so pull requests do not get automatic previews. The build steps are defined in `vercel.json` (`npm ci` for root and client, then `npm run build`).

The `deploy` job needs these secrets in GitHub (**Settings → Secrets and variables → Actions**):

| Secret              | Value                                                                        |
| ------------------- | ---------------------------------------------------------------------------- |
| `VERCEL_TOKEN`      | A Vercel access token, created at vercel.com/account/tokens                  |
| `VERCEL_ORG_ID`     | The `orgId` from `.vercel/project.json` (run `npx vercel link` to create it) |
| `VERCEL_PROJECT_ID` | The `projectId` from `.vercel/project.json`                                  |

To check a deployment, run `npm run test:preview -- https://<deployment-url>`.

### Vercel environment variables

Set these in Vercel under **Settings → Environment Variables → Production**, then redeploy.

| Variable                                                             | Value                                                                |
| -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `MONGO_URI`                                                          | MongoDB Atlas connection string, including the database name         |
| `SESSION_SECRET`                                                     | Random secret, at least 32 bytes                                     |
| `APP_ORIGIN`                                                         | Exact production URL, for example `https://recipe-me-one.vercel.app` |
| `BLOB_READ_WRITE_TOKEN`                                              | Vercel Blob read-write token (enables recipe photo uploads)          |
| `GOOGLE_CLIENT_ID`                                                   | Optional. Google OAuth client ID (enables Google login)              |
| `GOOGLE_CLIENT_SECRET`                                               | Optional. Google OAuth client secret                                 |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` or `RESEND_API_KEY`, `EMAIL_FROM` | Email provider (see [Sending Email](#sending-email))                 |

In MongoDB Atlas, open **Network Access** and allow `0.0.0.0/0`, because Vercel uses changing IP addresses.

Leave **Root Directory** empty in the Vercel project settings so the repository root is used.

### Rebuilding the API Bundle

`api/index.js` is a generated file. Vercel cannot run the server's TypeScript files directly, so `npm run build:api` bundles `vercel/entry.js` and the server code into plain JavaScript. The generated file is committed, and CI fails if it is out of date.

After changing anything in `packages/server`, `packages/shared` or `vercel/`, run:

```bash
npm run build:api
git add api/index.js
```

The pre-commit hook in `.githooks/` does this automatically when server files are part of a commit. It is enabled by `npm install`, or manually with:

```bash
git config core.hooksPath .githooks
```

Client-only changes do not need this step.

---

## API Reference

All endpoints are under `/api` and use JSON. Endpoints marked "signed in" return `401` without a session.

| Method | Path                                            | Auth      | Description                                                  |
| ------ | ----------------------------------------------- | --------- | ------------------------------------------------------------ |
| GET    | `/api/recipes?view=summary`                     | Public    | Recipe cards with rating summaries, plus all filter groups   |
| GET    | `/api/recipes`                                  | Public    | All recipes with ingredients and instructions                |
| GET    | `/api/recipes/:id`                              | Public    | One recipe                                                   |
| POST   | `/api/recipes`                                  | Signed in | Create a recipe                                              |
| GET    | `/api/recipes/:id/reviews`                      | Public    | A recipe's reviews and average rating                        |
| PUT    | `/api/recipes/:id/reviews`                      | Signed in | Create or update your review                                 |
| POST   | `/api/upload-image`                             | Signed in | Upload token for a recipe photo (Vercel Blob)                |
| GET    | `/api/user`                                     | Signed in | Your account data and favorite recipe IDs                    |
| POST   | `/api/favorites`                                | Signed in | Add or remove a favorite                                     |
| GET    | `/api/recipe-history`                           | Signed in | Suggestions you were given (newest 100)                      |
| POST   | `/api/recipe-history`                           | Signed in | Record a suggestion                                          |
| GET    | `/api/recipe-progress`                          | Signed in | Recipes in progress or completed                             |
| POST   | `/api/recipe-progress`                          | Signed in | Mark a recipe in progress or completed                       |
| DELETE | `/api/recipe-progress/:recipeId`                | Signed in | Remove a recipe from progress                                |
| GET    | `/api/settings`                                 | Signed in | Your settings                                                |
| PUT    | `/api/settings`                                 | Signed in | Update username, saved filters and notifications             |
| GET    | `/api/profiles/:id`                             | Public    | A public profile                                             |
| GET    | `/api/profiles/:id/reviews?page=1`              | Public    | Reviews written by a user, five per page                     |
| PUT    | `/api/profile`                                  | Signed in | Update your profile description                              |
| POST   | `/api/auth/register`                            | Public    | Start sign-up: emails a confirmation link                    |
| POST   | `/api/auth/verify-email`                        | Public    | Finish sign-up: confirm the email link and choose a password |
| POST   | `/api/auth/login`                               | Public    | Log in with email and password                               |
| GET    | `/api/auth/me`                                  | Signed in | The signed-in user                                           |
| POST   | `/api/auth/logout`                              | Public    | Log out                                                      |
| POST   | `/api/auth/request-password-change`             | Signed in | Email a password change link                                 |
| POST   | `/api/auth/reset-password`                      | Public    | Set a new password with an emailed token                     |
| GET    | `/api/auth/google`, `/api/auth/google/callback` | Public    | Google sign-in                                               |

### Favorites

`POST /api/favorites` takes a MongoDB recipe ID:

```json
{
  "recipeId": "..."
}
```

If the recipe is already saved, it is removed; otherwise it is added. The response is the updated favorites array. Favorites are stored on the user document as recipe IDs and shown on the user's profile page.

### Profiles

Every user has a profile page at `/profile/<user id>`. `/profile` (and the old `/favorites` URL) redirect a signed-in user to their own profile.

Profiles are public: anyone with the link can view one. Only the username, description, member-since date, favorite recipes, created recipes and reviews are exposed. Email addresses are never exposed. `isOwn` is true when the viewer is signed in as the profile owner.

`GET /api/profiles/:id/reviews` returns `total`, `page` and `pageCount`. Out-of-range pages are clamped to the last page.

`PUT /api/profile` updates the signed-in user's description. The user comes from the session, never from the URL, so nobody can edit another person's profile:

```json
{
  "bio": "Weeknight cook. Love spicy food."
}
```

The description is plain text of at most 500 characters. An empty string clears it. The display name is changed in Settings.

---

## Google Login (Optional)

The login page has a "Continue with Google" link. It uses a server-side OAuth flow, so no Google script is loaded in the browser and the Content-Security-Policy is unchanged. If the two Google variables are not set, the link sends the user back to the login page with a "not set up" message.

### Google OAuth Setup

1. In Google Cloud Console, create a project and configure the OAuth consent screen (audience: External).
2. While the app is in Testing, add every account that should sign in under Test users.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
4. Choose the type **Web application**.
5. Leave Authorized JavaScript origins empty.
6. Under Authorized redirect URIs, add `<APP_ORIGIN>/api/auth/google/callback` for each environment, for example:

```text
http://127.0.0.1:5173/api/auth/google/callback
https://recipe-me-one.vercel.app/api/auth/google/callback
```

Copy the client ID and secret into `.env` (and into Vercel), then restart the server:

```env
GOOGLE_CLIENT_ID=<client-id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<client-secret>
```

The redirect URI must match `APP_ORIGIN` exactly, including `http` vs `https`.

### How Google Login Works

`GET /api/auth/google` redirects to Google (with PKCE, state and nonce, stored in a short-lived signed cookie). Google redirects back to `GET /api/auth/google/callback`, where the server exchanges the code for an ID token, checks it, and signs the user in with the normal session cookie.

A user is matched by Google ID; otherwise a new account without a password is created. If an account with the same email already exists, Google sign-in is refused and the user is asked to log in with their password, so accounts are never linked automatically.

## Sending Email

Sign-up confirmation, password change links and grocery notifications are sent by email. The server picks the provider from its environment variables:

- **Gmail (simplest):** set `GMAIL_USER` to a dedicated Gmail address and `GMAIL_APP_PASSWORD` to a 16-character [App Password](https://myaccount.google.com/apppasswords) (requires 2-Step Verification). Mail is sent through `smtp.gmail.com` and can reach any recipient.
- **Resend:** set `RESEND_API_KEY` and `EMAIL_FROM`. The test sender `onboarding@resend.dev` only delivers to the Resend account owner's address, so verify your own domain in Resend to email other people.

If both are set, Gmail is used. Add the variables in Vercel under Settings → Environment Variables (Production) and redeploy. Never commit these values.

## Recipe Photo Uploads (Vercel Blob)

Photos for new recipes are uploaded from the browser straight to Vercel Blob. The Express API never receives the image bytes, which avoids the 4.5 MB request limit on Vercel functions. The recipe stores only the resulting `https://` image URL.

### How It Works

1. The user picks an image in the "Add a recipe" dialog (JPEG, PNG, WebP or GIF, up to 5 MB). The file is not uploaded until they click Save.
2. The client calls `upload()` from `@vercel/blob/client`, which first asks `POST /api/upload-image` for a short-lived upload token.
3. That route requires a signed-in user and issues a token limited to those image types, the 5 MB size cap, and a random filename suffix.
4. The browser uploads the file directly to Blob, then sends the returned URL to `POST /api/recipes`.

### Setup

1. In the Vercel dashboard, open **Storage**, create a Blob store with Public access, and connect it to this project.
2. Tick "Add a read-write token env var" for this connection and enable the Development environment too.
3. If only `VERCEL_OIDC_TOKEN` appears, the token checkbox was not selected. Use the store's **Projects** tab → **Update Project Connection** to add it.
4. Copy `BLOB_READ_WRITE_TOKEN` into the root `.env` for local use (`npx vercel env pull .env.local` shows it) and restart the server, because `.env` is only read at startup.
5. Production gets the variable from Vercel automatically; redeploy after connecting the store.

`@vercel/blob` is installed in both the root `package.json` (server) and `packages/client/package.json` (client). Do not use the Vercel OIDC token for this: `handleUpload` requires a read-write token.

The Content-Security-Policy in `packages/server/src/config/serverSetup.js` allows `blob:` images (for the local preview) and connections to `vercel.com` and `*.vercel-storage.com` (for the upload itself).
