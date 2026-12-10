# 002 — Purchase data model notes (data-model.md)

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Table definitions, normalization and the seed are in specs/001-catalog-search/data-model.md (single migration `0001_initial.sql`). This file only covers purchase-time behavior.

## Tables touched by a purchase
`orders` (insert), `books` (stock update), `order_items` (insert), `order_events` (insert). `customers` and `categories` are read-only here.

## What fails the batch, and what that maps to
| Scenario | Failing statement | Constraint | Batch rolled back | API result (after diagnosis) |
|---|---|---|---|---|
| qty greater than stock, or stock 0 | 2 (UPDATE) | `CHECK (stock >= 0)` | yes, including the order insert | 409 `INSUFFICIENT_STOCK` (step 4) |
| duplicate request key | 1 (INSERT order) | `UNIQUE(request_key)` | yes | 200 replay or 409 `IDEMPOTENCY_CONFLICT` (step 1) |
| unknown customer | 1 (INSERT order) | foreign key `orders.customer_id` | yes | 404 `CUSTOMER_NOT_FOUND` (step 3) |
| unknown book | 3 (INSERT item) | `unit_price_cents NOT NULL` (UPDATE matched 0 rows without error) | yes | 404 `BOOK_NOT_FOUND` (step 2) |
| unknown book and unknown customer | 1 | foreign key | yes | 404 `BOOK_NOT_FOUND` (diagnosis order) |
| anything else | any | n/a | yes | 500 `INTERNAL_ERROR` (step 5) |

Rows marked "unknown customer" and "unknown book" depend on foreign-key enforcement and on the NOT NULL behavior; T1 tests them directly before any Worker code exists.

## Outbox lifecycle (Core A)
Created with the order, `published_at` = NULL, `processed_at` = NULL. Core A never sets either. A replay inserts nothing. There is exactly one `order.created` per order by `UNIQUE(order_id, event_type)`.

## Test fixture states
| Name | Rows | Used by |
|---|---|---|
| F-STOCK5 | book 1 stock 5, customers 1 and 2 | AC-ORDER-01, 04, 05 |
| F-SOLDOUT | book 3 stock 0 | AC-ORDER-02, 06 |
| F-LAST | book 2 stock 1, customers 1 and 2 | AC-ORDER-03 (20 resets), NC-1 |
| F-SEARCH11 | at least 11 books whose titles contain one keyword | AC-SEARCH-04 (001) |
Every test resets the rows it needs; no test relies on state left by another.

## Money and identifiers
Integer cents only; `totalCents = qty × unit_price_cents` stays below 2^53 for qty at most 10. Ids are SQLite integer rowids, returned as JSON numbers.

## Not covered here
`processed_events`, `sales_daily`, status lookups by request key (Core B); multi-book orders (extension).
