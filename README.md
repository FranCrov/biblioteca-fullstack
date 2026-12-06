# EntrePáginas

EntrePáginas is a web application for browsing and managing a book catalog. Visitors can search active books and view their details without an account. Signed-in readers can keep a private favorites list. Administrators can create, edit, archive, restore, and permanently delete books; permanent deletion requires archiving first.

Optional integrations provide Google and GitHub sign-in, cover uploads, and an AI-assisted catalog chat. The core catalog does not require these integrations. This README explains local setup, configuration, verification, and deployment; the oral defense material lives in a separate guide.

The `Book` entity stores a title, author, genre, and ISBN (strings), publication year (number), availability (boolean), and date added (date).

- [GitHub repository](https://github.com/FranCrov/biblioteca-fullstack)
- [Frontend on Render](https://biblioteca-fullstack-1.onrender.com)
- [Backend on Render](https://biblioteca-fullstack-z28i.onrender.com) ([health check](https://biblioteca-fullstack-z28i.onrender.com/health))
- [Academic roadmap and acceptance checks](odd/tasks/academic-finish.md)
- [Oral defense guide](odd/tasks/step-21-defense-guide.md)

## Contents

- [Contributor and model ownership](#contributor-and-model-ownership)
- [Stack and architecture](#stack-and-architecture)
- [Local Windows demo](#run-the-local-demo-on-windows)
- [Separate service setup](#run-the-services-separately)
- [Environment variables](#environment-variables)
- [Verification and acceptance](#verification-and-acceptance)
- [API reference](#api-endpoints)
- [Render deployment](#render-deployment)

## Contributor and model ownership

| Contributor | Model | Responsibility |
| --- | --- | --- |
| [Franco Crovetto](https://github.com/FranCrov) | `Book` | Backend REST API and frontend catalog and administration |

This is an individual submission. User and session records support authentication and are not counted as domain models.

## Stack and architecture

The application separates the browser interface, HTTP API, and persistent storage:

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS | Catalog, favorites, authentication forms, and administration interface |
| Navigation and client data | React Router, Redux Toolkit and RTK Query | Routes, API requests, and cached server data |
| Forms and validation | React Hook Form and Zod | Form state and input validation |
| Backend | Node.js, Express, TypeScript and Zod | REST API, server validation, and access checks |
| Persistence | MongoDB and Mongoose | Books, private favorites, and authentication records |
| Authentication | Better Auth | Email/password sign-in, optional OAuth, and cookie sessions |
| Optional services | Supabase Storage and Groq | Book cover storage and catalog chat |
| Verification | Vitest, Testing Library, Supertest, TypeScript and Oxlint | Automated tests, type checks, and linting |

Browser requests reach the API under `/api/*`. The backend checks sessions and administrator permissions before protected operations and validates input before persistence. Vite proxies local requests; the Render frontend uses a rewrite to preserve the browser-facing origin.

| Directory | Contents |
| --- | --- |
| `frontend/src/` | Pages, reusable components, routes, and client data access |
| `backend/src/` | API routes, authentication, validation, and persistence code |
| `backend/tests/` | Backend tests, including opt-in integration checks |
| `scripts/` | Windows demo launcher and launcher tests |
| `odd/tasks/` | Implementation records, service setup guides, and academic acceptance evidence |

## Run the local demo on Windows

The home page opens with sign-in. Select **Continue as a guest** to browse the public catalog at `/catalog` without an account. The catalog chat still requires sign-in, and book management still requires the `admin` role.

From the repository root on Windows, run **`npm run dev`**, then open **<http://127.0.0.1:5173>** when the launcher prints the URL. One terminal runs the seed, API and Vite; there is no root install or `.env` setup.

To test role changes and session revocation, stop the regular app and run `npm run dev -- --admin-demo`. This mode uses a separate local MongoDB replica on port `27029`, with its own database and volume. It preserves role changes across restarts and never modifies the regular demo's database.

Sign in as an administrator and open **User sessions** (`/admin/sesiones`). Select an account to grant or remove administrator access or revoke one active session. An actual role change signs the selected account out of existing sessions.

All administrators have the same permissions. The server refuses a change that would leave no administrator able to sign in again. These actions require a MongoDB deployment that supports transactions; the regular demo can still list users and sessions.

Better Auth Dash keeps its monitoring endpoints; access changes run only through EntrePáginas, and unlinking sign-in methods is disabled.

### First run

You need Git, Node.js 22.13+ on the 22.x line or Node.js 24+, npm, and running Docker Desktop with Linux containers. The Docker CLI must be on `PATH`, and the Desktop Linux engine must already have the `mongo:8.0` image. The launcher never pulls images or installs packages.

Clone the repository and open a terminal in its root directory:

```powershell
git clone https://github.com/FranCrov/biblioteca-fullstack.git
cd biblioteca-fullstack
```

Start Docker Desktop in Linux-container mode. Download the required image once into the same Desktop Linux engine used by the launcher:

```powershell
docker --host npipe:////./pipe/dockerDesktopLinuxEngine pull mongo:8.0
```

The image download needs an internet connection and disk space. The launcher itself never downloads it. Install the locked app dependencies from the root (use `npm.cmd` if PowerShell blocks `npm.ps1`):

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd run dev
```

On later runs, only the last command is needed. To see usage without starting anything, run `npm.cmd run dev -- --help`.

### Test accounts

| Role | Email | Public demo password |
| --- | --- | --- |
| Administrator | `admin@biblioteca.test` | `BibliotecaDemo-Admin!` |
| Reader | `user@biblioteca.test` | `BibliotecaDemo-User!` |

These are **public, local-only fixtures**, not production credentials. For a deployed review, provide dedicated test accounts privately. Do not forward or share the local ports. The seed checks both existing accounts before creating a missing one; a password or role conflict stops startup rather than overwriting an account. It does not seed books.

### Stop and return

Press **Ctrl+C** in the launcher terminal to stop its API and UI. MongoDB is left running. The next launch generates a new signing secret, so sign in again if needed.

| Database setup | What happens to data |
| --- | --- |
| Existing `biblioteca-demo` | Reused only if it matches the running, auto-removing `mongo:8.0` demo with both data directories on tmpfs. **Stopping that container or restarting Docker loses its data.** The launcher does not stop or migrate it. |
| No existing demo | Creates `biblioteca-demo-local` and a labeled local volume, `biblioteca-demo-data`. Books and accounts survive an app or container restart as long as the volume is retained. Returning runs reuse the checked resources. |

The regular demo uses database `biblioteca_demo` on `127.0.0.1:27028`. Both demos run the API on `127.0.0.1:3000` and Vite on `127.0.0.1:5173`. They use the local Desktop Linux named pipe, not Atlas, another Docker context, GitHub OAuth or hosted auth services.

**If startup refuses:** check that Docker Desktop is running, the image is cached, and `DOCKER_HOST` is unset. An occupied app port may mean the demo is already open. Stop only a process you recognize. An unexpected container, mount, volume attachment or port mapping is a conflict, not a request to delete data; the launcher will not repair or remove it.

## Run the services separately

1. Use the Node.js version listed above and start a local MongoDB instance. Install dependencies with `npm ci` in `backend/` and `frontend/`.
2. Copy `backend/.env.example` to `backend/.env`. Set `MONGODB_URI` to your database (for example, `mongodb://127.0.0.1:27017/biblioteca`) and set `BETTER_AUTH_SECRET` to a private, random value. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep `PORT=3000` for the Vite proxy and set `BETTER_AUTH_URL=http://localhost:5173`.
3. To create the two review accounts in this database, set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `USER_EMAIL`, and `USER_PASSWORD` in `backend/.env`, then run `npm run seed` from `backend/`. This step is optional if the accounts already exist or you only need to browse.
4. Run `npm run dev` from `backend/`, and `npm run dev` from `frontend/` in a second terminal. Open <http://localhost:5173>. The frontend needs no environment variables. To test OAuth locally, use separate development credentials and register `http://localhost:5173/api/auth/callback/github` for GitHub or `http://localhost:5173/api/auth/callback/google` for Google.

Never commit `backend/.env`, database credentials, signing secrets, or OAuth secrets. See [Verification and acceptance](#verification-and-acceptance) for the complete local checks.

### Environment variables

The frontend requires no environment variables. For separate services, start from [`backend/.env.example`](backend/.env.example); keep actual values in the backend environment only.

| Backend variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Required connection string for application data and authentication. |
| `BETTER_AUTH_SECRET` | Required private signing secret. Generate a unique random value for each environment. |
| `BETTER_AUTH_URL` | Browser-facing app origin; defaults to `http://localhost:5173`. Set it explicitly to the frontend URL in production. |
| `PORT`, `NODE_ENV` | Backend port and runtime mode. Defaults are `3000` and `development`; use `production` on Render. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `USER_EMAIL`, `USER_PASSWORD` | Required only when running the review-account seed with a separate database. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional OAuth credentials; set both values for each provider you enable. See the callback URLs below. |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Optional project URL and server-only key for uploading book covers to Supabase Storage. MongoDB stores the cover URL, not image bytes. |
| `GROQ_API_KEY` | Optional server-only key for the catalog chat. Use a verified free account. |

### Optional integration setup

- **OAuth**: configure both credentials for each provider and register the callback URLs in the local setup or [Hosted OAuth](#hosted-oauth) section. Email/password authentication does not require OAuth credentials.
- **Cover uploads**: follow the [cover storage setup guide](odd/tasks/step-19-storage-setup.md). The application expects a public bucket named `book-covers`, a 2 MiB object limit, and PNG/JPEG images. Keep upload and delete access server-only. Without storage configuration, use the catalog without uploading covers.
- **Catalog chat**: configure `GROQ_API_KEY` on the backend and follow the [chat constraints](#catalog-chat-step-20). Without it, chat requests return `503`; the catalog remains available.

## Verification and acceptance

Run these commands from the repository root after installing both applications' dependencies:

```powershell
npm.cmd --prefix backend run verify
npm.cmd --prefix frontend run verify
node --test scripts/dev.test.mjs scripts/dev.isolation.test.mjs
npm.cmd run dev -- --help
```

Each application verification runs tests, type checking, linting, and a production build. The launcher tests check demo startup contracts without replacing a real database or browser test. Some backend integration tests are opt-in and may be skipped without their required isolated environment; inspect the test summary rather than treating a successful exit as proof that every integration ran.

For a manual local evaluation:

1. Start the demo, choose **Continue as a guest**, and inspect the catalog. Open a book if one exists. The seed creates accounts, not sample books; an empty catalog is valid on first startup.
2. Sign in with the administrator fixture and create a synthetic book. Check its validation, public detail, and availability.
3. Sign in as the reader, save that book with its heart control, and verify it appears in the private favorites list.
4. Sign out and confirm that administrative and private pages require authentication.
5. As administrator, archive the synthetic book and confirm it disappears from the public catalog. Restore it, then archive it again before testing permanent deletion. Delete only disposable test data.
6. If evaluating role changes or revocation, use `--admin-demo`. Test OAuth, cover uploads, and chat only after configuring their respective services.

Passing local checks does not certify the deployed application or complete the academic handoff. Before submission, verify the exact deployed revisions, authenticated browser flows, optional integrations, and private delivery requirements using the [academic acceptance checklist](odd/tasks/step-21-academic-delivery.md#uai-acceptance-evidence).

## API endpoints

| Method | Path | Required role | Result |
| --- | --- | --- | --- |
| `GET` | `/api/v1/books` | Public | `200`: paginated catalog of active books |
| `GET` | `/api/v1/books/admin` | `admin` | `200`: paginated list of active and archived books |
| `GET` | `/api/v1/books/:id` | Public | `200`: active book details; `404` if archived or missing |
| `POST` | `/api/v1/books` | `admin` | `201`: created book |
| `PUT` | `/api/v1/books/:id` | `admin` | `200`: updated book |
| `PATCH` | `/api/v1/books/:id/archive` | `admin` | `200`: archived book; repeated requests preserve `archivedAt` |
| `PATCH` | `/api/v1/books/:id/restore` | `admin` | `200`: book visible again; an already active book is returned unchanged |
| `DELETE` | `/api/v1/books/:id` | `admin` | `204`: permanently deleted archived book; `409` if still active |
| `GET` | `/health` | Public | `200`: backend health check, on the backend origin |

Archiving retains the book in MongoDB and hides it from the public catalog. Restoring it makes it visible again. Neither action changes loan availability; use **Edit → Availability** in the admin panel for that. Invalid input returns `400`. A valid ID for a missing book returns `404`. Admin-only requests return `401` without a session and `403` with a non-admin session. Better Auth handles registration, sign-in, sign-out, and sessions under `/api/auth`; new accounts receive the `user` role.

## API documentation

Open `/api/docs` on the backend origin for the read-only reference UI. `/api/docs/swagger.json` serves the Swagger 2.0 document for import into other tools. It lists books, health, and the Better Auth routes registered by the backend. The separate **Dash infrastructure** group is an inventory of provider routes; Better Auth Infra does not supply their response schemas.

For authenticated application requests, sign in on the configured application origin (`BETTER_AUTH_URL`) and make requests from that origin. Browsers send the HTTP-only, SameSite=Lax `better-auth.session_token` cookie automatically (named `__Secure-better-auth.session_token` on HTTPS). The application does not use a Bearer header for sessions. Book writes require the `admin` role; the docs UI itself does not send write requests. Run `npm.cmd --prefix backend test -- --run tests/docs.routes.test.ts` for the route and contract checks.

## Favorites

Select the outline heart in the upper-right corner of a catalog card or on a book's detail page. The heart fills red when saved; select it again to remove the favorite. Sign in first if prompted; EntrePáginas returns you to that book after sign-in. Use the heart in the navigation to open your private list. Favorites belong to your account and are stored in MongoDB. Archived or deleted books are hidden from the list.

## Catalog chat (STEP-20)

Sign in as a reader or administrator, then select the reading robot in the bottom-right corner to open **Catalog chat** without leaving the page. Ask `¿Está disponible Ficciones?` to search the public catalog. Administrators can request creation, archiving, editing, restoration, or an Internet cover. Review the exact book and proposed changes, then choose **Confirm** or **Cancel** within two minutes. Readers can only search; the chat cannot permanently delete books or post comments or ratings. The book detail's existing comment section remains available to signed-in users.

Examples for administrators:

- `Cambia la descripción de Ficciones a: Una colección de cuentos.`
- `Restaura el libro archivado con ISBN 1234567890.`
- `Busca una portada en Internet para el libro con ISBN 1234567890.`

Cover search uses the selected book's ISBN and the [Open Library Covers API](https://openlibrary.org/dev/docs/api/covers), not arbitrary image URLs. The proposal displays a preview and source link before confirmation. The backend accepts only validated PNG/JPEG images up to 2 MiB, times out downloads after 10 seconds, and restricts redirects to cover IDs on the same provider. Images are not stored in MongoDB: confirmed covers use the existing cover-storage integration. If Open Library has no matching ISBN cover or is rate-limiting requests, keep the existing cover or use the manual image picker. The provider's public image is fetched again on confirmation; changed bytes require a new proposal. Ensure you have permission to use the chosen cover.

- The backend needs Node.js 22 or newer and an optional server-only `GROQ_API_KEY` from a verified Groq Free account. Never put the key in the frontend or commit it. Without a key the chat returns `503`; the catalog remains available. The only configured model is `openai/gpt-oss-120b`; there is no paid fallback. Verify model availability and the account tier before enabling it.
- Questions, up to four prior turns, and limited public catalog results go to Groq. Do not include personal data in chat. Applications that enable chat should use a single backend instance: proposals and usage counters are in memory and reset on restart. Each instance allows 3 questions per user per minute, 8 total per minute, 100 per UTC day, and 2 simultaneous generations. These are application limits, not billing guarantees; do not enable a paid Groq account for this demo.
- If confirmation fails or the server restarts, check the catalog before requesting a new proposal. A consumed proposal cannot be retried. Archive, edit, restore and cover changes are rejected if the selected book has changed. Restoring preserves loan availability; pending permanent deletions cannot be restored or assigned a new cover.

## Render deployment

| Service | Render type | Root directory | Build command | Start or publish |
| --- | --- | --- | --- | --- |
| Backend | Web Service | `backend` | `npm ci --include=dev && npm run build` | `npm start`; health check: `/health` |
| Frontend | Static Site | `frontend` | `npm ci --include=dev && npm run build` | Publish `dist` |

Configure two **Rewrite** rules on the Static Site, in this order:

| Source | Destination |
| --- | --- |
| `/api/*` | `https://biblioteca-fullstack-z28i.onrender.com/api/*` |
| `/*` | `/index.html` |

The first rule forwards API and auth requests without changing the browser origin. The second lets React Router handle direct visits and reloads on routes such as `/login` and `/admin`.

Set `NODE_ENV=production`, `MONGODB_URI`, and `BETTER_AUTH_SECRET` on the backend. Set `BETTER_AUTH_URL=https://biblioteca-fullstack-1.onrender.com` to match the **frontend** origin.

### Hosted OAuth

Set each provider’s credential pair on the backend and register its production callback URL:

| Provider | Backend variables | Production callback URL |
| --- | --- | --- |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `https://biblioteca-fullstack-1.onrender.com/api/auth/callback/github` |
| Google (optional) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://biblioteca-fullstack-1.onrender.com/api/auth/callback/google` |

A provider is enabled only when both credentials are set. Email and password sign-in remains available without OAuth.

### Production smoke test

1. Open `/login` directly on the frontend and reload it. Request `/api/v1/books` on the same origin; it should return JSON, not the SPA HTML.
2. Sign in with each review account. After reloading, the `user` account must stay signed in but be redirected away from `/admin`, while the `admin` account must retain access. Sign out between checks.
3. Sign in with each enabled OAuth provider. After authorization, confirm that the browser returns to EntrePáginas signed in and that the session survives a reload.
