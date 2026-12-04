# STEP-21 — Academic delivery and oral defense

Branch `feat/step-21-academic-delivery`, starting at locally known `origin/main` (`5f6beef`). Runner: Vitest via npm. Delivery strategy: `ask-on-risk`; forecast under 400 authored lines for closeout documentation.

## Specs

1. **S1 — Local readiness.** Follow S1–S2 of [the academic roadmap](academic-finish.md): verify both application suites and the submission README, review visible Git history for likely secrets without recording values, and document any evidence gaps. No feature changes unless a separate fix is agreed.
2. **S2 — Deployed evidence.** Pin the frontend and backend URLs and deployment revision; confirm cloud MongoDB and $0 plans. In Chrome verify catalog list/detail, registration with default `user` role, visible login errors, private redirects, logout, and admin CRUD reflected in the catalog. Record API `201`, `400`, `401`, `403`, `404`. Use isolated test accounts and synthetic books for writes. Confirm GitHub PR attribution and demo only the optional features verified on the delivered revision. Remote operations require separate authorization.
3. **S3 — Defense and handoff.** Keep the [defense guide](step-21-defense-guide.md) separate from the README. Rehearse form → state → route → middleware → controller → MongoDB. Confirm the exam date and send the submission email at least one week before the exam; share test credentials privately, never in this repository.
4. **S4 — Final assignment rubric.** Cover all mandatory criteria and all six optional features in the supplied UAI brief. Document project purpose, contributor and model ownership, stack and architecture, local setup, and environment variables in the README. Record evidence against the final public revision, not just the local implementation.

## Tasks

- [ ] T1 · S1 · Inline · Both suites and targeted history scan passed (L3–L4); full placeholder inventory not verified (L5).
- [ ] T2 · S2 · Inline · Anonymous Render checks passed (L7, L12); deployed revisions, plans, authenticated browser checks, and GitHub evidence pending.
- [ ] T3 · S3 · Inline · Standalone defense guide drafted (L8); rehearsal and private handoff pending.
- [ ] T4 · S4 · Inline · README updated with confirmed contributor name and rubric mapped (L10–L12); final assessment evidence pending.

## UAI acceptance evidence

| Brief | Evidence still needed before sign-off |
| --- | --- |
| §§2–4.2 · Scope, stack, repository and README | Retain the approved individual scope (`Book` only). The contributor name is confirmed. Verify attributable frontend/backend PRs to `main` with verification instructions, granular history, and `.env.example` coverage with placeholders only. The exact local `*.env` history check is clean; the wider secret scan is limited. |
| §§4.3–4.4 · API and UI | On the delivered build, check typed REST CRUD, clear create/update validation errors, status codes, persistent login and default role, public and private routes, visible form errors, logout, Redux state, cancel/confirm for both kinds of removal, and the resulting public visibility. |
| §§4.5–4.6 · Deployment and defense | Confirm both Render revisions and hosted MongoDB; repeat browser checks with the dedicated accounts, sample records, and synthetic test books. Rehearse the complete flow. |
| §5 · Google sign-in | Previously reported working; recheck the production callback, default role, and session after reload on the final build. |
| §5 · Pagination | Change UI pages and check the corresponding `page` and `limit` requests and totals. |
| §5 · Sessions and permissions | List users, change a review account's role, view and revoke a session, and verify the effects. |
| §5 · LLM agent | Ask the chat for catalog data and show a tool-backed result from a synthetic or public book, on Groq Free. |
| §5 · Swagger 2.0 | Compare the deployed specification with all enabled routes, including auth, sessions, covers, and chat. |
| §5 · External images | Upload a test cover through the admin UI; confirm it renders and that MongoDB stores only the URL for the image. |
| §§6–7 · Assessment and email | Record Chrome evidence and PR attribution per optional. Send the repo, frontend link, formal name, model, verified optionals, and dedicated `admin`/`user` credentials privately by the deadline. |

## Log

- L1 — “quiero que sigamos con la programacion del proyecto, ayer cerramos el step 20 y hoy queda el step 21”
- L2 — Started in a separate worktree to preserve local Swagger and STEP-20 changes. The local `origin/main` includes PR #28; chat minimize fix `ad71ab8` is on its own branch and not in the starting revision. This is not evidence of what is deployed.
- L3 — On Node.js 24.7.0, offline lockfile installs succeeded. `npm.cmd --prefix backend run verify`: 66 passed, 4 skipped. `npm.cmd --prefix frontend run verify`: 61 passed. Both completed type checking, lint and build; Vite warned about a chunk above 500 kB. No browser or cloud check was run. No behavior changed; RED/GREEN is not applicable.
- L4 — Targeted `git grep -l` scan covered 84 locally reachable revisions and returned no paths for the checked MongoDB credential URI, GitHub/Groq/Supabase token, or private-key markers. Only `backend/.env.example` appeared in the historical `.env*` filename scan. This is a limited pattern scan, not proof that history contains no secrets.
- L5 — Added the demo and handoff sequence to the README. The environment-example read was denied, so the full placeholder inventory remains unverified. Rollback: remove the README section and this tracker; no runtime behavior or data changed.
- L6 — 2026-12-03: “el guion podrias armarlo en otro documento aparte del readme del proyecto? ademas te autorizo a que hagas las consultas que tengas que hacer”
- L7 — Anonymous GETs to the Render URLs documented in the README: frontend `/` returned `200` HTML with title `Library`; frontend `/api/v1/books` returned `200` JSON with `data` and `meta` and 10 records on the returned page; backend `/health` returned `200` JSON with `status: ok`. No sign-in, writes, or browser interaction. These checks do not identify deployed commits, MongoDB hosting, or billing plans.
- L8 — Moved the defense script to `step-21-defense-guide.md` and restored the README to the baseline. Documentation only; structural readback applies. Rollback: remove the guide and its tracker reference.
- L9 — “acordate que el proyecto tiene que cumplir con todos los requisitos que pide este tp final. con los opcionales y los obligatorios. aparte quiero que cumpla las condiciones del Readme que pide.”
- L10 — Mapped the supplied brief, added contributor ownership, architecture, and an environment reference to the README, and kept the defense guide separate. `git log --all -- "*.env"` returned no entries in local refs. No application code changed.
- L11 — “Franco Crovetto mi nombre y apellido, pudiste hacer las verificaciones? tenes autorizacion para hacerlas. luego hace un push y una pr con todo”
- L12 — Added the confirmed contributor name. Anonymous Render GET checks returned two distinct pages of two books each (`limit=2`, total 13), HTTP `200` for one public detail, and a Swagger `2.0` document with 56 paths, including admin sessions, covers, and chat. These checks do not establish browser pagination, exhaustive API coverage, or authenticated behavior. This documentation slice is intended for one PR; revert it to remove the three documentation changes without changing application behavior.
