import {render, screen} from '@testing-library/react';
import {expect, it} from 'vitest';
import {BookDetail} from '../../client/components/BookDetail';
import {books, json, offline, pending, stubFetch} from './helpers';

it('loaded: shows title, author, price, stock and description from the API', async () => {
  stubFetch({'/api/books/1': () => json(books[0])});
  render(<BookDetail id={1} />);
  expect(await screen.findByRole('heading', {name: 'Database Fundamentals'})).toBeInTheDocument();
  expect(screen.getByText('Alex Example')).toBeInTheDocument();
  expect(screen.getByText('$25.00')).toBeInTheDocument();
  expect(screen.getByText('In stock: 5')).toBeInTheDocument();
  expect(screen.getByText('Relational models and beginner SQL')).toBeInTheDocument();
});

it('loading: shows a status message', () => {
  stubFetch({'/api/books/1': pending});
  render(<BookDetail id={1} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading book');
});

it('empty: asks to pick a book when nothing is selected and does not fetch', () => {
  const fetchMock = stubFetch({});
  render(<BookDetail id={null} />);
  expect(screen.getByText('Select a book to see its details.')).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('error: shows an alert for a 404 and for an unreachable API', async () => {
  stubFetch({'/api/books/9': () => json({error: {code: 'NOT_FOUND', message: 'Book not found.'}}, 404)});
  const first = render(<BookDetail id={9} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Book not found.');
  first.unmount();
  stubFetch({'/api/books/9': offline});
  render(<BookDetail id={9} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Book unavailable');
});
