# STEP-18 — User and session administration
Baseline `6b1f21f`; branch `feat/step-18-user-sessions`. Runner: Vitest via npm.
Delivery: `ask-on-risk`; first review unit under about 400 changed lines. Leave the separate Swagger viewer work and all remote state untouched.

## Specs

1. **S1 — User directory.** Begin the admin-only read-only slice of S8 (`odd/tasks/academic-finish.md`). On the existing `/admin/sesiones` route, show the account name, email and role; read Better Auth's `{data: {users, total}, error}` using bounded pages. Distinguish loading, empty, and error responses. The existing route and server permission checks stay in place.
2. **S2 — Session detail.** Fetch active sessions only after selecting a user. Read Better Auth's `{data: {sessions}, error}`, show each session's expiration without rendering session tokens, and keep results linked to the selected account even if a previous response arrives later. Distinguish empty sessions from failures.
3. **S3 — Later write slice.** S8 also calls for role changes, revocation, and protection of the last admin; none of these writes or server contract changes belong to the first review unit. Do not mark S8 complete after the read-only slice.

## Tasks

- [x] T1 · S1–S2 · inline + independent verification · User directory and on-demand sessions (L3). Work unit: `feat(admin): list users and inspect active sessions`. Risk: item 4 (late session responses must not be attributed to a different account).
- [ ] T2 · S3 · follow-up · Role changes and session revocation with server-side guarantees.

## Log

- L1 — “Quiero que sigas con el proyecto”
- L2 — 2026-11-30: Continue the roadmap at STEP-18, starting with the previously proposed read-only view. The previous view read unwrapped results and would fan out to all users. Installed Better Auth returns wrapped responses and provides limit, offset and total. No new dependencies, API routes, permission changes, GitHub operations or production access in T1.
- L3 — RED: `npm.cmd --prefix frontend test -- --run src/pages/sessions.test.tsx` failed four new cases against the old view. GREEN: focused UI and SDK transport regressions passed 5/5; `npm.cmd --prefix frontend run verify` passed 42 tests, typecheck, lint and build (existing bundle-size warning). An independent SDK fixture probe passed 10/10, also on the parent rerun: obsolete successes, denied responses and rejected fetches stayed isolated across selection and pagination, expired sessions and tokens were not displayed, and route/auth tests matched the baseline 16/16. No live backend, credentials or data; mutation-hash check is not applicable. Rollback: revert `Sessions.tsx`, the two session regression suites and this task entry; no backend data or configuration changes. RDD clone-local off.
