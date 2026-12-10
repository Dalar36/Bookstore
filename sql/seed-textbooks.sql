-- seed-textbooks.sql: synthetic courses and textbook pairings (specs/004-textbook-extension/data-model.md).
-- Apply locally only, after migrations and sql/seed.sql: npx wrangler d1 execute DB --local --file sql/seed-textbooks.sql
-- Idempotent: every statement is INSERT ... ON CONFLICT ... DO NOTHING, so existing rows are never overwritten.

INSERT INTO courses (id, code, title, semester) VALUES
  (1, 'DB-310', 'Database Theory and Application', '2026-2'),
  (2, 'WEB-220', 'Web Application Development', '2026-2'),
  (3, 'SE-330', 'Software Engineering Practice', '2026-2'),
  (4, 'AI-340', 'Search and Applied AI', '2026-2')
ON CONFLICT(id) DO NOTHING;

INSERT INTO course_books (course_id, book_id, requirement) VALUES
  (1, 1, 'required'),
  (1, 9, 'required'),
  (1, 10, 'required'),
  (1, 2, 'recommended'),
  (1, 3, 'recommended'),
  (2, 4, 'required'),
  (2, 5, 'required'),
  (2, 9, 'recommended'),
  (3, 8, 'required'),
  (3, 11, 'recommended'),
  (4, 6, 'required'),
  (4, 7, 'required'),
  (4, 12, 'recommended')
ON CONFLICT(course_id, book_id) DO NOTHING;
