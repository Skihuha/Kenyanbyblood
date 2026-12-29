import '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ABSOLUTE_HOURS, DB_CODES, type ErrorCode, IDLE_MINUTES, type Permission, type Role, can, cleanBagId, errorText } from '@kbbf/shared';
import { env } from './env.js';
import { type Row, type Tx, asSystem, withCtx } from './db.js';
import { pepper, sha } from './crypto.js';
import { tellAdmin } from './notify.js';

/** Sends the browser to another page once the work is committed. */
export class Go { constructor(public url: string) {} }
export class Fail extends Error { constructor(public code: ErrorCode, public extra: Row = {}) { super(code); } }
export interface User { user_id: string; role: Role; full_name: string; centre_id: string | null; session_id: string; mfa_passed: boolean; mfa_required: boolean; reauth_at: string | null; language: 'en' | 'sw' }
export interface C<B = any> { tx: Tx; user: User; body: B; p: Row; q: Row; req: FastifyRequest; reply: FastifyReply; ip: string }
type Access = Permission | 'public' | 'session';
export interface Route<Z extends z.ZodType = z.ZodType> {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'; url: string; perm: Access; body?: Z;
  /** Which database door: donor routes can never reach clinical tables, oversight can only read totals. */
  door?: 'staff' | 'donor' | 'knbts' | 'system'; reauth?: boolean; idempotent?: boolean; limit?: number; background?: boolean;
  handler: (c: C<z.output<Z>>) => Promise<unknown>;
}
export const routes: Route<any>[] = [];
export function route<Z extends z.ZodType>(r: Route<Z>) { routes.push(r); }

export const COOKIE = '__Host-kbbf';
export const setCookie = (reply: FastifyReply, tok: string, role: Role) => reply.setCookie(COOKIE, tok, { path: '/', httpOnly: true, secure: true, sameSite: 'lax', ...(role === 'DONOR' ? { maxAge: 90 * 86400 } : {}) });

export async function readSession(tok: string | undefined, touch: boolean): Promise<User | null> {
  if (!tok) return null;
  return asSystem(async (tx) => {
    const [s] = await tx`select s.session_id, s.mfa_passed, s.reauth_at, s.last_seen_at, s.absolute_expiry, u.user_id, u.role, u.full_name, u.centre_id, u.mfa_required, u.language
      from bms.app_sessions s join bms.users u using(user_id) where s.token_hash=${pepper(tok)} and s.ended_at is null and u.is_active`;
    if (!s) return null;
    const idle = Date.now() - new Date(s.last_seen_at).getTime() > IDLE_MINUTES[s.role as Role] * 60_000;
    if (idle || new Date(s.absolute_expiry).getTime() < Date.now()) { await tx`update bms.app_sessions set ended_at=now(), end_reason='TIMEOUT' where session_id=${s.session_id}`; return null; }
    if (touch && Date.now() - new Date(s.last_seen_at).getTime() > 15_000) await tx`update bms.app_sessions set last_seen_at=now() where session_id=${s.session_id}`;
    return s as unknown as User;
  });
}
export async function openSession(tx: Tx, u: { user_id: string; role: Role }, tok: string, req: FastifyRequest, mfa: boolean) {
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 300);
  await tx`insert into bms.app_sessions(user_id,token_hash,mfa_passed,ip,user_agent,device_type,absolute_expiry)
    values (${u.user_id},${pepper(tok)},${mfa},${req.ip},${ua},${/iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|Android/.test(ua) ? 'Phone' : 'Computer'},now()+make_interval(hours => ${ABSOLUTE_HOURS[u.role]}))`;
}

const buckets = new Map<string, { n: number; until: number }>();
export function limit(key: string, max: number, minutes = 15) {
  if (process.env.NO_RATE_LIMIT === '1' && !env.prod) return;
  const now = Date.now(); if (buckets.size > 20_000) for (const [k, b] of buckets) if (b.until < now) buckets.delete(k);
  const b = buckets.get(key); if (!b || b.until < now) { buckets.set(key, { n: 1, until: now + minutes * 60_000 }); return; }
  if (++b.n > max) throw new Fail('RATE_LIMITED');
}

/** Work done without signal that the server cannot accept. Both versions are kept and an administrator decides. */
const RETRY = new Set<ErrorCode>(['UNAUTHENTICATED', 'MFA_NEEDED', 'REAUTH', 'RATE_LIMITED', 'SERVER', 'FORBIDDEN']); // everything else is final, so it is kept for a person to decide
async function keepConflict(user: User, req: FastifyRequest, body: Row, code: ErrorCode, key: string) {
  const { id_number: _id, phone: _p, ...safe } = body ?? {};
  await withCtx('bms_staff', { ...user, ip: req.ip }, async (tx) => {
    const [dup] = await tx`select 1 from bms.discrepancies where kind='SYNC_CONFLICT' and payload->>'key'=${key}`; if (dup) return;
    await tx`insert into bms.discrepancies(kind,bag_id,payload) values ('SYNC_CONFLICT',${typeof safe.bag_id === 'string' ? cleanBagId(safe.bag_id).slice(0, 30) : null},
      ${tx.json({ key, code, action: req.routeOptions.url ?? '', path: req.url, by: user.full_name, device_time: String(req.headers['x-client-time'] ?? ''), device_version: safe })})`;
    await tellAdmin(tx, 'admin.sync_conflict', 'conflict:' + key, `Offline work by ${user.full_name} needs a decision: ${errorText(code).message}`, '/admin/discrepancies');
  });
}

