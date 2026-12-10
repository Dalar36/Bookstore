// Local-only test database helpers. The state is always a local persisted D1 directory,
// opened as a real D1 binding through wrangler's getPlatformProxy. Never --remote, never Cloudflare.
import {spawnSync} from 'node:child_process';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {getPlatformProxy} from 'wrangler';

export type Bind = string | number | null;
export type Statement = {
  bind(...values: Bind[]): Statement;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{results: T[]}>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
};
export type D1Like = {prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown[]>};

// Child tables first (foreign-key safe). reset() only touches tables that exist in the migrated state.
export const TABLES = ['sales_daily', 'processed_events', 'order_events', 'order_items', 'orders', 'course_books', 'courses', 'books', 'customers', 'categories'] as const;
export type Table = (typeof TABLES)[number];

export type TestDb = {
  db: D1Like;
  run(sql: string, ...values: Bind[]): Promise<void>;
  rows<T = Record<string, unknown>>(sql: string, ...values: Bind[]): Promise<T[]>;
  count(table: Table): Promise<number>;
  reset(): Promise<void>;
  script(sql: string): Promise<void>;
  close(): Promise<void>;
};
export type FreshDb = TestDb & {applyFile(path: string): void};

// Splits a simple script (no semicolons inside string literals) into statements; strips -- comment lines.
export const splitStatements = (sql: string) =>
  sql.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n').split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);

// Attach to an already migrated local state directory (for example a running test worker's).
// wrangler persists D1 under <state>/v3; getPlatformProxy needs that exact directory.
export async function openTestDb(configPath: string, stateRoot: string, cleanup?: () => Promise<void>): Promise<TestDb> {
  const proxy = await getPlatformProxy<{DB: unknown}>({configPath, persist: {path: join(stateRoot, 'v3')}});
  const db = proxy.env.DB as unknown as D1Like;
  const run = async (sql: string, ...values: Bind[]) => { await db.prepare(sql).bind(...values).run(); };
  const rows = async <T = Record<string, unknown>>(sql: string, ...values: Bind[]) =>
    (await db.prepare(sql).bind(...values).all<T>()).results;
  return {
    db, run, rows,
    async count(table: Table) {
      if (!TABLES.includes(table)) throw new Error('unknown table');
      const r = await db.prepare('SELECT COUNT(*) AS n FROM ' + table).first<{n: number}>();
      return r?.n ?? -1;
    },
    async reset() {
      const have = new Set((await rows<{name: string}>("SELECT name FROM sqlite_master WHERE type = 'table'")).map(r => r.name));
      for (const t of TABLES) if (have.has(t)) await run('DELETE FROM ' + t);
    },
    async script(sql: string) { for (const s of splitStatements(sql)) await run(s); },
    async close() { await proxy.dispose(); if (cleanup) await cleanup(); },
  };
}

// Fresh temp state: apply the real migrations with the local wrangler CLI, then open it.
// migrationsSql (test-only, used by the negative control) replaces the repository migrations with one SQL file.
export async function createTestDb(opts: {migrationsSql?: string} = {}): Promise<FreshDb> {
  const repo = resolve('.');
  const dir = await mkdtemp(join(repo, '.integration-db-'));
  let migrationsDir = join(repo, 'migrations');
  if (opts.migrationsSql) {
    migrationsDir = join(dir, 'migrations');
    await mkdir(migrationsDir);
    await writeFile(join(migrationsDir, '0001_initial.sql'), opts.migrationsSql);
  }
  const state = join(dir, 'state');
  const configPath = join(dir, 'wrangler.json');
  await writeFile(configPath, JSON.stringify({
    name: 'bookstore-schema-test',
    compatibility_date: '2025-11-15',
    d1_databases: [{
      binding: 'DB',
      database_name: 'bookstore-test',
      database_id: '00000000-0000-0000-0000-000000000002',
      migrations_dir: migrationsDir,
    }],
  }));
  const args = [resolve('node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply', 'DB',
    '--local', '--config', configPath, '--persist-to', state];
  if (!args.includes('--local') || args.includes('--remote')) throw new Error('local-only guard');
  const res = spawnSync(process.execPath, args, {
    cwd: dir, encoding: 'utf8', input: 'y\n', timeout: 120_000,
    env: {...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false'},
  });
  const cleanup = () => rm(dir, {recursive: true, force: true, maxRetries: 3, retryDelay: 200});
  if (res.status !== 0) {
    await cleanup();
    throw new Error('migrations apply failed (exit ' + res.status + '): ' + res.stdout + res.stderr);
  }
  const t = await openTestDb(configPath, state, cleanup);
  // Applies a SQL file with the real local CLI (wrangler d1 execute --local), as a student would.
  const applyFile = (path: string) => {
    const a = [resolve('node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'DB', '--local', '--config', configPath, '--persist-to', state, '--file', resolve(path)];
    if (!a.includes('--local') || a.includes('--remote')) throw new Error('local-only guard');
    const r = spawnSync(process.execPath, a, {cwd: dir, encoding: 'utf8', input: 'y\n', timeout: 120_000, env: {...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false'}});
    if (r.status !== 0) throw new Error('d1 execute failed (exit ' + r.status + '): ' + r.stdout + r.stderr);
  };
  return Object.assign(t, {applyFile});
}
