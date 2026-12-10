# 004 — Data model (data-model.md)

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Migration `migrations/0003_textbook_extension.sql` (proposed DDL below; not applied yet).

## DDL
```sql
CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  semester TEXT NOT NULL CHECK (semester GLOB '[0-9][0-9][0-9][0-9]-[12]')
);

CREATE TABLE course_books (
  course_id INTEGER NOT NULL REFERENCES courses(id),
  book_id INTEGER NOT NULL REFERENCES books(id),
  requirement TEXT NOT NULL CHECK (requirement IN ('required', 'recommended')),
  PRIMARY KEY (course_id, book_id)
);
CREATE INDEX idx_course_books_book ON course_books(book_id);
```

## Relationships
`courses` M:N `books` through `course_books`. A course has many books, a book is used by many courses, and the requirement level is an attribute of the pair. 3NF: `courses` columns depend only on `id` (`code` is a second candidate key); `course_books.requirement` depends on the whole composite key.

## Seed (sql/seed-textbooks.sql, built in X2; idempotent `INSERT … ON CONFLICT … DO NOTHING`)
All 12 catalog books, printed from sql/books.sample.json and checked pairing by pairing:

| id | title | category |
|---|---|---|
| 1 | Database Fundamentals | Databases |
| 2 | Practical Database Indexing | Databases |
| 3 | Transactions and Data Integrity | Databases |
| 4 | TypeScript for Beginners | Programming |
| 5 | React in Practice | Programming |
| 6 | Meaning-Based Search | AI |
| 7 | Grounded AI Systems | AI |
| 8 | Reliable Software Delivery | Software Engineering |
| 9 | Learning SQL Step by Step | Databases |
| 10 | Database Design Workbook | Databases |
| 11 | Event-Driven Applications | Software Engineering |
| 12 | Full-Text Search Basics | Databases |

Courses (semester 2026-2) and pairings, with the reason each makes sense:
- **1, DB-310, Database Theory and Application:** required 1 Database Fundamentals, 9 Learning SQL Step by Step, 10 Database Design Workbook (core relational theory, SQL and design); recommended 2 Practical Database Indexing, 3 Transactions and Data Integrity (advanced topics).
- **2, WEB-220, Web Application Development:** required 4 TypeScript for Beginners, 5 React in Practice (web front end); recommended 9 Learning SQL Step by Step (data access for web apps).
- **3, SE-330, Software Engineering Practice:** required 8 Reliable Software Delivery (testing, CI, deployment); recommended 11 Event-Driven Applications (asynchronous system design).
- **4, AI-340, Search and Applied AI:** required 6 Meaning-Based Search, 7 Grounded AI Systems (embeddings, retrieval, grounding); recommended 12 Full-Text Search Basics (keyword search as the baseline).
Totals: 4 courses, 13 course_books rows (8 required, 5 recommended). Every book is used at least once; book 9 is used by two courses (the many-to-many case).

## Expected endpoint results for the seed
- `/api/courses` ordered by code: AI-340, DB-310, SE-330, WEB-220.
- `/api/courses/1/books`: required [10 Database Design Workbook, 1 Database Fundamentals, 9 Learning SQL Step by Step], then recommended [2 Practical Database Indexing, 3 Transactions and Data Integrity] (title order within each group).

## Constraint map
| Rule | Enforced by |
|---|---|
| a pair cannot repeat | PRIMARY KEY (course_id, book_id) |
| valid references | foreign keys to `courses` and `books` |
| requirement is one of two values | CHECK on `requirement` |
| semester format `YYYY-1` or `YYYY-2` | CHECK with GLOB |
| course codes unique | UNIQUE(`courses.code`) |
