import postgres from 'postgres';
/** One migrated template database; each test file copies it, so files run side by side without touching each other. */
const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:dev@localhost:5433/postgres';
export default async function () {
  const sql = postgres(base, { max: 1, onnotice: () => {} }); const name = `kbbf_tpl_${process.pid}`;
  await sql.unsafe(`create database ${name}`); const url = base.replace(/\/[^/]*$/, '/' + name);
  const x = postgres(url, { max: 1 }); await x.unsafe('create schema extensions; create extension pgcrypto schema extensions'); await x.end(); // as on Supabase
  process.env.DATABASE_URL = url; process.env.LOG = '0'; process.env.NO_RATE_LIMIT = '1'; process.env.TPL = name; process.env.TEST_BASE = base;
  const log = console.log; console.log = () => {}; const { migrate } = await import('../src/migrate.js'); await migrate(url); console.log = log;
  return async () => { const old = await sql`select datname from pg_database where datname like ${name + '%'}`; for (const d of old) await sql.unsafe(`drop database if exists ${d.datname} with (force)`); await sql.end(); };
}
