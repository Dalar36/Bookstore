-- 0003_textbook_extension.sql: courses and the course-to-book junction (specs/004-textbook-extension/data-model.md, approved 2026-12-10).
-- Local-first. Do not apply to a remote database without explicit student action.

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
