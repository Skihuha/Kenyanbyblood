import { HOME, PERMISSIONS, type Role, S, ageOn, can, cleanPhone, errorText, FORM_VERSION, formLeft, questionnaireFlags } from '@kbbf/shared';
import { type C, COOKIE, Fail, Go, openSession, readSession, route, setCookie } from '../http.js';
import { checkPassword, encrypt, hashPassword, idHash, pepper, readTicket, same, sha, sixDigits, ticket, token, weakPassword } from '../crypto.js';
import { type Row, type Tx } from '../db.js';
import { invented, link, tellAdmin, tellDonor } from '../notify.js';
import { env } from '../env.js';
import { type GooglePerson, type Trip, begin, finish, googleOn, safeNext, seal, unseal } from '../google.js';

const minLen = (r: Role) => (r === 'DONOR' ? 10 : 12);
const find = async (tx: Tx, id: string) => {
  const phone = cleanPhone(id);
  const [u] = await tx`select u.*, c.password_hash from bms.users u left join bms.user_credentials c using(user_id)
    where u.role<>'SYSTEM' and (u.email=${id.toLowerCase()} or (u.phone_number=${phone ?? ''} and u.role='DONOR'))`; return u;
};
const setPassword = async (tx: Tx, user_id: string, p: string) => tx`insert into bms.user_credentials(user_id,password_hash,password_changed_at) values (${user_id},${await hashPassword(p)},now())
  on conflict (user_id) do update set password_hash=excluded.password_hash, password_changed_at=now()`;
export const endSessions = (tx: Tx, user_id: string, reason: string, except: string | null = null) =>
  tx`update bms.app_sessions set ended_at=now(), end_reason=${reason} where user_id=${user_id} and ended_at is null and session_id is distinct from ${except}`;
/** Administrators and oversight also type a code sent to their email, once email really sends (D12).
 *  Invented accounts on a practice system have no inbox, so a password is enough for them there and only there. */
const needsCode = (u: Row) => !!u.mfa_required && !!u.email && env.emailCodes && !(env.testSystem && invented(u.email));

async function start(c: C, u: Row, trusted = false) {
  const t = token(), code = !trusted && needsCode(u); await openSession(c.tx, u as any, t, c.req, !code); setCookie(c.reply, t, u.role);
  await c.tx`insert into bms.login_attempts(identifier_hash,user_id,success,ip,user_agent) values (${pepper(u.user_id)},${u.user_id},true,${c.ip},${String(c.req.headers['user-agent'] ?? '').slice(0, 300)})`;
  return { next: code ? 'code' : 'home', role: u.role, ...(code ? await emailCode(c, u) : {}) };
}
/** A code sent less than a minute ago still works, so signing in again does not send another. */
async function emailCode(c: C, u: Row) { try { return demoMail(await sendCode(c, 'SIGN_IN', u.user_id, u, { email: u.email }, 40)); } catch (e) { if (e instanceof Fail && e.code === 'CODE_WAIT') return {}; throw e; } }

