import QRCode from 'qrcode';
import { PERMISSIONS, type Role, S, ageOn, can, cleanPhone, errorText, questionnaireFlags } from '@kbbf/shared';
import { type C, COOKIE, Fail, openSession, route, setCookie } from '../http.js';
import { checkPassword, checkTotp, decrypt, encrypt, hashPassword, idHash, newTotpSecret, pepper, readTicket, same, sha, sixDigits, ticket, token, weakPassword } from '../crypto.js';
import { type Row, type Tx } from '../db.js';
import { link, tellAdmin, tellDonor } from '../notify.js';
import { env } from '../env.js';

const minLen = (r: Role) => (r === 'DONOR' ? 10 : 12);
const find = async (tx: Tx, id: string) => {
  const phone = cleanPhone(id);
  const [u] = await tx`select u.*, c.password_hash, c.mfa_secret_enc, c.mfa_enrolled_at from bms.users u left join bms.user_credentials c using(user_id)
    where u.role<>'SYSTEM' and (u.email=${id.toLowerCase()} or (u.phone_number=${phone ?? ''} and u.role='DONOR'))`; return u;
};
const setPassword = async (tx: Tx, user_id: string, p: string) => tx`insert into bms.user_credentials(user_id,password_hash,password_changed_at) values (${user_id},${await hashPassword(p)},now())
  on conflict (user_id) do update set password_hash=excluded.password_hash, password_changed_at=now()`;
export const endSessions = (tx: Tx, user_id: string, reason: string, except: string | null = null) =>
  tx`update bms.app_sessions set ended_at=now(), end_reason=${reason} where user_id=${user_id} and ended_at is null and session_id is distinct from ${except}`;
const stage = (u: Row) => (!u.mfa_required ? 'home' : u.mfa_enrolled_at ? 'mfa' : 'enrol');

async function start(c: C, u: Row) {
  const t = token(); await openSession(c.tx, u as any, t, c.req, !u.mfa_required); setCookie(c.reply, t, u.role);
  await c.tx`insert into bms.login_attempts(identifier_hash,user_id,success,ip,user_agent) values (${pepper(u.user_id)},${u.user_id},true,${c.ip},${String(c.req.headers['user-agent'] ?? '').slice(0, 300)})`;
  return { next: stage(u), role: u.role };
}

