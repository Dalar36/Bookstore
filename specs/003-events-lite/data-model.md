# 003-lite — Data model (data-model.md)

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Migration `migrations/0002_events_lite.sql` (proposed DDL below; not applied yet).

## DDL
```sql
CREATE TABLE processed_events (
  event_id INTEGER PRIMARY KEY REFERENCES order_events(id),
  processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sales_daily (
  sales_date TEXT NOT NULL CHECK (sales_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  book_id INTEGER NOT NULL REFERENCES books(id),
  units_sold INTEGER NOT NULL CHECK (units_sold >= 0),
  revenue_cents INTEGER NOT NULL CHECK (revenue_cents >= 0),
  PRIMARY KEY (sales_date, book_id)
);
```

## Relationships and normalization
- `processed_events` 1:1 with a handled `order_events` row (the PK is the foreign key). It is the inbox: a fact about delivery, not a copy of event data.
- `sales_daily` is a **derived, rebuildable** table keyed by (date, book). Its non-key columns depend on the whole key. It is intentionally denormalized as a projection; the authoritative data stays in `orders` and `order_items` (FR-EVT-07 shows the rebuild query).
- A single book id is referenced, not copied; titles are not duplicated.

## Handler batch (statement order)
```sql
INSERT INTO processed_events (event_id) VALUES (?);
INSERT INTO sales_daily (sales_date, book_id, units_sold, revenue_cents)
  SELECT date(o.created_at), i.book_id, i.quantity, i.quantity * i.unit_price_cents
  FROM order_events e
  JOIN orders o ON o.id = e.order_id
  JOIN order_items i ON i.order_id = o.id
  WHERE e.id = ? AND e.event_type = 'order.created'
  ON CONFLICT(sales_date, book_id) DO UPDATE SET
    units_sold = units_sold + excluded.units_sold,
    revenue_cents = revenue_cents + excluded.revenue_cents;
UPDATE order_events SET processed_at = CURRENT_TIMESTAMP WHERE id = ? AND processed_at IS NULL;
```

## What fails the batch
| Scenario | Failing statement | Constraint | Result |
|---|---|---|---|
| event already handled | 1 | PK `processed_events.event_id` | whole batch rolled back; handler returns `'duplicate'` |
| unknown event id | 1 | foreign key to `order_events` | rolled back; `'not_found'` |
| aggregate statement fails (forced in tests) | 2 | e.g. trigger ABORT | rolled back, including the inbox row; handler throws; a retry can succeed |

## Outbox columns used
`order_events.published_at` (set by the drain) and `order_events.processed_at` (set by the handler). Both are NULL when an order is created (spec 002).

## Rebuild check query
```sql
SELECT date(o.created_at) AS sales_date, i.book_id,
       SUM(i.quantity) AS units_sold, SUM(i.quantity * i.unit_price_cents) AS revenue_cents
FROM orders o JOIN order_items i ON i.order_id = o.id
GROUP BY 1, 2 ORDER BY 1, 2;
```
Compared with `SELECT * FROM sales_daily ORDER BY 1, 2` after every event has been handled.

## Not in this model
Queue message tables, dead-letter storage, a request-key status view (AC-EVT-05), and any retry counters.
