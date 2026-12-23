import postgres from 'postgres';
import { env } from './env.js';
/** Starts the real system empty. The practice data is moved aside, not deleted: its schemas are renamed and closed to the app.
 *  Runs once for each new value of START_FRESH, for example START_FRESH=launch-2027-01-05. */
export async function startFresh(mark = process.env.START_FRESH ?? '', url = env.databaseUrl) {
  if (!mark) return false; if (!/^[a-z0-9-]{6,40}$/.test(mark)) throw new Error('START_FRESH must be 6 to 40 small letters, digits or dashes, for example launch-2027-01-05.');
  const sql = postgres(url, { max: 1, onnotice: () => {}, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require' });
  try {
    return await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7241983)`; await tx`create schema if not exists kbbf_history`; await tx`create table if not exists kbbf_history.fresh_starts(mark text primary key, at timestamptz not null default now(), put_aside text)`;
      if ((await tx`select 1 from kbbf_history.fresh_starts where mark=${mark}`).length) return false;
      if (process.env.NODE_ENV === 'production' && (!env.adminEmail || env.adminPassword.length < 12)) throw new Error('START_FRESH also needs FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD (12 or more characters), or nobody could sign in. Nothing was moved.');
      const [old] = await tx`select 1 from pg_namespace where nspname='bms'`, tail = '_practice_' + new Date().toISOString().replace(/\D/g, '').slice(0, 14);
      if (old) for (const s of ['bms', 'donor_api', 'knbts_api', 'kbbf_meta']) if ((await tx`select 1 from pg_namespace where nspname=${s}`).length) { await tx.unsafe(`revoke all on schema ${s} from public, bms_staff, bms_donor, bms_knbts`); await tx.unsafe(`alter schema ${s} rename to ${s}${tail}`); }
      await tx`insert into kbbf_history.fresh_starts(mark,put_aside) values (${mark},${old ? tail : null})`; console.log(old ? `practice data moved aside (schemas ending ${tail})` : 'nothing to move aside'); return !!old;
    });
  } finally { await sql.end(); }
}
