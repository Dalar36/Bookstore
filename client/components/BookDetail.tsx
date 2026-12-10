import {useEffect, useState} from 'react';
import {ApiError, getBook} from '../api';
import {formatPrice, stockText} from '../format';
import type {Book} from '../types';
import {StatusMessage} from './StatusMessage';

type State = {kind: 'loading'} | {kind: 'error'; message: string} | {kind: 'ready'; book: Book};

export function BookDetail({id}: {id: number | null}) {
  const [state, setState] = useState<State>({kind: 'loading'});
  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    setState({kind: 'loading'});
    getBook(id)
      .then(book => { if (!cancelled) setState({kind: 'ready', book}); })
      .catch(err => { if (!cancelled) setState({kind: 'error', message: err instanceof ApiError && err.status === 404 ? err.message : 'Book unavailable. Try again.'}); });
    return () => { cancelled = true; };
  }, [id]);
  if (id === null) return <p>Select a book to see its details.</p>;
  if (state.kind === 'loading') return <StatusMessage>Loading book…</StatusMessage>;
  if (state.kind === 'error') return <StatusMessage error>{state.message}</StatusMessage>;
  const {book} = state;
  return <article>
    <h3>{book.title}</h3>
    <p>{book.author}</p>
    <p><span>{formatPrice(book.priceCents)}</span> · <span>{stockText(book.stock)}</span></p>
    {book.description && <p>{book.description}</p>}
  </article>;
}
