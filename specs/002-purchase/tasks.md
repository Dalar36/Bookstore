# 002 — Purchase: tasks.md

**Status: PROPOSED — NOT APPROVED. No code, migration, seed or test file is written until the student approves tasks.md.**
This file owns the shared foundation **T0–T2**, purchase **T3–T7**, the purchase UI **T12** and the closing task **T13**. Catalog and search tasks **T8–T11** are in specs/001-catalog-search/tasks.md.

**Global order (integrity first):** T0 → T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13.
**Cut rule:** if time runs short, drop UI (T12, then T11) before any integrity task.

Every task is tests-first: write the test, run it and see it fail for the right reason, implement, run it green, report the real output. Nothing is reported as passing from inspection.

## Command policy (applies to every task)
**Allowed, local only, each with command approval:** `node --version`; read-only `git status`/`git diff`/`git log`; `npm run generate-types`, `typecheck`, `build`, `test:unit`, `test:ui`, `test:integration`, `test`, `check:starter`; `npx wrangler d1 migrations apply DB --local`; `npx wrangler d1 execute DB --local …`; local `wrangler dev --local` through scripts/test-integration.mjs and `npm run dev`.
**Forbidden:** any `--remote`; `wrangler deploy`, `login`, `logout`, `whoami`, `d1 create`/`delete`, queues, vectorize, secrets, or any command that contacts Cloudflare; `npm install`, `npm update`, `npm audit fix`, `npm ci` (unless the student asks); touching package-lock.json; editing wrangler.jsonc (its placeholder database id stays); `git commit`, `git push`, `git tag` (the student does these). Before and after every task: `git diff --stat package-lock.json` must be empty and is reported.
**Stop rules:** wrong Node version; a forbidden command would be needed; a foreign-key or rollback assumption fails; a fixture mechanism cannot be made to work locally; anything ambiguous in the specs. Stop, report, wait.
**Evidence:** raw command output is reported in this chat (full for failures, key lines and counts for passes). evidence/ and wiki/raw/ are student-owned (AGENTS.md); the student sanitizes and saves what is needed there.

## T0 — Baseline (no code)
- **Steps, in order:** 1) `node --version` — if it is not v22.x, **stop and report; run nothing else**. 2) `git status -sb` and `git diff --stat package-lock.json` (expect clean). 3) `npm run generate-types` (writes the gitignored `worker-configuration.d.ts`), `npm run typecheck`, `npm run build`, `npm run test:unit`, `npm run test:ui`, `npm run test:integration`, `npm run check:starter`.
- **Tests:** the existing starter tests (write guard unit test, two UI tests, three integration tests).
- **Done when:** each result is reported as actually observed, including any failure. The preflight in docs/instructor-preflight.md says none of this was ever run, so failures are possible and are reported, not worked around.

## T1 — Schema and local DB helper (constraint tests first)
- **Depends on:** T0.
- **Test first (red):** `tests/integration/schema.test.ts` against a fresh migrated local D1, one case each: stock −1 on insert and on update rejected (row unchanged); duplicate `orders.request_key`; order with unknown customer; order item with unknown order or book; book with unknown category; quantity 0 and −1; `unit_price_cents` NULL; duplicate (order_id, book_id); duplicate (order_id, 'order.created') and an event type other than `order.created`; duplicate category name; a four-statement batch whose last statement violates a constraint leaves **zero** rows from the earlier statements.
- **Then (green):** `migrations/0001_initial.sql` (DDL from 001 data-model.md) and `tests/fixtures/db.ts` (fresh migrated state, run SQL, count rows). The helper mechanism is chosen in a short spike and reported (see plan.md).
- **Stop if:** foreign keys are not enforced or the batch is not fully rolled back.
- **Local commands:** `npm run test:integration`; `npx wrangler d1 migrations apply DB --local --persist-to <temp dir>`.
- **ACs supported:** AC-ORDER-02, 04, 05, 06, 07 (constraint layer).

## T2 — Worker fixtures
- **Depends on:** T1.
- **Test first:** `tests/integration/harness.test.ts` — both workers answer `/api/health`; the default worker (writes false) returns 403 for `POST /api/orders`; the writes-enabled worker passes the guard (response is not 403); a fixture reset restores exact rows after a mutation.
- **Files:** `scripts/test-integration.mjs` (apply migrations, second worker with `WRITES_ENABLED=true`, separate state directories), `tests/fixtures/data.ts` (deterministic rows: categories, customers demo-a and demo-b, books with chosen stock).
- **Local commands:** `npm run test:integration`.

## T3 — Purchase service: success, stock, rollback, validation
- **Depends on:** T2.
- **ACs:** AC-ORDER-01, 02, 06, 07.
- **Test first:** `tests/unit/validate-purchase.test.ts` (every rule in FR-ORDER-02); `tests/integration/purchase.test.ts` (AC-ORDER-01 including the ignored client price, AC-ORDER-02, AC-ORDER-06 row-count matrix, AC-ORDER-07 matrix, INV-1…INV-4).
- **Files:** `src/services/purchase.ts` (validation, batch, diagnosis steps 2–5), `src/routes/orders.ts`, `src/index.ts`.
- **Note:** a duplicate key is not yet handled here (that is T4).

