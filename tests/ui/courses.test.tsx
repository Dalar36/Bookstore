import {fireEvent, render, screen, within} from '@testing-library/react';
import {expect, it} from 'vitest';
import {CourseTextbooks} from '../../client/components/CourseTextbooks';
import {books, json, offline, pending, stubFetch} from './helpers';

const courses = [
  {id: 1, code: 'DB-310', title: 'Database Theory and Application', semester: '2026-2'},
  {id: 2, code: 'WEB-220', title: 'Web Application Development', semester: '2026-2'},
];
const dbCourse = {course: courses[0], books: [
  {...books[0], requirement: 'required'}, {...books[1], requirement: 'recommended'},
]};
const choose = async (id: string) => fireEvent.change(await screen.findByLabelText('Course'), {target: {value: id}});

it('loaded: lists the courses and, after choosing one, its textbooks with required/recommended badges', async () => {
  stubFetch({'/api/courses': () => json({courses}), '/api/courses/1/books': () => json(dbCourse)});
  render(<CourseTextbooks />);
  const select = await screen.findByLabelText('Course');
  expect(within(select).getByRole('option', {name: 'DB-310 · Database Theory and Application'})).toBeInTheDocument();
  await choose('1');
  const list = await screen.findByRole('list', {name: 'Textbooks'});
  const items = within(list).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(within(items[0]!).getByText('Database Fundamentals')).toBeInTheDocument();
  expect(within(items[0]!).getByText('Required')).toBeInTheDocument();
  expect(within(items[0]!).getByText('$25.00')).toBeInTheDocument();
  expect(within(items[1]!).getByText('Practical Database Indexing')).toBeInTheDocument();
  expect(within(items[1]!).getByText('Recommended')).toBeInTheDocument();
  expect(within(items[1]!).getByText('Sold out')).toBeInTheDocument();
});

it('loading: shows a status while courses and textbooks load', async () => {
  stubFetch({'/api/courses': pending});
  const first = render(<CourseTextbooks />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading courses');
  first.unmount();
  stubFetch({'/api/courses': () => json({courses}), '/api/courses/2/books': pending});
  render(<CourseTextbooks />);
  await choose('2');
  expect(await screen.findByText('Loading textbooks…')).toBeInTheDocument();
});

it('empty: no courses, and a course without textbooks', async () => {
  stubFetch({'/api/courses': () => json({courses: []})});
  const first = render(<CourseTextbooks />);
  expect(await screen.findByText('No courses available.')).toBeInTheDocument();
  first.unmount();
  stubFetch({'/api/courses': () => json({courses}), '/api/courses/2/books': () => json({course: courses[1], books: []})});
  render(<CourseTextbooks />);
  await choose('2');
  expect(await screen.findByText('No textbooks listed for this course.')).toBeInTheDocument();
});

it('error: alerts when courses or textbooks cannot be loaded', async () => {
  stubFetch({'/api/courses': offline});
  const first = render(<CourseTextbooks />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Courses unavailable');
  first.unmount();
  stubFetch({'/api/courses': () => json({courses}), '/api/courses/1/books': () => json({error: {code: 'NOT_FOUND', message: 'Course not found.'}}, 404)});
  render(<CourseTextbooks />);
  await choose('1');
  expect(await screen.findByRole('alert')).toHaveTextContent('Textbooks unavailable');
});
