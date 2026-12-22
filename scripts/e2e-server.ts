/** A fresh, seeded database and a running app for the browser tests, with one signed-in session per kind of user. */
import { mkdirSync, writeFileSync } from 'node:fs';
import postgres from 'postgres';
const base = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:dev@localhost:5433/postgres', port = process.env.PORT ?? '8090', name = 'kbbf_e2e';
const admin = postgres(base, { max: 1, onnotice: () => {} }); await admin.unsafe(`drop database if exists ${name} with (force)`); await admin.unsafe(`create database ${name}`); await admin.end();
process.env.DATABASE_URL = base.replace(/\/[^/]*$/, '/' + name); process.env.PORT = port; process.env.PUBLIC_URL = `http://localhost:${port}`; process.env.LOG = '0'; process.env.NO_RATE_LIMIT = '1'; process.env.SEED_PASSWORD ??= 'maziwa-lala-treni-7';
{ const x = postgres(process.env.DATABASE_URL, { max: 1 }); await x.unsafe('create schema extensions; create extension pgcrypto schema extensions'); await x.end(); } // as on Supabase
const { migrate } = await import('../apps/server/src/migrate.js'); await migrate(process.env.DATABASE_URL); await (await import('../apps/server/src/seed.js')).seedOnce();
const db = await import('../apps/server/src/db.js'), { pepper } = await import('../apps/server/src/crypto.js'); mkdirSync('e2e/.auth', { recursive: true });
await db.asSystem(async (tx) => { for (const u of await tx`select user_id, email, role from bms.users where role<>'SYSTEM'`) { const key = u.email?.split('@')[0] ?? 'donor', token = `e2e-${key}`;
  await tx`insert into bms.app_sessions(user_id,token_hash,mfa_passed,absolute_expiry,reauth_at) values (${u.user_id},${pepper(token)},true,now()+interval '1 day',now()+interval '10 hours')`;
  writeFileSync(`e2e/.auth/${key}.json`, JSON.stringify({ cookies: [{ name: '__Host-kbbf', value: token, domain: 'localhost', path: '/', expires: -1, httpOnly: true, secure: true, sameSite: 'Lax' }], origins: [] })); } });
await import('../apps/server/src/web.js');