## T4 — Idempotency
- **Depends on:** T3.
- **ACs:** AC-ORDER-04.
- **Test first:** `tests/integration/idempotency.test.ts` — replay returns 200 and identical receipt; one order; stock decremented once; replay after a price change keeps the stored price; replay when stock is 0; changed qty/book/customer gives `IDEMPOTENCY_CONFLICT`; two parallel same-key requests give one 201 and one 200 and one order.
- **Files:** `src/services/purchase.ts` (diagnosis step 1, stored-receipt builder).

## T5 — Outbox
- **Depends on:** T3, T4.
- **ACs:** AC-ORDER-05.
- **Test first:** `tests/integration/outbox.test.ts` — one `order.created` row per success with both timestamps NULL; none after any rejection; none added by a replay. (Rollback of the event row itself is also proven at the SQL level in T1.)
- **Files:** none expected beyond T3 (the event statement is part of the batch); if the test is already green, report that honestly.

## T6 — Write guard and error envelope
- **Depends on:** T3, T4.
- **ACs:** AC-ORDER-08, AC-ORDER-09.
- **Test first:** `tests/integration/guard-envelope.test.ts` — writes-disabled worker: 403, no rows, stock unchanged; table-driven check of every error scenario: exact envelope shape, expected code, distinct codes for stock vs key conflict, no `SQLITE`/`D1_ERROR`/`constraint`/`CHECK`/`UNIQUE`/stack text.
- **Files:** `src/index.ts`, `src/http.ts` only if a gap is found.

## T7 — Concurrency evidence and negative control
- **Depends on:** T3–T6.
- **ACs:** AC-ORDER-03 and NC-1.
- **Test first:** `tests/concurrency/purchase-concurrency.test.ts` — 20 trials, each on a freshly reset F-LAST fixture, two parallel POSTs with different keys: statuses sorted equal [201, 409]; direct SQL shows stock 0, 1 order, 1 item, 1 event for those keys; INV-2. Then NC-1 V1 and V2 with `tests/concurrency/unsafe-purchase.ts` and `tests/fixtures/schema-no-check.sql`; the oversell and orphan-order counts are reported **as observed**. If V1 never oversells, strengthen the test and say so.
- **Also:** a static check that nothing under `src/` references the unsafe code.
- **Files:** possibly `vitest.integration.config.ts` (timeout only).
- **Local commands:** `npm run test:integration`.

## T12 — Purchase UI
- **Depends on:** T6 (and T11 for the catalog it extends).
- **ACs:** AC-UI-04, AC-UI-05.
- **Test first:** `tests/ui/purchase.test.tsx` (fake fetch, stubbed `crypto.randomUUID`) — receipt and re-fetched stock; `INSUFFICIENT_STOCK` → sold-out and re-fetch; network failure then retry reuses the same key and payload; `IDEMPOTENCY_CONFLICT` message and new intent; `WRITES_DISABLED` message; new key after a confirmed success; pending lock.
- **Files:** `client/components/PurchaseForm.tsx`, `OrderReceipt.tsx`, `client/App.tsx`, `client/api.ts`.
- **Student action:** two-browser-window check with `npm run dev` (local `.dev.vars` from the example, gitignored); the agent does not claim AC-UI-04/05 from UI tests alone.

## T13 — Converge, traceability, wiki (target: finished by the evening of Dec 9, UTC+8)
- **Depends on:** all earlier tasks that ran.
- **Agent:** fill `docs/traceability.md` with **actual** results and "Not run" for anything unrun; write a converge report (spec ↔ migration ↔ Worker ↔ UI ↔ tests) listing mismatches; list unmet items (UNMET-001 FTS5, AC-SEARCH-06/CHG-001, all Core B, extension 004, optional DO, remote deploy); update curated wiki pages (`index.md`, `log.md`, `design-decisions.md`, `test-results-and-lessons.md`) **only from evidence the student has placed in evidence/ and wiki/raw/**, with sources cited and unverified claims labelled.
- **Student:** sanitize and save the run output into evidence/ and wiki/raw/, run the browser checks, decide on committing and on the `core-a` tag. The tag is proposed only if every AC in 001 and 002 that the student wants to claim has a real passing run; otherwise it is not proposed.
- **Handoff:** to finish by Dec 9 evening, evidence for T0–T10 should be in place by mid-afternoon Dec 9 (a proposal, not a rule).

## Proposed schedule (UTC+8)
- Dec 8, after approval: T0–T3.
- Dec 9 morning: T4–T7. Midday: T8–T10. Afternoon: T11–T12 (cut first if late). Evening: T13.
- Dec 10: defense; no new work.

## AC → test map (002)
| AC | Test file(s) | Result |
|---|---|---|
| AC-ORDER-01, 02, 06 | tests/integration/purchase.test.ts | Not run |
| AC-ORDER-07 | tests/unit/validate-purchase.test.ts, tests/integration/purchase.test.ts | Not run |
| AC-ORDER-04 | tests/integration/idempotency.test.ts | Not run |
| AC-ORDER-05 | tests/integration/outbox.test.ts | Not run |
| AC-ORDER-08, 09 | tests/integration/guard-envelope.test.ts | Not run |
| AC-ORDER-03 + NC-1 | tests/concurrency/purchase-concurrency.test.ts | Not run |
| constraint layer | tests/integration/schema.test.ts | Not run |
| AC-UI-04, 05 | tests/ui/purchase.test.tsx + student browser evidence | Not run |
