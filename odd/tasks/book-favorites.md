# Private book favorites

Branch `feat/book-favorites`; original baseline `30111d8`, delivery baseline `7f27061`. Runner: Vitest via npm. Delivery: `exception-ok`, one PR against `main` covering both work units and this closeout record.

## Specs

1. **S1 — Save and remove.** “Escuchame, añadi el favoritos ahora”. Signed-in readers and admins can save or remove a book from its detail. Store the relationship in MongoDB; ownership comes from the session, never from request data. Repeated saves/removals are idempotent. Archived and deleted books are not listed.
2. **S2 — Private list.** Show saved active books at `/favorites`. Guests can still browse; the save link leads to sign-in and returns to the same book. Favorite data must not carry over between accounts in the client. Document new operations in Swagger; no public or admin book API changes.

## Tasks

- [x] T1 · S1–S2 · Inline · `46fb3fb` — Session-scoped persistence, routes, and Swagger passed fixture and live MongoDB checks (L3–L4, L7). Risk: items 2 and 4.
- [x] T2 · S1–S2 · Inline · `4389f07` — Book detail action and private list verified with frontend fixtures (L3–L4, L9); no independent writer because the UI consumes T1. Risk: items 2 and 3 (redirect and shared auth flow).

## Log

- L1 — “Escuchame, añadi el favoritos ahora”
- L2 — Favorites are account preferences, not a second catalog model. Keep PR #31 independent; this feature starts at the locally known main and does not depend on its landing route changing.
- L3 — Initial focused tests failed before implementation. GREEN: backend focused suite 3/3; frontend catalog focused suite 12/12. Both `npm.cmd --prefix backend run verify` (69 passed, 4 skipped) and `npm.cmd --prefix frontend run verify` (64 passed) completed type checking, lint, and build; existing Vite chunk warning remains.
- L4 — Independent mounted Express and browser-like fixture checks passed: denied requests left state unchanged, both roles had isolated lists, concurrent saves with simulated duplicate-key recovery kept one row, and a delayed prior-account response did not replace the current list. Sign-in, registration and OAuth callback fixtures preserved only a valid book detail destination. No live provider was contacted.
- L5 — Docker Desktop Linux engine was unavailable. Live MongoDB durability and concurrent upserts remain unverified; run against a disposable local database before closure. No commit, push, or deploy. Rollback boundary is the favorites API and collection access, Swagger entries, private UI, redirect handling, and associated docs/tests; do not remove any collection as part of rollback.
- L6 — 2026-12-04: “ahi abri el docker”
- L7 — Parent and independent runs of `npm.cmd --prefix backend test -- --run tests/favorites.mongo.integration.test.ts` passed 1/1 each on disposable MongoDB 8.0.38. Twelve concurrent saves for one account produced one row, two accounts remained isolated, and both lists survived a Mongoose reconnect. Session lookup was mocked; MongoDB itself was real. Both disposable containers were removed; no server restart was tested. Default backend verify passed (69 passed, 5 skipped, including the opt-in live test); type checking, lint and build passed.
- L8 — 2026-12-04: “listo, hace una pr que explique todo”; “si”. User authorized publishing one PR with a size exception, without merging or deploying.
- L9 — Rebased onto `7f27061` after PR #31 landed. Preserved guest catalog access, the ordinary signed-in catalog redirect, and the book-specific sign-in return. Frontend verify passed 66 tests, type checking, lint, and build. Independent focused recheck passed 33/33 (baseline 30/30); no live OAuth provider was contacted. Backend files and tests were unchanged by the rebase.
