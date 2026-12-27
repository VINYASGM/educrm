import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { loadDotEnv } from '../config/env.js';

const { Pool } = pg;

const MIGRATION_LOCK_TIMEOUT_MS = 2_000;
const MIGRATION_STATEMENT_TIMEOUT_MS = 30_000;

export function resolveMigrationUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.DIRECT_URL ?? env.DATABASE_URL;
}

function resolveMigrationsFolder(): string {
  const candidates = [
    fileURLToPath(new URL('./migrations', import.meta.url)),
    resolve(process.cwd(), 'src/db/migrations'),
  ];
  const folder = candidates.find((candidate) => existsSync(candidate));
  if (folder === undefined) {
    throw new Error('Database migrations folder could not be located');
  }
  return folder;
}

function resolveRlsFile(): string {
  const candidates = [
    fileURLToPath(new URL('./rls.sql', import.meta.url)),
    resolve(process.cwd(), 'src/db/rls.sql'),
  ];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (file === undefined) {
    throw new Error('Database RLS SQL file could not be located');
  }
  return file;
}

export async function runMigrations(connectionString?: string): Promise<void> {
  const url = connectionString ?? resolveMigrationUrl();
  if (url === undefined || url.trim() === '') {
    throw new Error('DIRECT_URL or DATABASE_URL is required to run migrations');
  }

  const migrationsFolder = resolveMigrationsFolder();
  const rlsSql = await readFile(resolveRlsFile(), 'utf8');
  const pool = new Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: 15_000,
    options: `-c lock_timeout=${MIGRATION_LOCK_TIMEOUT_MS} -c statement_timeout=${MIGRATION_STATEMENT_TIMEOUT_MS}`,
  });

  try {
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder });
    await pool.query(rlsSql);
  } finally {
    await pool.end();
  }
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }
  const entryPath = resolve(entry);
  const modulePath = fileURLToPath(import.meta.url);
  return process.platform === 'win32'
    ? entryPath.toLowerCase() === modulePath.toLowerCase()
    : entryPath === modulePath;
}

async function main(): Promise<void> {
  try {
    loadDotEnv();
  } catch (error) {
    console.error(
      `Failed to load .env file: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    process.exitCode = 1;
    return;
  }

  try {
    await runMigrations();
    console.info('Database migrations applied');
  } catch (error) {
    console.error(
      `Database migration failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
    process.exitCode = 1;
  }
}

if (isMainModule()) {
  void main();
}
