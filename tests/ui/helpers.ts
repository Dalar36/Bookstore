import {vi} from 'vitest';

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
export const pending = () => new Promise<Response>(() => {});
export const offline = () => Promise.reject(new Error('offline'));

// Fake fetch routed by exact request path; every call gets a fresh Response. Unknown paths fail the test.
export function stubFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const handler = routes[url];
    if (!handler) throw new Error('unexpected fetch ' + url);
    return handler();
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

export const categories = [{id: 1, name: 'Databases'}, {id: 2, name: 'Programming'}];
export const books = [
  {id: 1, categoryId: 1, title: 'Database Fundamentals', author: 'Alex Example', priceCents: 2500, stock: 5, description: 'Relational models and beginner SQL'},
  {id: 2, categoryId: 1, title: 'Practical Database Indexing', author: 'Mira Sample', priceCents: 3200, stock: 0},
  {id: 4, categoryId: 2, title: 'TypeScript for Beginners', author: 'Sam Demo', priceCents: 2400, stock: 8},
];