/** One code a minute, five a day per number, and a daily total across the system so nobody can run up the SMS bill. */
async function sendCode(c: C, purpose: string, subject: string, user: Row | null, to: { phone?: string | null; email?: string | null }, daily = 5) {
  const { tx } = c, h = pepper(purpose + subject);
  const [n] = await tx`select count(*)::int n, max(created_at) as last from bms.one_time_codes where subject_hash=${h} and created_at>now()-interval '24 hours'`;
  if (n!.last && Date.now() - new Date(n!.last).getTime() < 60_000) throw new Fail('CODE_WAIT');
  if (n!.n >= daily) throw new Fail('RATE_LIMITED');
  const code = sixDigits();
  const [row] = await tx`insert into bms.one_time_codes(purpose,subject_hash,code_hash,expires_at) values (${purpose},${h},${pepper(code + subject)},now()+interval '10 minutes') returning code_id`;
  const text = `Your KBBF code is ${code}. It works for 10 minutes. Never share it.`;
  await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params) values (${'code:' + row!.code_id},${user?.user_id ?? null},${to.phone ? 'SMS' : 'EMAIL'},'auth.code',${tx.json({ text, to: to.phone ?? to.email ?? '' })})`;
  return code;
}
/** Wrong guesses are counted even though the request itself is refused, so the count is returned rather than thrown. */
async function useCode(tx: Tx, purpose: string, subject: string, code: string) {
  const [k] = await tx`select * from bms.one_time_codes where subject_hash=${pepper(purpose + subject)} and purpose=${purpose} and used_at is null and expires_at>now() order by created_at desc limit 1 for update`;
  if (!k || k.attempts >= 5) return false;
  if (!same(k.code_hash, pepper(code + subject))) { await tx`update bms.one_time_codes set attempts=attempts+1 where code_id=${k.code_id}`; return false; }
  await tx`update bms.one_time_codes set used_at=now() where code_id=${k.code_id}`; return true;
}
/** Answers with an error but still commits, so failed attempts are remembered. */
function refuse(c: C, code: 'CODE_WRONG' | 'LOGIN_FAILED' | 'LOCKED' | 'PHONE_EXISTS') {
  const t = errorText(code, c.req.headers['accept-language']?.startsWith('sw') ? 'sw' : 'en');
  c.reply.code(t.status); return { code: t.code, message: t.message, action: t.action };
}

route({ method: 'POST', url: '/auth/login', perm: 'public', door: 'system', limit: 30, body: S.login, handler: async (c) => {
  const { tx, body } = c, u = await find(tx, body.identifier);
  if (u?.locked_until && new Date(u.locked_until) > new Date()) return refuse(c, 'LOCKED');
  const ok = await checkPassword(body.password, u?.is_active ? u.password_hash : null);
  if (!ok) {
    await tx`insert into bms.login_attempts(identifier_hash,user_id,success,reason,ip,user_agent) values (${pepper(body.identifier.toLowerCase())},${u?.user_id ?? null},false,'PASSWORD',${c.ip},${String(c.req.headers['user-agent'] ?? '').slice(0, 300)})`;
    if (!u) return refuse(c, 'LOGIN_FAILED');
    const [r] = await tx`update bms.users set failed_login_count=case when locked_until<now() then 1 else failed_login_count+1 end,
      locked_until=case when (case when locked_until<now() then 1 else failed_login_count+1 end)>=5 then now()+interval '15 minutes' end where user_id=${u.user_id} returning failed_login_count`;
    if (r!.failed_login_count >= 5) { await tellAdmin(tx, 'admin.locked_account', `lock:${u.user_id}:${Date.now()}`, `${u.role === 'DONOR' ? 'A donor account' : u.full_name + "'s account"} was locked after five wrong passwords.`, '/admin/people'); return refuse(c, 'LOCKED'); }
    return refuse(c, 'LOGIN_FAILED');
  }
  if (u!.failed_login_count) await tx`update bms.users set failed_login_count=0, locked_until=null where user_id=${u!.user_id}`;
  return start(c, u!);
} });

route({ method: 'POST', url: '/auth/email-code', perm: 'session', door: 'system', limit: 30, body: S.code, handler: async (c) => {
  const { tx, user, body } = c, [u] = await tx`select locked_until from bms.users where user_id=${user.user_id} for update`; if (u!.locked_until && new Date(u!.locked_until) > new Date()) return refuse(c, 'LOCKED');
  if (!(await useCode(tx, 'SIGN_IN', user.user_id, body.code.replace(/\s/g, '')))) {
    const [r] = await tx`update bms.users set failed_login_count=failed_login_count+1, locked_until=case when failed_login_count+1>=5 then now()+interval '15 minutes' end where user_id=${user.user_id} returning failed_login_count`;
    if (r!.failed_login_count >= 5) { await endSessions(tx, user.user_id, 'LOCKED'); return refuse(c, 'LOCKED'); } return refuse(c, 'CODE_WRONG');
  }
  await tx`update bms.users set failed_login_count=0, locked_until=null where user_id=${user.user_id}`;
  await tx`update bms.app_sessions set mfa_passed=true where session_id=${user.session_id}`; return { next: 'home', role: user.role };
} });
route({ method: 'POST', url: '/auth/email-code/resend', perm: 'session', door: 'system', limit: 20, body: S.empty, handler: async (c) => { const [u] = await c.tx`select user_id, email from bms.users where user_id=${c.user.user_id}`; return demoMail(await sendCode(c, 'SIGN_IN', u!.user_id, u!, { email: u!.email }, 40)); } });

// ── Sign in with Google ──
const TRIP = '__Host-kbbf-g', NEW = '__Host-kbbf-r', short = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' as const, maxAge: 1800 };
route({ method: 'GET', url: '/auth/google/start', perm: 'public', door: 'system', limit: 60, handler: async ({ q, reply }) => {
  if (!googleOn()) throw new Fail('NOT_FOUND'); const { url, cookie } = begin(q.mode === 'link' ? 'link' : 'in', safeNext(q.next)); reply.setCookie(TRIP, cookie, short); return new Go(url);
} });
const identify = (tx: Tx, g: GooglePerson, user_id: string) => tx`insert into bms.user_identities(provider,subject,user_id,email) values ('GOOGLE',${g.sub},${user_id},${g.email})`;
route({ method: 'GET', url: '/auth/google/callback', perm: 'public', door: 'system', limit: 60, handler: async (c) => {
  const { tx, q, req, reply } = c, trip = unseal<Trip>(req.cookies[TRIP]); reply.clearCookie(TRIP, short);
  const back = (why: string) => new Go(`/login?google=${why}`); if (!trip || q.state !== trip.state || !q.code) return back('failed');
  const g = await finish(trip, String(q.code)); if (!g) return back('failed');
  const [known] = await tx`update bms.user_identities set last_used_at=now(), email=${g.email} where provider='GOOGLE' and subject=${g.sub} returning user_id`;
  if (trip.mode === 'link') { // from "My account", while signed in
    const me = await readSession(req.cookies[COOKIE], false); if (!me || (me.mfa_required && !me.mfa_passed)) return back('failed');
    if (known && known.user_id !== me.user_id) return new Go(accountPage(me.role) + '&google=taken');
    if (!known) { if ((await tx`select 1 from bms.user_identities where provider='GOOGLE' and user_id=${me.user_id}`).length) return new Go(accountPage(me.role) + '&google=other'); await identify(tx, g, me.user_id); }
    return new Go(accountPage(me.role) + '&google=linked');
  }
  let [u] = known ? await tx`select * from bms.users where user_id=${known.user_id}` : [];
  if (!u) { // staff are known by the email KBBF invited, which Google has checked belongs to this person
    [u] = await tx`select u.* from bms.users u where u.email=${g.email} and u.role not in ('DONOR','SYSTEM') and not exists (select 1 from bms.user_identities i where i.user_id=u.user_id)`;
    if (u?.is_active) { await identify(tx, g, u.user_id); await tx`update bms.one_time_codes set used_at=now() where purpose='INVITE' and code_hash=${sha(u.user_id)} and used_at is null`; }
  }
  if (u) { if (!u.is_active) return back('inactive'); if (u.locked_until && new Date(u.locked_until) > new Date()) return back('locked'); await start(c, u, true); return new Go(trip.next || HOME[u.role as Role]); }
  reply.setCookie(NEW, seal({ g, exp: Date.now() + 30 * 60_000 }), short); return new Go('/register?with=google' + (trip.next ? '&next=' + encodeURIComponent(trip.next) : ''));
} });
const accountPage = (r: Role) => (r === 'DONOR' ? '/me/settings?tab=security' : '/account?tab=security');
const newcomer = (c: C) => unseal<{ g: GooglePerson; exp: number }>(c.req.cookies[NEW])?.g ?? null;
route({ method: 'GET', url: '/auth/google/pending', perm: 'public', door: 'system', handler: async (c) => { const g = newcomer(c); if (!g) throw new Fail('NOT_FOUND'); return { first_name: g.first_name, last_name: g.last_name, email: g.email }; } });

route({ method: 'POST', url: '/auth/logout', perm: 'session', door: 'system', body: S.empty, handler: async ({ tx, user, reply }) => {
  await tx`update bms.app_sessions set ended_at=now(), end_reason='LOGOUT' where session_id=${user.session_id}`; reply.clearCookie(COOKIE, { path: '/', secure: true });
} });
route({ method: 'POST', url: '/auth/heartbeat', perm: 'session', door: 'system', body: S.empty, handler: async () => ({ ok: true }) });
route({ method: 'POST', url: '/auth/reauth', perm: 'session', door: 'system', limit: 30, body: S.password, handler: async (c) => {
  const { tx, user, body } = c, [k] = await tx`select password_hash from bms.user_credentials where user_id=${user.user_id}`; if (!k?.password_hash) throw new Fail('PASSWORD_NONE');
  if (!(await checkPassword(body.password, k?.password_hash))) return refuse(c, 'LOGIN_FAILED');
  await tx`update bms.app_sessions set reauth_at=now() where session_id=${user.session_id}`; return { ok: true };
} });
route({ method: 'GET', url: '/me', perm: 'session', door: 'system', background: true, handler: async ({ tx, user }) => {
  const [n] = await tx`select count(*)::int n from bms.notifications n left join bms.donors d on d.donor_id=n.recipient_donor_id where n.channel='IN_APP' and n.read_at is null and (n.recipient_user_id=${user.user_id} or d.user_id=${user.user_id})`;
  const [cn] = user.centre_id ? await tx`select centre_id,name,centre_type,county from bms.centres where centre_id=${user.centre_id}` : [null];
  const [k] = await tx`select exists(select 1 from bms.user_credentials where user_id=${user.user_id} and password_hash is not null) pw, exists(select 1 from bms.user_identities where user_id=${user.user_id}) g`;
  const ready = !user.mfa_required || user.mfa_passed;
  return { user_id: user.user_id, role: user.role, full_name: user.full_name, language: user.language, centre: cn, unread: ready ? n!.n : 0, next: ready ? 'home' : 'code', has_password: k!.pw, google: k!.g,
    permissions: (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((p) => can(user.role, p)) };
} });

// ── Donor registration ──
const demoMail = (code: string) => (env.testSystem && env.emailProvider === 'capture' ? { test_code: code } : {});
/** Without a text message service (and outside a test system) a code could never arrive, so the number is taken as typed and marked unchecked (D19). */
const canText = () => env.testSystem || env.smsProvider !== 'capture';
const demo = (code: string) => (env.testSystem && env.smsProvider === 'capture' ? { test_code: code } : {});
route({ method: 'POST', url: '/auth/register/start', perm: 'public', door: 'system', limit: 30, body: S.phone, handler: async (c) => {
  if (canText()) return demo(await sendCode(c, 'PHONE_VERIFY', c.body.phone, null, { phone: c.body.phone }));
  if ((await c.tx`select 1 from bms.donors where phone_number=${c.body.phone}`).length) return refuse(c, 'PHONE_EXISTS'); return { ticket: ticket(c.body.phone, false), state: 'new' };
} });
route({ method: 'POST', url: '/auth/register/verify', perm: 'public', door: 'system', limit: 40, body: S.phoneCode, handler: async (c) => {
  const { tx, body } = c; if (!(await useCode(tx, 'PHONE_VERIFY', body.phone, body.code))) return refuse(c, 'CODE_WRONG');
  const [d] = await tx`select user_id, first_name from bms.donors where phone_number=${body.phone}`;
  return { ticket: ticket(body.phone), state: !d ? 'new' : d.user_id ? 'exists' : 'claim' };
} });
route({ method: 'POST', url: '/auth/register/complete', perm: 'public', door: 'system', limit: 20, body: S.register, handler: async (c) => {
  const { tx, body: b } = c, g = b.google ? newcomer(c) : null; if (b.google && !g) throw new Fail('GOOGLE_FAILED');
  const t = b.google ? (b.phone ? { phone: b.phone, checked: false } : null) : readTicket(b.ticket ?? ''); if (!t) throw new Fail(b.google ? 'INVALID' : 'CODE_WRONG', b.google ? { fields: { phone: 'phone' } } : {}); const phone = t.phone;
  if (ageOn(b.date_of_birth) < 16) throw new Fail('UNDER_16');
  if (!g && (!b.password || await weakPassword(b.password, minLen('DONOR')))) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } });
  const hash = idHash(b.id_type, b.id_number);
  if ((await tx`select 1 from bms.donors where national_id_hash=${hash}`).length) throw new Fail('ID_EXISTS');
  if ((await tx`select 1 from bms.donors where phone_number=${phone}`).length) {
    await tellAdmin(tx, 'admin.duplicate', 'dup:' + hash.toString('hex').slice(0, 16), 'Someone tried to register with a phone number that belongs to another donor. Possible duplicate account.', '/admin/people'); return refuse(c, 'PHONE_EXISTS');
  }
  const now = new Date().toISOString(); if (b.answers && formLeft(b.answers, b.sex).length) throw new Fail('ANSWERS_NEEDED');
  const [u] = await tx`insert into bms.users(role,full_name,phone_number,language) values ('DONOR',${b.first_name + ' ' + b.last_name},${phone},${b.language}) returning *`;
  await tx`select set_config('app.user_id',${u!.user_id},true)`; if (g) { if ((await tx`select 1 from bms.user_identities where provider='GOOGLE' and subject=${g.sub}`).length) throw new Fail('GOOGLE_FAILED'); await identify(tx, g, u!.user_id); c.reply.clearCookie(NEW, short); } else await setPassword(tx, u!.user_id, b.password!);
  const email = g?.email ?? (b.email || null);
  const [d] = await tx`insert into bms.donors(user_id,id_type,national_id_hash,national_id_enc,first_name,last_name,date_of_birth,sex,phone_number,phone_verified_at,email,email_unverified,county,sub_county,preferred_county,language,questionnaire_json,questionnaire_flags,consents)
    values (${u!.user_id},${b.id_type},${hash},${encrypt(b.id_number)},${b.first_name},${b.last_name},${b.date_of_birth},${b.sex},${phone},${t.checked ? tx`now()` : null},${email},${!!email && !g},${b.county},${b.sub_county ?? null},${b.county},${b.language},
      ${tx.json(b.answers ? { form: FORM_VERSION, questionnaire_version: 1, completed: true, answers: b.answers as any, at: now, by: 'donor' } : { questionnaire_version: 1, completed: false })},${b.answers ? questionnaireFlags(b.answers, b.sex) : []},
      ${tx.json({ version: 1, at: now, processing: true, abroad: true, messages: b.consents.messages })}) returning donor_id, donor_ref`;
  await tellDonor(tx, d!.donor_id, 'donor.registered', 'reg:' + d!.donor_id, { donor_ref: d!.donor_ref, link: link('/me/card') }, '/me/card');
  await start(c, u!); return { donor_ref: d!.donor_ref, first_name: b.first_name, answered: !!b.answers };
} });
route({ method: 'POST', url: '/auth/claim', perm: 'public', door: 'system', limit: 10, body: S.claim, handler: async (c) => {
  const { tx, body: b } = c, phone = readTicket(b.ticket)?.phone; if (!phone || !readTicket(b.ticket)!.checked) throw new Fail('CODE_WRONG');
  const [d] = await tx`select * from bms.donors where phone_number=${phone} and user_id is null for update`; if (!d || d.date_of_birth !== b.date_of_birth) throw new Fail('LOGIN_FAILED');
  if (await weakPassword(b.password, minLen('DONOR'))) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } });
  const [u] = await tx`insert into bms.users(role,full_name,phone_number,language) values ('DONOR',${d.first_name + ' ' + d.last_name},${phone},${d.language}) returning *`;
  await setPassword(tx, u!.user_id, b.password); await tx`update bms.donors set user_id=${u!.user_id}, phone_verified_at=now() where donor_id=${d.donor_id}`;
  await start(c, u!); return { donor_ref: d.donor_ref, first_name: d.first_name, answered: d.questionnaire_json.completed };
} });

// ── Forgotten password: the same answer whether or not the account exists ──
route({ method: 'POST', url: '/auth/password/forgot', perm: 'public', door: 'system', limit: 10, body: S.forgot, handler: async (c) => {
  const u = await find(c.tx, c.body.identifier);
  if (u?.is_active) try { await sendCode(c, 'PASSWORD_RESET', u.user_id, u, u.role === 'DONOR' ? { phone: u.phone_number } : { email: u.email }); } catch (e) { if (!(e instanceof Fail)) throw e; }
} });
route({ method: 'POST', url: '/auth/password/reset', perm: 'public', door: 'system', limit: 20, body: S.reset, handler: async (c) => {
  const { tx, body: b } = c, u = await find(tx, b.identifier);
  if (await weakPassword(b.password, minLen(u?.role ?? 'DONOR'))) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } });
  if (!u?.is_active || !(await useCode(tx, 'PASSWORD_RESET', u.user_id, b.code))) return refuse(c, 'CODE_WRONG');
  await setPassword(tx, u.user_id, b.password); await endSessions(tx, u.user_id, 'PASSWORD_CHANGED'); await tx`update bms.users set failed_login_count=0, locked_until=null where user_id=${u.user_id}`; return { ok: true };
} });
/** For people who came with Google and want a password as well. Signing results needs one. */
route({ method: 'POST', url: '/auth/password/set', perm: 'self.session', idempotent: false, door: 'system', limit: 20, body: S.password, handler: async (c) => {
  const { tx, user, body: b } = c; if ((await tx`select 1 from bms.user_credentials where user_id=${user.user_id} and password_hash is not null`).length) throw new Fail('STATE');
  if (await weakPassword(b.password, minLen(user.role))) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } }); await setPassword(tx, user.user_id, b.password);
} });
route({ method: 'POST', url: '/auth/password/change', perm: 'self.session', idempotent: false, door: 'system', limit: 20, body: S.changePassword, handler: async (c) => {
  const { tx, user, body: b } = c, [k] = await tx`select password_hash from bms.user_credentials where user_id=${user.user_id}`;
  if (!(await checkPassword(b.current, k?.password_hash))) throw new Fail('LOGIN_FAILED', { fields: { current: 'wrong' } });
  if (await weakPassword(b.next, minLen(user.role))) throw new Fail('PASSWORD_WEAK', { fields: { next: 'weak' } });
  await setPassword(tx, user.user_id, b.next); await endSessions(tx, user.user_id, 'PASSWORD_CHANGED', user.session_id);
} });

// ── Staff invitations ──
export async function invite(tx: Tx, u: Row) {
  const t = token(); await tx`update bms.one_time_codes set used_at=now() where purpose='INVITE' and code_hash=${sha(u.user_id)} and used_at is null`;
  await tx`insert into bms.one_time_codes(purpose,subject_hash,code_hash,expires_at) values ('INVITE',${pepper('INVITE' + t)},${sha(u.user_id)},now()+interval '48 hours')`;
  const url = link('/invite/' + t), text = `${u.full_name}, you have been invited to the KBBF Blood Management System. Set your password within 48 hours: ${url}`;
  await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params) values (${'invite:' + t.slice(0, 12)},${u.user_id},'EMAIL','auth.invite',${tx.json({ text, subject: 'Your KBBF account', to: u.email })})`;
  return url;
}
const invited = async (tx: Tx, t: string) => {
  const [k] = await tx`select code_id, code_hash from bms.one_time_codes where purpose='INVITE' and subject_hash=${pepper('INVITE' + t)} and used_at is null and expires_at>now()`; if (!k) throw new Fail('LINK_EXPIRED');
  const u = (await tx`select u.* from bms.users u where role not in ('DONOR','SYSTEM') and is_active`).find((x) => same(sha(x.user_id), k.code_hash)); if (!u) throw new Fail('LINK_EXPIRED');
  return { u, code_id: k.code_id as string };
};
route({ method: 'GET', url: '/auth/invite/:token', perm: 'public', door: 'system', limit: 30, handler: async ({ tx, p }) => { const { u } = await invited(tx, p.token); return { full_name: u.full_name, email: u.email, role: u.role }; } });
route({ method: 'POST', url: '/auth/invite/accept', perm: 'public', door: 'system', limit: 20, body: S.accept, handler: async (c) => {
  const { u, code_id } = await invited(c.tx, c.body.token); if (await weakPassword(c.body.password, 12)) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } });
  await setPassword(c.tx, u.user_id, c.body.password); await c.tx`update bms.one_time_codes set used_at=now() where code_id=${code_id}`; await endSessions(c.tx, u.user_id, 'PASSWORD_CHANGED'); return start(c, u);
} });

