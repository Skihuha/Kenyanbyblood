import postgres from 'postgres';
import { env } from './env.js';

const make = (max: number) => postgres(env.databaseUrl, {
  max, idle_timeout: 60, connect_timeout: 15, onnotice: () => {},
  prepare: !/:6543\b/.test(env.databaseUrl), // Supabase's transaction pooler cannot keep prepared statements
  ssl: /localhost|127\.0\.0\.1/.test(env.databaseUrl) ? false : 'require',
  types: {
    date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    numeric: { to: 1700, from: [1700, 20], serialize: (x: number) => String(x), parse: Number },
  },
});
export const sql = make(Number(process.env.DB_POOL ?? 10));
export const listener = () => make(1);
export type Tx = postgres.TransactionSql<{ date: string; numeric: number }>;
export type Row = Record<string, any>;
export type DbRole = 'bms_staff' | 'bms_donor' | 'bms_knbts';
export interface Who { user_id?: string | null; role?: string | null; centre_id?: string | null; session_id?: string | null; ip?: string | null }

/** Every query in the product goes through here: a restricted database role and the caller's identity, both undone at commit. */
export function withCtx<T>(role: DbRole, who: Who, fn: (tx: Tx) => Promise<T>, system = false): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config('role',${role},true), set_config('app.user_id',${who.user_id ?? ''},true), set_config('app.role',${who.role ?? ''},true),
      set_config('app.centre_id',${who.centre_id ?? ''},true), set_config('app.session_id',${who.session_id ?? ''},true), set_config('app.ip',${who.ip ?? ''},true),
      set_config('app.system',${system ? 'on' : ''},true)`;
    return fn(tx as unknown as Tx);
  }) as Promise<T>;
}
export const asSystem = <T>(fn: (tx: Tx) => Promise<T>, who: Who = {}) => withCtx('bms_staff', who, fn, true);
/** Runs part of a person's transaction as the system, for automatic steps such as messaging a donor the person may not identify. */
export async function elevated<T>(tx: Tx, fn: () => Promise<T>): Promise<T> {
  const [was] = await tx`select coalesce(current_setting('app.system',true),'') as v`;
  await tx`select set_config('app.system','on',true)`;
  const r = await fn();
  await tx`select set_config('app.system',${was!.v},true)`; // nested calls must not switch their caller off
  return r;
}
export const annotate = (tx: Tx, justification: string, action: 'OVERRIDE' | '' = '') =>
  tx`select set_config('app.justification',${justification},true), set_config('app.audit_action',${action},true)`;
export const settings = async (tx: Tx) => Object.fromEntries((await tx`select key,value from bms.settings`).map((r) => [r.key, r.value])) as Row;
export const publish = (tx: Tx, topic: string) => tx`select pg_notify('bms', ${topic})`;
