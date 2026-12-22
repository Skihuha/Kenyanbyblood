import { readdir, readFile } from 'node:fs/promises';
import postgres from 'postgres';
import { env } from './env.js';
import { sha } from './crypto.js';

const dir = new URL('../../../db/migrations/', import.meta.url);
/** Applies new migrations once each, in order, one starter at a time. A changed old file stops the start. */
export async function migrate(url = env.databaseUrl) {
  const sql = postgres(url, { max: 1, onnotice: () => {}, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require' });
  try {
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7241983)`;
      await tx`create schema if not exists kbbf_meta`;
      await tx`create table if not exists kbbf_meta.migrations(name text primary key, checksum text not null, at timestamptz not null default now())`;
      const done = new Map((await tx`select name, checksum from kbbf_meta.migrations`).map((r) => [r.name, r.checksum]));
      for (const f of (await readdir(dir)).filter((x) => x.endsWith('.sql')).sort()) {
        const body = await readFile(new URL(f, dir), 'utf8'), sum = sha(body).toString('hex');
        if (done.has(f)) { if (done.get(f) !== sum) throw new Error(`Migration ${f} was changed after it ran. Add a new file instead.`); continue; }
        await tx.unsafe(body); await tx`insert into kbbf_meta.migrations(name,checksum) values (${f},${sum})`;
        console.log('applied', f);
      }
    });
  } finally { await sql.end(); }
}
if (process.argv[1]?.endsWith('migrate.ts')) await migrate();
