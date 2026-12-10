import {useEffect, useState} from 'react';
import {getHealth} from './api';
import {BookCatalog} from './components/BookCatalog';
import {BookDetail} from './components/BookDetail';
import {CourseTextbooks} from './components/CourseTextbooks';
import {KeywordSearch} from './components/KeywordSearch';
import {StatusMessage} from './components/StatusMessage';

export default function App() {
  const [health, setHealth] = useState<'loading' | 'ok' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setHealth('loading');
    getHealth(controller.signal).then(() => { if (!controller.signal.aborted) setHealth('ok'); })
      .catch(() => { if (!controller.signal.aborted) setHealth('error'); });
    return () => controller.abort();
  }, [attempt]);
  return <>
    <header><div className="container"><p className="eyebrow">Database Theory &amp; Application · 2026</p><h1>Online Bookstore</h1><p>Catalog, keyword search and course textbooks</p></div></header>
    <main className="container">
      <section aria-labelledby="health"><h2 id="health">Environment check</h2>
        <StatusMessage error={health === 'error'}>{health === 'loading' ? 'Checking Worker and D1…' : health === 'ok' ? 'Worker and D1 connected (SELECT 1).' : 'Worker or D1 unavailable. Check the local terminal and retry.'}</StatusMessage>
        <button disabled={health === 'loading'} onClick={() => setAttempt(n => n + 1)}>Check again</button>
      </section>
      <section aria-labelledby="search"><h2 id="search">Search</h2><KeywordSearch onSelect={setSelectedId} /></section>
      <section aria-labelledby="catalog"><h2 id="catalog">Catalog</h2><BookCatalog onSelect={setSelectedId} /></section>
      <section aria-labelledby="detail"><h2 id="detail">Book details</h2><BookDetail id={selectedId} /></section>
      <section aria-labelledby="courses"><h2 id="courses">Course textbooks</h2><CourseTextbooks /></section>
    </main><footer className="container">Synthetic data only · D1 is the source of truth</footer>
  </>;
}