/** One code a minute, five a day per number, and a daily total across the system so nobody can run up the SMS bill. */
async function sendCode(c: C, purpose: string, subject: string, user: Row | null, to: { phone?: string | null; email?: string | null }) {
  const { tx } = c, h = pepper(purpose + subject);
  const [n] = await tx`select count(*)::int n, max(created_at) as last from bms.one_time_codes where subject_hash=${h} and created_at>now()-interval '24 hours'`;
  if (n!.last && Date.now() - new Date(n!.last).getTime() < 60_000) throw new Fail('CODE_WAIT');
  if (n!.n >= 5) throw new Fail('RATE_LIMITED');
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

route({ method: 'POST', url: '/auth/mfa', perm: 'session', door: 'system', limit: 30, body: S.code, handler: async (c) => {
  const { tx, user, body } = c;
  const [k] = await tx`select * from bms.user_credentials where user_id=${user.user_id} for update`; if (!k?.mfa_enrolled_at) throw new Fail('CODE_WRONG');
  const [u] = await tx`select locked_until from bms.users where user_id=${user.user_id}`; if (u!.locked_until && new Date(u!.locked_until) > new Date()) return refuse(c, 'LOCKED');
  const code = body.code.replace(/\s/g, '');
  const step = /^\d{6}$/.test(code) ? checkTotp(decrypt(k.mfa_secret_enc), code, Number(k.mfa_last_step ?? 0)) : null;
  const rec = step ? -1 : (k.recovery_hashes as Buffer[]).findIndex((h) => same(h, pepper('rec' + code.toUpperCase())));
  if (!step && rec < 0) {
    const [r] = await tx`update bms.users set failed_login_count=failed_login_count+1, locked_until=case when failed_login_count+1>=5 then now()+interval '15 minutes' end where user_id=${user.user_id} returning failed_login_count`;
    if (r!.failed_login_count >= 5) { await endSessions(tx, user.user_id, 'LOCKED'); return refuse(c, 'LOCKED'); }
    return refuse(c, 'CODE_WRONG');
  }
  if (step) await tx`update bms.user_credentials set mfa_last_step=${step} where user_id=${user.user_id}`;
  else await tx`update bms.user_credentials set recovery_hashes=array_remove(recovery_hashes,${k.recovery_hashes[rec]}::bytea) where user_id=${user.user_id}`;
  await tx`update bms.users set failed_login_count=0, locked_until=null where user_id=${user.user_id}`;
  await tx`update bms.app_sessions set mfa_passed=true where session_id=${user.session_id}`; return { next: 'home', role: user.role };
} });
route({ method: 'POST', url: '/auth/mfa/enrol', perm: 'session', door: 'system', limit: 20, body: S.empty, handler: async ({ tx, user }) => {
  const [k] = await tx`select mfa_enrolled_at from bms.user_credentials where user_id=${user.user_id}`; if (k?.mfa_enrolled_at) throw new Fail('STATE');
  const secret = newTotpSecret(); await tx`update bms.user_credentials set mfa_secret_enc=${encrypt(secret)} where user_id=${user.user_id}`;
  const uri = `otpauth://totp/KBBF:${encodeURIComponent(user.full_name)}?secret=${secret}&issuer=KBBF`;
  return { secret: secret.match(/.{4}/g)!.join(' '), qr: await QRCode.toDataURL(uri, { margin: 1, width: 240 }) };
} });
route({ method: 'POST', url: '/auth/mfa/confirm', perm: 'session', door: 'system', limit: 20, body: S.code, handler: async (c) => {
  const { tx, user, body } = c, [k] = await tx`select * from bms.user_credentials where user_id=${user.user_id}`;
  if (!k?.mfa_secret_enc || k.mfa_enrolled_at) throw new Fail('STATE');
  const step = checkTotp(decrypt(k.mfa_secret_enc), body.code, 0); if (!step) return refuse(c, 'CODE_WRONG');
  const codes = Array.from({ length: 8 }, () => token().replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase());
  await tx`update bms.user_credentials set mfa_enrolled_at=now(), mfa_last_step=${step}, recovery_hashes=${codes.map((x) => pepper('rec' + x))}::bytea[] where user_id=${user.user_id}`;
  await tx`update bms.app_sessions set mfa_passed=true where session_id=${user.session_id}`; return { recovery_codes: codes, role: user.role };
} });

route({ method: 'POST', url: '/auth/logout', perm: 'session', door: 'system', body: S.empty, handler: async ({ tx, user, reply }) => {
  await tx`update bms.app_sessions set ended_at=now(), end_reason='LOGOUT' where session_id=${user.session_id}`; reply.clearCookie(COOKIE, { path: '/', secure: true });
} });
route({ method: 'POST', url: '/auth/heartbeat', perm: 'session', door: 'system', body: S.empty, handler: async () => ({ ok: true }) });
route({ method: 'POST', url: '/auth/reauth', perm: 'session', door: 'system', limit: 30, body: S.password, handler: async (c) => {
  const { tx, user, body } = c, [k] = await tx`select password_hash from bms.user_credentials where user_id=${user.user_id}`;
  if (!(await checkPassword(body.password, k?.password_hash))) return refuse(c, 'LOGIN_FAILED');
  await tx`update bms.app_sessions set reauth_at=now() where session_id=${user.session_id}`; return { ok: true };
} });
route({ method: 'GET', url: '/me', perm: 'session', door: 'system', background: true, handler: async ({ tx, user }) => {
  const [n] = await tx`select count(*)::int n from bms.notifications n left join bms.donors d on d.donor_id=n.recipient_donor_id where n.channel='IN_APP' and n.read_at is null and (n.recipient_user_id=${user.user_id} or d.user_id=${user.user_id})`;
  const [cn] = user.centre_id ? await tx`select centre_id,name,centre_type,county from bms.centres where centre_id=${user.centre_id}` : [null];
  const [k] = await tx`select mfa_enrolled_at from bms.user_credentials where user_id=${user.user_id}`;
  const ready = !user.mfa_required || user.mfa_passed;
  return { user_id: user.user_id, role: user.role, full_name: user.full_name, language: user.language, centre: cn, unread: ready ? n!.n : 0, next: ready ? 'home' : k?.mfa_enrolled_at ? 'mfa' : 'enrol', mfa: !!k?.mfa_enrolled_at,
    permissions: (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).filter((p) => can(user.role, p)) };
} });

// ── Donor registration ──
const demo = (code: string) => (env.testSystem && env.smsProvider === 'capture' ? { test_code: code } : {});
route({ method: 'POST', url: '/auth/register/start', perm: 'public', door: 'system', limit: 30, body: S.phone, handler: async (c) => demo(await sendCode(c, 'PHONE_VERIFY', c.body.phone, null, { phone: c.body.phone })) });
route({ method: 'POST', url: '/auth/register/verify', perm: 'public', door: 'system', limit: 40, body: S.phoneCode, handler: async (c) => {
  const { tx, body } = c; if (!(await useCode(tx, 'PHONE_VERIFY', body.phone, body.code))) return refuse(c, 'CODE_WRONG');
  const [d] = await tx`select user_id, first_name from bms.donors where phone_number=${body.phone}`;
  return { ticket: ticket(body.phone), state: !d ? 'new' : d.user_id ? 'exists' : 'claim' };
} });
route({ method: 'POST', url: '/auth/register/complete', perm: 'public', door: 'system', limit: 20, body: S.register, handler: async (c) => {
  const { tx, body: b } = c, phone = readTicket(b.ticket); if (!phone) throw new Fail('CODE_WRONG');
  if (ageOn(b.date_of_birth) < 16) throw new Fail('UNDER_16');
  if (await weakPassword(b.password, minLen('DONOR'))) throw new Fail('PASSWORD_WEAK', { fields: { password: 'weak' } });
  const hash = idHash(b.id_type, b.id_number);
  if ((await tx`select 1 from bms.donors where national_id_hash=${hash}`).length) throw new Fail('ID_EXISTS');
  if ((await tx`select 1 from bms.donors where phone_number=${phone}`).length) {
    await tellAdmin(tx, 'admin.duplicate', 'dup:' + hash.toString('hex').slice(0, 16), 'Someone tried to register with a phone number that belongs to another donor. Possible duplicate account.', '/admin/people'); return refuse(c, 'PHONE_EXISTS');
  }
  const now = new Date().toISOString();
  const [u] = await tx`insert into bms.users(role,full_name,phone_number,language) values ('DONOR',${b.first_name + ' ' + b.last_name},${phone},${b.language}) returning *`;
  await tx`select set_config('app.user_id',${u!.user_id},true)`; await setPassword(tx, u!.user_id, b.password);
  const [d] = await tx`insert into bms.donors(user_id,id_type,national_id_hash,national_id_enc,first_name,last_name,date_of_birth,sex,phone_number,phone_verified_at,email,email_unverified,county,sub_county,preferred_county,language,questionnaire_json,questionnaire_flags,consents)
    values (${u!.user_id},${b.id_type},${hash},${encrypt(b.id_number)},${b.first_name},${b.last_name},${b.date_of_birth},${b.sex},${phone},now(),${b.email || null},${!!b.email},${b.county},${b.sub_county ?? null},${b.county},${b.language},
      ${tx.json(b.answers ? { questionnaire_version: 1, completed: true, answers: b.answers, at: now, by: 'donor' } : { questionnaire_version: 1, completed: false })},${b.answers ? questionnaireFlags(b.answers) : []},
      ${tx.json({ version: 1, at: now, processing: true, abroad: true, messages: b.consents.messages })}) returning donor_id, donor_ref`;
  await tellDonor(tx, d!.donor_id, 'donor.registered', 'reg:' + d!.donor_id, { donor_ref: d!.donor_ref, link: link('/me/card') }, '/me/card');
  await start(c, u!); return { donor_ref: d!.donor_ref, first_name: b.first_name, answered: !!b.answers };
} });
route({ method: 'POST', url: '/auth/claim', perm: 'public', door: 'system', limit: 10, body: S.claim, handler: async (c) => {
  const { tx, body: b } = c, phone = readTicket(b.ticket); if (!phone) throw new Fail('CODE_WRONG');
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
  const u = (await tx`select u.*, c.mfa_enrolled_at from bms.users u left join bms.user_credentials c using(user_id) where role not in ('DONOR','SYSTEM') and is_active`).find((x) => same(sha(x.user_id), k.code_hash)); if (!u) throw new Fail('LINK_EXPIRED');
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
