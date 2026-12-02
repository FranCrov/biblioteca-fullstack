# STEP-20 — Catalog agent
Branch: `feat/step-20-catalog-agent`, based on `c991174`. Runner: Vitest. Delivery: `ask-on-risk` → `feature-branch-chain`; forecast 650–1,050 authored lines, excluding lockfiles.

## Specs

1. **S1 — Catalog chat.** “Es decir, poder usar la api.” Both signed-in users and admins may search the public catalog through typed, allowlisted tools. Search in Spanish; ask for clarification on ambiguous titles or missing fields instead of guessing.
2. **S2 — Free provider.** “agamoslo con groq free y fue.” Use Vercel AI SDK with Groq Free; verify `openai/gpt-oss-120b` before a live test. Keep credentials server-only. No paid fallback; quota errors must not affect the catalog or admin panel.
3. **S3 — Confirmed writes.** The chat proposes create and archive, never permanent deletion. A separate UI confirmation binds the exact payload to the requesting admin. Recheck role and consume approval once; cancellation and ordinary users must not write.

## Tasks

- [x] T1 · S1–S2 · inline · Local backend and API contract verified with doubles (L8–L9), `372950e`. Risk: items 2 and 5 (credentials and dependencies).
- [x] T2 · S1–S2 · inline · React chat, search and error UI verified locally (L8); frontend delivery commit includes this log.
- [x] T3 · S3 · inline · Proposals and confirmation API in `372950e`; confirmation UI in the frontend delivery commit (L8). Risk: items 1, 2 and 4 (stored data, authorization and duplicate confirmation).
- [ ] T4 · S2 · inline · Live model and end-to-end smoke test with explicit authorization and a verified Free account; no production data.

## Log

- L1 — “si se cargaron las portadas y el step 19 se cerro, quiero que continuemos con el step 20”
- L2 — Started an isolated worktree from the local `origin/main` reference. No production changes, live Groq calls, or publishing authorized. Chain strategy pending.
- L3 — Selected “Rama de integración (Recommended)”. Proposed review order: read-only API (T1) → React chat (T2) → confirmed writes (T3). Integrate the full feature before targeting `main`.
- L4 — Installed `ai` and `@ai-sdk/groq` from the explicitly authorized npm registry, with install scripts disabled. T1 partial: added the agent factory and one validated read-only search tool with an injected lookup. Focused Vitest run: RED missing module, GREEN 1/1; backend typecheck passed. The Books API adapter, HTTP route, and independent verification are pending. No Groq call was made.
- L5 — 2026-12-02: “para ambos”. Allow signed-in users and admins to search; mutations remain admin-only with confirmation.
- L6 — Mounted `POST /api/v1/catalog-chat`. It reuses the public catalog query, projects at most five results, and has no write tools. Independent verification passed the role and quota-isolation probes with doubles and found Swagger missing; added Swagger and reran focused tests (11 passed) plus typecheck. Live Free-tier proof and production quota controls remain pending.
- L7 — “bueno quiero que lo termines de desarrollar todo”. Implemented the signed-in React chat and admin confirmations locally. Added short-lived, owner-bound proposals, optimistic archive checks, and single-process usage limits. No provider calls, publishing, or production changes.
- L8 — Independent full verification before the final response fix: backend 65 passed, 4 skipped; frontend 57 passed; both typecheck, lint and build passed. Public/admin Books fixture responses matched baseline. Mounted probes checked quota isolation, current role and ownership, cancel/replay, concurrent create, and stale/fresh archive using doubles.
- L9 — Independent RED: three consecutive lookup rounds returned 503 with no answer. Reserved a tools-disabled final step. Focused backend agent tests: 3 passed; typecheck passed. The same mounted probe returned HTTP 200 with the expected Spanish answer after three searches (1 passed, 7 filtered by name). No live Groq or production MongoDB was used. Rollback: remove the chat route, agent/quota/proposal modules, React route and navigation, SDK dependencies, and the optional archive version guard; do not reverse catalog writes automatically.
- L10 — Local review boundaries: `c991174` → `372950e` (complete guarded API, 402 authored changed lines excluding the generated lockfile) → frontend delivery commit (chat UI and runbook). RDD is disabled for this clone. No push, PR, merge, or deployment.
