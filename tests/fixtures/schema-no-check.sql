-- TEST ONLY (negative control NC-1, specs/002-purchase/spec.md). Identical to migrations/0001_initial.sql
-- except that books.stock has NO CHECK (stock >= 0). tests/concurrency/negative-control.test.ts verifies this
-- equality so the file cannot drift. Never apply this to a real database.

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
  stock INTEGER NOT NULL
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