// ── My devices, messages and language ──
route({ method: 'GET', url: '/me/devices', perm: 'self.session', door: 'system', handler: async ({ tx, user }) =>
  (await tx`select session_id, device_type, user_agent, created_at, last_seen_at from bms.app_sessions where user_id=${user.user_id} and ended_at is null order by last_seen_at desc`).map((s) => ({ ...s, current: s.session_id === user.session_id })) });
route({ method: 'POST', url: '/me/devices/end-others', perm: 'self.session', door: 'system', body: S.empty, handler: async ({ tx, user }) => { await endSessions(tx, user.user_id, 'ENDED_BY_USER', user.session_id); } });
route({ method: 'GET', url: '/me/messages', perm: 'self.session', door: 'system', background: true, handler: async ({ tx, user }) =>
  tx`select n.notification_id, n.params->>'text' as text, n.link, n.created_at, n.read_at from bms.notifications n left join bms.donors d on d.donor_id=n.recipient_donor_id
     where n.channel='IN_APP' and (n.recipient_user_id=${user.user_id} or d.user_id=${user.user_id}) order by n.created_at desc limit 50` });
route({ method: 'POST', url: '/me/messages/read', perm: 'self.session', door: 'system', body: S.empty, handler: async ({ tx, user }) => {
  await tx`update bms.notifications set read_at=now() where channel='IN_APP' and read_at is null and (recipient_user_id=${user.user_id} or recipient_donor_id in (select donor_id from bms.donors where user_id=${user.user_id}))`; } });