export function translate(err: any): Fail | null {
  if (err instanceof Fail) return err;
  if (err?.code === '23505') {
    const c = String(err.constraint_name ?? '');
    if (c === 'blood_bags_pkey') return new Fail('BAG_DUPLICATE'); if (c.includes('national_id')) return new Fail('ID_EXISTS');
    if (c.includes('phone')) return new Fail('PHONE_EXISTS'); if (c.includes('email')) return new Fail('EMAIL_EXISTS');
    if (c.startsWith('donor_queue_entries')) return new Fail('IN_QUEUE'); return new Fail('STATE');
  }
  if (err?.code === '23514' && err.constraint_name === 'cleared_requires_safe_readings') return new Fail('NOT_CLEARABLE');
  if (err?.code === '23514' || err?.code === '23503' || err?.code === '22P02') return new Fail('INVALID');
  const known = err?.code && DB_CODES[err.code]; return known ? new Fail(known) : null;
}

export async function mount(app: FastifyInstance) {
  for (const r of routes) {
    const write = r.method !== 'GET';
    app.route({ method: r.method, url: '/api/v1' + r.url, handler: async (req, reply) => {
      let user: User | null = null; let body: any;
      const key = String(req.headers['idempotency-key'] ?? '');
      const lang = () => (user?.role === 'DONOR' || !user) && req.headers['accept-language']?.startsWith('sw') ? 'sw' as const : 'en' as const;
      const send = (f: Fail) => { const t = errorText(f.code, lang()); return reply.code(t.status).send({ code: t.code, message: t.message, action: t.action, ...f.extra, requestId: req.id }); };
      try {
        if (write) { // another site cannot set this header, and the browser tells us where the page came from
          if (req.headers['x-kbbf'] !== '1') throw new Fail('FORBIDDEN');
          const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host && o !== new URL(env.publicUrl).origin && env.prod) throw new Fail('FORBIDDEN');
        }
        if (r.limit) limit(`${r.url}:${req.ip}`, r.limit * 5); // generous, because a whole drive can share one mobile network address
        if (r.perm !== 'public') {
          user = await readSession(req.cookies[COOKIE], !r.background && req.headers['x-background'] !== '1');
          if (!user) throw new Fail('UNAUTHENTICATED');
          if (r.perm !== 'session') {
            if (user.mfa_required && !user.mfa_passed) throw new Fail('MFA_NEEDED');
            if (!can(user.role, r.perm)) {
              const u = user; await asSystem((tx) => tx`insert into bms.access_refusals(user_id,role,method,route) values (${u.user_id},${u.role},${r.method},${r.url})`); throw new Fail('FORBIDDEN');
            }
          }
          if (r.reauth && !(user.reauth_at && Date.now() - new Date(user.reauth_at).getTime() < 5 * 60_000)) throw new Fail('REAUTH');
        }
        if (r.body) {
          const v = r.body.safeParse(req.body ?? {});
          if (!v.success) throw new Fail('INVALID', { fields: Object.fromEntries(v.error.issues.map((i: z.core.$ZodIssue) => [i.path.join('.') || '_', i.message])) });
          body = v.data;
        }
        const idem = write && r.idempotent !== false && r.perm !== 'public' && r.perm !== 'session';
        if (idem && !z.guid().safeParse(key).success) throw new Fail('INVALID', { fields: { 'Idempotency-Key': 'missing' } });
        const door = r.door ?? 'staff', who = { ...user, ip: req.ip };
        const work = async (tx: Tx) => {
          const c: C = { tx, user: user!, body, p: req.params as Row, q: req.query as Row, req, reply, ip: req.ip };
          if (!idem) return r.handler(c);
          const t = String(req.headers['x-client-time'] ?? '');
          const [cmd] = await tx`select * from bms.begin_command(${key},${r.method + ' ' + req.url},${sha(JSON.stringify(req.body ?? {}))},${/^\d{4}-/.test(t) ? t : null})`;
          if (!cmd!.fresh) { if (!cmd!.same) throw new Fail('KEY_REUSED'); return cmd!.body; }
          const out = (await r.handler(c)) ?? { ok: true };
          await tx`select bms.finish_command(${key},200,${tx.json(out as any)})`;
          return out;
        };
        const out = door === 'system' ? await asSystem(work, who) : await withCtx(door === 'donor' ? 'bms_donor' : door === 'knbts' ? 'bms_knbts' : 'bms_staff', who, work);
        if (reply.sent) return reply; if (out instanceof Go) return reply.redirect(out.url.startsWith('/') ? env.basePath + out.url : out.url, 303);
        return reply.send(out ?? { ok: true });
      } catch (e: any) {
        const f = translate(e);
        if (!f) { req.log.error({ reqId: req.id, code: e?.code, where: e?.routine, msg: env.prod ? undefined : e?.message, stack: env.prod ? String(e?.stack).split('\n').slice(1, 6) : e?.stack }, 'request failed'); return send(new Fail('SERVER')); }
        if (user && write && req.headers['x-offline'] === '1' && !RETRY.has(f.code)) { await keepConflict(user, req, req.body as Row, f.code, key); f.extra = { ...f.extra, conflict: true }; }
        return send(f);
      }
    } });
  }
}
