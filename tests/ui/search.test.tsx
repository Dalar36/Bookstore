import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {expect, it} from 'vitest';
import {KeywordSearch} from '../../client/components/KeywordSearch';
import {books, json, offline, pending, stubFetch} from './helpers';

const submit = (q: string) => {
  fireEvent.change(screen.getByLabelText('Search title or author'), {target: {value: q}});
  fireEvent.click(screen.getByRole('button', {name: 'Search'}));
};

it('loaded: sends one encoded request and renders exactly the returned books', async () => {
  const fetchMock = stubFetch({'/api/books/search?q=database%20fundamentals': () => json({books: [books[0]]})});
  render(<KeywordSearch onSelect={() => {}} />);
  submit('database fundamentals');
  expect(await screen.findByText('Database Fundamentals')).toBeInTheDocument();
  expect(screen.getByText('$25.00')).toBeInTheDocument();
  expect(screen.queryByText('TypeScript for Beginners')).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('loading: locks the form while the request is pending', async () => {
  stubFetch({'/api/books/search?q=react': pending});
  render(<KeywordSearch onSelect={() => {}} />);
  submit('react');
  expect(await screen.findByRole('status')).toHaveTextContent('Searching');
  expect(screen.getByRole('button', {name: 'Search'})).toBeDisabled();
});

it('empty: says nothing matched', async () => {
  stubFetch({'/api/books/search?q=zzz': () => json({books: []})});
  render(<KeywordSearch onSelect={() => {}} />);
  submit('zzz');
  expect(await screen.findByText('No books match "zzz".')).toBeInTheDocument();
});

it('error: shows the server message for a rejected query and a generic one when offline', async () => {
  stubFetch({'/api/books/search?q=toolong': () => json({error: {code: 'INVALID_INPUT', message: 'Query is too long.'}}, 400)});
  const first = render(<KeywordSearch onSelect={() => {}} />);
  submit('toolong');
  expect(await screen.findByRole('alert')).toHaveTextContent('Query is too long.');
  first.unmount();
  stubFetch({'/api/books/search?q=x': offline});
  render(<KeywordSearch onSelect={() => {}} />);
  submit('x');
  expect(await screen.findByRole('alert')).toHaveTextContent('Search failed');
});

it('does not search for a blank query and renders titles as text, not HTML', async () => {
  const fetchMock = stubFetch({'/api/books/search?q=script': () => json({books: [{id: 9, categoryId: 1, title: '<script>alert(1)</script>', author: 'A', priceCents: 100, stock: 1}]})});
  render(<KeywordSearch onSelect={() => {}} />);
  submit('   ');
  expect(fetchMock).not.toHaveBeenCalled();
  submit('script');
  expect(await screen.findByText('<script>alert(1)</script>')).toBeInTheDocument();
  await waitFor(() => expect(document.querySelector('script')).toBeNull());
});
