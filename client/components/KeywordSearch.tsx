import {useRef, useState, type FormEvent} from 'react';
import {ApiError, searchBooks} from '../api';
import type {Book} from '../types';
import {BookRow} from './BookCatalog';
import {StatusMessage} from './StatusMessage';

type State = {kind: 'idle'} | {kind: 'loading'} | {kind: 'error'; message: string} | {kind: 'ready'; q: string; books: Book[]};

export function KeywordSearch({onSelect}: {onSelect: (id: number) => void}) {
  const [q, setQ] = useState('');
  const [state, setState] = useState<State>({kind: 'idle'});
  const seq = useRef(0);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!q.trim() || state.kind === 'loading') return;
    const query = q;
    const mine = ++seq.current;
    setState({kind: 'loading'});
    searchBooks(query)
      .then(r => { if (mine === seq.current) setState({kind: 'ready', q: query, books: r.books}); })
      .catch(err => {
        if (mine !== seq.current) return;
        setState({kind: 'error', message: err instanceof ApiError && err.status === 400 ? err.message : 'Search failed. Try again.'});
      });
  }
  return <>
    <form onSubmit={submit}>
      <label htmlFor="search-q">Search title or author</label>{' '}
      <input id="search-q" value={q} maxLength={48} onChange={e => setQ(e.target.value)} />{' '}
      <button type="submit" disabled={state.kind === 'loading'}>Search</button>
    </form>
    {state.kind === 'loading' && <StatusMessage>Searching…</StatusMessage>}
    {state.kind === 'error' && <StatusMessage error>{state.message}</StatusMessage>}
    {state.kind === 'ready' && (state.books.length === 0
      ? <p>{'No books match "' + state.q + '".'}</p>
      : <ul aria-label="Search results">{state.books.map(b => <BookRow key={b.id} book={b} onSelect={onSelect} />)}</ul>)}
  </>;
}
