# STEP-19 — External book covers
Baseline: `ed61737`; branch: `feat/step-19-book-covers`. Runner: Vitest via npm.
Delivery: `ask-on-risk` → `feature-branch-chain`; integration tracker → catalog → upload API and cleanup → admin UI. Forecast: 500–650 authored lines in total.

## Specs

1. **S1 — Catalog display.** MongoDB stores an optional `coverUrl`, never image bytes. The card and detail show the cover or a fallback if missing or broken. The URL is not writable through ordinary book create/update requests.
2. **S2 — Admin upload and lifecycle.** Use Supabase Storage Free only. Authenticate and authorize in the backend before parsing an upload. Validate content and bound size; do not expose provider credentials. Replacing or permanently deleting a cover must address object cleanup without risking the current cover. Archiving preserves it. Document the API and provider failure behavior.
3. **S3 — Delivery proof.** Show upload errors and success in the admin panel. Test locally without cloud credentials. A real Supabase test and a deployed demonstration require separate authorization; no paid fallback.

## Tasks

- [x] T1 · S1 · inline · Read-only cover rendering and compatible Book response; RED/GREEN in L4.
- [ ] T2 · S2 · inline + independent verification · Storage adapter, guarded upload, and lifecycle cleanup.
- [ ] T3 · S3 · inline · Admin upload UI and setup instructions.
- [ ] T4 · S3 · pending · Authorized live verification.

## Log

- L1 — “Si te autorizo, arranca a hacer eso del step 19”
- L2 — “Bueno, hagamoslo con supabase. necesitas que haga algo?” The isolated worktree starts at fetched `main`. Swagger workspace, remote publication, and deployment are out of scope.
- L3 — “Integración única (Recommended)”. Review slices separately; land the complete feature together.
- L4 — T1: catalog integration tests failed in the four new cases before implementation. `npm.cmd --prefix frontend run verify` passed 50 tests, including the catalog and detail with valid, absent, and broken cover URLs; typecheck, lint and build passed with the existing bundle warning. `npm.cmd --prefix backend run verify` passed 45 tests, with four opt-in tests skipped; typecheck, lint and build passed. No hosted storage or credentials involved. Rollback: revert the catalog cover component and bindings, the optional model/API field, and their tests/docs. Risk: none; this adds an optional response field and does not change write inputs or permissions.
