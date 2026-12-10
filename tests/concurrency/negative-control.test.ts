import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createTestDb, type TestDb} from '../fixtures/db';
import {newKey, resetFixture} from '../fixtures/data';
import {readOutcome, violations} from './outcome';
import {unsafePurchase} from './unsafe-purchase';

// T7 — NC-1 negative control for AC-ORDER-03. D1 serialises writes, so the safe implementation passing says
// little unless the same detector can be shown to catch an unsafe implementation. Counts are printed as 'NC1 ...'.
const migration = readFileSync('migrations/0001_initial.sql', 'utf8');
const noCheckSql = readFileSync('tests/fixtures/schema-no-check.sql', 'utf8');
const normalize = (s: string) => s.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim();
const CHECK = 'stock INTEGER NOT NULL CHECK (stock >= 0)';

let v1: TestDb; // no CHECK
let v2: TestDb; // real schema with CHECK
beforeAll(async () => {
  v1 = await createTestDb({migrationsSql: noCheckSql});
  v2 = await createTestDb();
}, 240_000);
afterAll(async () => { await v1?.close(); await v2?.close(); }, 60_000);

type Tally = {trials: number; detected: number; negativeStock: number; oversold: number; orphans: number};
async function run(t: TestDb, delayMs: number, trials: number): Promise<Tally> {
  const tally: Tally = {trials, detected: 0, negativeStock: 0, oversold: 0, orphans: 0};
  for (let i = 0; i < trials; i++) {
    await resetFixture(t); // book 2 has stock 1
    const results = await Promise.all([
      unsafePurchase(t, {customerId: 1, bookId: 2, qty: 1, requestKey: newKey()}, delayMs),
      unsafePurchase(t, {customerId: 2, bookId: 2, qty: 1, requestKey: newKey()}, delayMs),
    ]);
    const o = await readOutcome(t, 2, results.filter(r => r === 'ok').length);
    const v = violations(o, 1);
    if (v.length > 0) tally.detected++;
    if (o.stock < 0) tally.negativeStock++;
    if (o.successes > 1) tally.oversold++;
    if (o.orphanOrders > 0) tally.orphans++;
  }
  return tally;
}

describe('NC-1 guard rails', () => {
  it('the no-CHECK schema file is the real migration minus the stock CHECK (cannot drift)', () => {
    expect(normalize(migration)).toContain(CHECK);
    expect(normalize(noCheckSql)).toBe(normalize(migration).replace(CHECK, 'stock INTEGER NOT NULL'));
  });
  it('nothing under src/ references the unsafe code or the no-CHECK schema', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
    walk('src');
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/unsafe-purchase|unsafePurchase|schema-no-check/);
  });
});

describe('NC-1 negative control (counts are observed, not assumed)', () => {
  it('V1: no CHECK + unsafe read-wait-write: the detector catches oversells (delay 25 ms) and the natural race (delay 0) is recorded', async () => {
    const wide = await run(v1, 25, 20);
    const natural = await run(v1, 0, 20);
    console.log('NC1 V1 delay=25ms ' + JSON.stringify(wide));
    console.log('NC1 V1 delay=0ms ' + JSON.stringify(natural));
    expect(wide.detected, 'the detector must catch the unsafe implementation at least once').toBeGreaterThan(0);
  }, 240_000);
  it('V2: CHECK restored + the same unsafe non-batched code: stock never goes negative; orphan orders are recorded', async () => {
    const wide = await run(v2, 25, 20);
    const natural = await run(v2, 0, 20);
    console.log('NC1 V2 delay=25ms ' + JSON.stringify(wide));
    console.log('NC1 V2 delay=0ms ' + JSON.stringify(natural));
    expect(wide.negativeStock).toBe(0);
    expect(natural.negativeStock).toBe(0);
  }, 240_000);
});
