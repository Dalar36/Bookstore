import {fireEvent, render, screen, within} from '@testing-library/react';
import {expect, it} from 'vitest';
import App from '../../client/App';
import {books, categories, json, offline, stubFetch} from './helpers';

const ok = () => ({
  '/api/health': () => json({status: 'ok', d1: 1}),
  '/api/categories': () => json({categories}),
  '/api/books': () => json({books}),
  '/api/courses': () => json({courses: []}),
});

it('renders the shell, reports the health API result and shows the catalog from the API', async () => {
  const fetchMock = stubFetch(ok());
  render(<App />);
  expect(screen.getByRole('heading', {name: 'Online Bookstore'})).toBeInTheDocument();
  expect(await screen.findByText('Worker and D1 connected (SELECT 1).')).toBeInTheDocument();
  expect(await screen.findByRole('region', {name: 'Databases'})).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.objectContaining({signal: expect.any(AbortSignal)}));
});

it('shows the detail of a selected book', async () => {
  stubFetch({...ok(), '/api/books/4': () => json(books[2])});
  render(<App />);
  fireEvent.click(await screen.findByRole('button', {name: 'TypeScript for Beginners'}));
  expect(await screen.findByRole('heading', {name: 'TypeScript for Beginners', level: 3})).toBeInTheDocument();
  expect(within(screen.getByRole('article')).getByText('Sam Demo')).toBeInTheDocument();
});

it('shows errors instead of inventing a successful connection', async () => {
  stubFetch({'/api/health': offline, '/api/categories': offline, '/api/books': offline, '/api/courses': offline});
  render(<App />);
  const alerts = await screen.findAllByRole('alert');
  expect(alerts.map(a => a.textContent).join(' | ')).toContain('Worker or D1 unavailable');
  expect(alerts.map(a => a.textContent).join(' | ')).toContain('Catalog unavailable');
  expect(alerts.map(a => a.textContent).join(' | ')).toContain('Courses unavailable');
});
