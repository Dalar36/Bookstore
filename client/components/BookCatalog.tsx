import {useEffect, useState} from 'react';
import {getBooks, getCategories} from '../api';
import {formatPrice, stockText} from '../format';
import type {Book, Category} from '../types';
import {StatusMessage} from './StatusMessage';

type State = {kind: 'loading'} | {kind: 'error'} | {kind: 'ready'; categories: Category[]; books: Book[]};

export function BookRow({book, onSelect}: {book: Book; onSelect?: (id: number) => void}) {
  return <li>
    {onSelect ? <button type="button" className="link" onClick={() => onSelect(book.id)}>{book.title}</button> : <strong>{book.title}</strong>}
    {' '}<span className="meta">{book.author}</span> <span>{formatPrice(book.priceCents)}</span> <span>{stockText(book.stock)}</span>
  </li>;
}

export function BookCatalog({onSelect}: {onSelect: (id: number) => void}) {
  const [state, setState] = useState<State>({kind: 'loading'});
  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategories(), getBooks()])
      .then(([c, b]) => { if (!cancelled) setState({kind: 'ready', categories: c.categories, books: b.books}); })
      .catch(() => { if (!cancelled) setState({kind: 'error'}); });
    return () => { cancelled = true; };
  }, []);
  if (state.kind === 'loading') return <StatusMessage>Loading catalog…</StatusMessage>;
  if (state.kind === 'error') return <StatusMessage error>Catalog unavailable. Check the API and reload.</StatusMessage>;
  if (state.books.length === 0) return <p>No books in the catalog.</p>;
  const known = new Set(state.categories.map(c => c.id));
  const groups = state.categories.map(c => ({id: c.id, name: c.name, books: state.books.filter(b => b.categoryId === c.id)})).filter(g => g.books.length > 0);
  const other = state.books.filter(b => b.categoryId === undefined || !known.has(b.categoryId));
  if (other.length > 0) groups.push({id: 0, name: 'Other', books: other});
  return <>{groups.map(g => <section key={g.id} aria-labelledby={'cat-' + g.id}>
    <h3 id={'cat-' + g.id}>{g.name}</h3>
    <ul>{g.books.map(b => <BookRow key={b.id} book={b} onSelect={onSelect} />)}</ul>
  </section>)}</>;
}
