-- 0002_events_lite.sql: inbox and daily-sales projection (specs/003-events-lite/data-model.md, approved 2026-12-10).
-- Local-first. Do not apply to a remote database without explicit student action.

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
