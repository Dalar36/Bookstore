import {useEffect, useRef, useState} from 'react';
import {getCourseBooks, getCourses} from '../api';
import {formatPrice, stockText} from '../format';
import type {Course, CourseBook} from '../types';
import {StatusMessage} from './StatusMessage';

type CoursesState = {kind: 'loading'} | {kind: 'error'} | {kind: 'ready'; courses: Course[]};
type BooksState = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'} | {kind: 'ready'; books: CourseBook[]};

export function CourseTextbooks() {
  const [courses, setCourses] = useState<CoursesState>({kind: 'loading'});
  const [selected, setSelected] = useState('');
  const [books, setBooks] = useState<BooksState>({kind: 'idle'});
  const seq = useRef(0);
  useEffect(() => {
    let cancelled = false;
    getCourses()
      .then(r => { if (!cancelled) setCourses({kind: 'ready', courses: r.courses}); })
      .catch(() => { if (!cancelled) setCourses({kind: 'error'}); });
    return () => { cancelled = true; };
  }, []);
  function choose(value: string) {
    setSelected(value);
    const mine = ++seq.current;
    if (!value) { setBooks({kind: 'idle'}); return; }
    setBooks({kind: 'loading'});
    getCourseBooks(Number(value))
      .then(r => { if (mine === seq.current) setBooks({kind: 'ready', books: r.books}); })
      .catch(() => { if (mine === seq.current) setBooks({kind: 'error'}); });
  }
  if (courses.kind === 'loading') return <StatusMessage>Loading courses…</StatusMessage>;
  if (courses.kind === 'error') return <StatusMessage error>Courses unavailable. Check the API and reload.</StatusMessage>;
  if (courses.courses.length === 0) return <p>No courses available.</p>;
  return <>
    <label htmlFor="course">Course</label>{' '}
    <select id="course" value={selected} onChange={e => choose(e.target.value)}>
      <option value="">Choose a course</option>
      {courses.courses.map(c => <option key={c.id} value={String(c.id)}>{c.code + ' · ' + c.title}</option>)}
    </select>
    {books.kind === 'loading' && <StatusMessage>Loading textbooks…</StatusMessage>}
    {books.kind === 'error' && <StatusMessage error>Textbooks unavailable. Try again.</StatusMessage>}
    {books.kind === 'ready' && (books.books.length === 0
      ? <p>No textbooks listed for this course.</p>
      : <ul aria-label="Textbooks">{books.books.map(b => <li key={b.id}>
          <span className={'badge ' + b.requirement}>{b.requirement === 'required' ? 'Required' : 'Recommended'}</span>{' '}
          <strong>{b.title}</strong> <span className="meta">{b.author}</span> <span>{formatPrice(b.priceCents)}</span> <span>{stockText(b.stock)}</span>
        </li>)}</ul>)}
  </>;
}
