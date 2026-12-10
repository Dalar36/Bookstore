# 001 — Data model (data-model.md)

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Authoritative DDL for the whole Core A schema (migration `migrations/0001_initial.sql`). 002 references it and adds purchase-specific invariants.

## ERD
```mermaid
erDiagram
    CATEGORIES ||--o{ BOOKS : classifies
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    BOOKS ||--o{ ORDER_ITEMS : purchased_as
    ORDERS ||--o{ ORDER_EVENTS : emits
```

Cardinality: category 1:N books; customer 1:N orders; order 1:N order_items (Core A creates exactly one) and order_items is the junction between orders and books (M:N); order 1:N order_events (at most one `order.created`).

## DDL (proposed)
```sql
CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0)
);
CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  author TEXT NOT NULL CHECK (length(trim(author)) > 0),
  description TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  stock INTEGER NOT NULL CHECK (stock >= 0)
);
CREATE INDEX idx_books_category ON books(category_id);
CREATE TABLE customers (
  id INTEGER PRIMARY KEY,
  demo_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  request_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE TABLE order_items (
  order_id INTEGER NOT NULL REFERENCES orders(id),
  book_id INTEGER NOT NULL REFERENCES books(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (order_id, book_id)
);
CREATE INDEX idx_items_book ON order_items(book_id);
CREATE TABLE order_events (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('order.created')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT,
  processed_at TEXT,
  UNIQUE (order_id, event_type)
);
```

## Constraint map
| Rule | Enforced by | Protects |
|---|---|---|
| stock never negative | `CHECK (stock >= 0)` | AC-ORDER-02/03 |
| one order per request key | `UNIQUE(orders.request_key)` | AC-ORDER-04 |
| valid references | foreign keys on all child columns | AC-ORDER-07 |
| positive quantity, price snapshot present | `CHECK (quantity > 0)`, `unit_price_cents NOT NULL` | AC-ORDER-07 |
| one item per book per order | PK (order_id, book_id) | single-book orders |
| one `order.created` per order | `UNIQUE(order_id, event_type)` | AC-ORDER-05 |
| category names unique | `UNIQUE(categories.name)` | catalog |

## Normalization (3NF) rationale
- categories: id determines name; no other attributes.
- books: every non-key column depends only on `id`. The category **name** is not copied into books (it is reached through `category_id`). Author is a plain text attribute: no author attributes are stored, so no non-key column determines another and 3NF holds; a separate authors/M:N table is out of scope.
- customers: id determines demo_code and display_name; demo_code is a second candidate key.
- orders: id determines customer_id, request_key (candidate key) and created_at.
- order_items: (order_id, book_id) determines quantity and `unit_price_cents`. The unit price is an **immutable purchase-time fact** that depends on the whole key (what that order paid), not a duplicate of `books.price_cents`, so there is no partial or transitive dependency.
- order_events: id determines its columns; `published_at`/`processed_at` are lifecycle facts of that event row.

## Policies
- **NULLs:** only `books.description`, `order_events.published_at` and `order_events.processed_at` (NULL = none / not yet). Everything else is NOT NULL.
- **Money:** integer cents; no floating point anywhere.
- **Timestamps:** TEXT UTC from `CURRENT_TIMESTAMP`.
- **Indexes:** primary keys and UNIQUE constraints create their own indexes. Added: `idx_books_category`, `idx_orders_customer`, `idx_items_book` (foreign-key lookups). No index for substring search (cannot help a leading wildcard).
- **FTS5:** added later by spec 005 (migration `0004_fts.sql`): the `books_fts` virtual table is a derived, rebuildable index kept in sync by triggers. It does not change the six Core A tables or their constraints. Platform limit: D1 cannot export a database that contains a virtual table (use a Time Travel restore point). Details: specs/005-fts-search/data-model.md.

## Seed (sql/seed.sql, built in T8)
Derived from sql/books.sample.json: 4 categories, 2 customers (`demoIdentifier` becomes `demo_code`: `demo-a`, `demo-b`; `display_name` proposed as `Demo Customer A`/`Demo Customer B`), 12 books with the file's prices and stock. Idempotent: `INSERT … ON CONFLICT(id) DO NOTHING`, never an UPDATE, so stock and purchases are preserved on re-seed. Expected per-category counts: Databases 6, Programming 2, AI 2, Software Engineering 2. Synthetic data only.

## Not in this model
processed_events and sales_daily (Core B), extension tables (004), a widened `event_type` CHECK (a later Core B migration would have to rebuild or replace it).

## Extension tables (added by spec 004)
The textbook extension adds two tables outside the six-table Core A schema: `courses` and `course_books` (junction between courses and books, composite primary key, `requirement` column). They live in a separate migration (`0003_textbook_extension.sql`) and are defined in specs/004-textbook-extension/data-model.md. Core A tables and constraints are unchanged.

## Known type-affinity gap (not part of the approved schema)
SQLite accepts non-integer values in INTEGER columns in some cases (for example text that is not numeric, which also compares greater than 0). The Worker validates integers before writing, so this is not reachable through the API. `STRICT` tables or `typeof()` checks would close it; they are **not** applied unless the student approves a schema change.

## To verify in T1 (not assumed)
D1 local enforces foreign keys by default; a failed D1 batch rolls back all earlier statements. If either is false, work stops and is reported.
