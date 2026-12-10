import {render, screen, within} from '@testing-library/react';
import {expect, it, vi} from 'vitest';
import {BookCatalog} from '../../client/components/BookCatalog';
import {books, categories, json, offline, pending, stubFetch} from './helpers';

const routes = (over: Record<string, () => Response | Promise<Response>> = {}) =>
  stubFetch({'/api/categories': () => json({categories}), '/api/books': () => json({books}), ...over});

it('loaded: groups books under category headings with price and stock from the API', async () => {
  routes();
  render(<BookCatalog onSelect={() => {}} />);
  const databases = await screen.findByRole('region', {name: 'Databases'});
  expect(within(databases).getByText('Database Fundamentals')).toBeInTheDocument();
  expect(within(databases).getByText('Practical Database Indexing')).toBeInTheDocument();
  expect(within(databases).getByText('$25.00')).toBeInTheDocument();
  expect(within(databases).getByText('In stock: 5')).toBeInTheDocument();
  expect(within(databases).getByText('Sold out')).toBeInTheDocument();
  const programming = screen.getByRole('region', {name: 'Programming'});
  expect(within(programming).getByText('TypeScript for Beginners')).toBeInTheDocument();
  expect(within(programming).queryByText('Database Fundamentals')).not.toBeInTheDocument();
});

it('loading: shows a status message before the data arrives', () => {
  routes({'/api/books': pending});
  render(<BookCatalog onSelect={() => {}} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading catalog');
});

it('empty: says so instead of inventing books', async () => {
  routes({'/api/categories': () => json({categories: []}), '/api/books': () => json({books: []})});
  render(<BookCatalog onSelect={() => {}} />);
  expect(await screen.findByText('No books in the catalog.')).toBeInTheDocument();
});

it('error: shows an alert when the API is unreachable or returns an error', async () => {
  routes({'/api/books': offline});
  const first = render(<BookCatalog onSelect={() => {}} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
  first.unmount();
  routes({'/api/books': () => json({error: {code: 'INTERNAL_ERROR', message: 'boom'}}, 500)});
  render(<BookCatalog onSelect={() => {}} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
});

it('selecting a book reports its id', async () => {
  routes();
  const onSelect = vi.fn();
  render(<BookCatalog onSelect={onSelect} />);
  (await screen.findByRole('button', {name: 'TypeScript for Beginners'})).click();
  expect(onSelect).toHaveBeenCalledWith(4);
});
