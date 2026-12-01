# STEP-19 — External book covers
Baseline: `ed61737`; branch: `feat/step-19-book-covers`. Runner: Vitest via npm.
Delivery: `ask-on-risk` → `feature-branch-chain`; integration tracker → catalog → upload API and cleanup → admin UI. Forecast: 500–650 authored lines in total.

## Specs

1. **S1 — Catalog display.** MongoDB stores an optional `coverUrl`, never image bytes. The card and detail show the cover or a fallback if missing or broken. The URL is not writable through ordinary book create/update requests.
2. **S2 — Admin upload and lifecycle.** Use Supabase Storage Free only. Authenticate and authorize in the backend before parsing an upload. Validate content and bound size; do not expose provider credentials. Replacing or permanently deleting a cover must address object cleanup without risking the current cover. Archiving preserves it. If Storage fails during permanent deletion, the book stays archived and deletion must be retryable. Document the API and provider failure behavior.
3. **S3 — Delivery proof.** Show upload errors and success in the admin panel. Test locally without cloud credentials. A real Supabase test and a deployed demonstration require separate authorization; no paid fallback.

## Tasks

- [x] T1 · S1 · inline · Read-only cover rendering and compatible Book response; RED/GREEN in L4.
- [x] T2a · S2 · inline + independent verification · Retryable permanent deletion; RED/GREEN and independent evidence in L6.
- [x] T2 · S2 · inline + independent verification · Guarded upload and replacement cleanup; `0ffcffc`, evidence in L8.
- [x] T3 · S3 · inline · Admin upload UI and [setup instructions](step-19-storage-setup.md); evidence in L8.
- [ ] T4 · S3 · pending · Authorized live verification.

## Log

- L1 — “Si te autorizo, arranca a hacer eso del step 19”
- L2 — “Bueno, hagamoslo con supabase. necesitas que haga algo?” The isolated worktree starts at fetched `main`. Swagger workspace, remote publication, and deployment are out of scope.
- L3 — “Integración única (Recommended)”. Review slices separately; land the complete feature together.
- L4 — T1: catalog integration tests failed in the four new cases before implementation. `npm.cmd --prefix frontend run verify` passed 50 tests, including the catalog and detail with valid, absent, and broken cover URLs; typecheck, lint and build passed with the existing bundle warning. `npm.cmd --prefix backend run verify` passed 45 tests, with four opt-in tests skipped; typecheck, lint and build passed. No hosted storage or credentials involved. Rollback: revert the catalog cover component and bindings, the optional model/API field, and their tests/docs. Risk: none; this adds an optional response field and does not change write inputs or permissions.
- L5 — “Prefiero lo que me recomendas”. Do not report permanent deletion complete until Storage confirms cleanup.
- L6 — T2a: two focused service cases failed before implementation. `npm.cmd --prefix backend run verify` then passed 52 tests, with four opt-in tests skipped, plus typecheck, lint and build. Independent service/adapter probes with an isolated model double and fake Storage confirmed failure/retry and restore ordering; a bounded recheck passed 11 cases, including empty URLs and ambiguous provider responses. Live behavior remains unverified. Rollback: revert the deletion-specific service, adapter, model and Swagger changes together; reconcile any pending archived rows before reverting after deployment. Risk: items 1, 2, 4 (irreversible deletion, credential and object ownership boundaries, restore ordering).
- L7 — “Bueno segui con eso”. Continue local upload, replacement, and admin-panel integration; no hosted access granted.
- L8 — `npm.cmd --prefix backend run verify`: 60 passed, four opt-in skipped; `npm.cmd --prefix frontend run verify`: 51 passed. Both passed typecheck, lint and build; the frontend retained its existing bundle warning. Initial scratch HTTP probe passed seven cases including concurrent replacement; its three blockers passed the targeted recheck (3/3) and are pinned in `cover-upload.routes.test.ts`. An independent UI probe passed two cases, including failed upload followed by success. Storage and database effects were simulated. Rollback: revert panel controls before the upload API; reconcile retired objects and keep permanent deletion support for any stored covers. Risk: items 1, 2, 3, 4 (stored URLs, admin gate, shared JSON parser, concurrent replacement).
