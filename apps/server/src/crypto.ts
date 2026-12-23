import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { env } from './env.js';

const scrypt = (p: string, salt: Buffer) => new Promise<Buffer>((res, rej) => scryptCb(p.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 << 20 }, (e, k) => (e ? rej(e) : res(k))));
export async function hashPassword(p: string) { const s = randomBytes(16); return `s1$${s.toString('base64')}$${(await scrypt(p, s)).toString('base64')}`; }
const DUMMY = `s1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
/** Always does the slow work, so a missing account takes as long as a wrong password. */
export async function checkPassword(p: string, stored: string | null | undefined) {
  const [, s, k] = (stored ?? DUMMY).split('$');
  return timingSafeEqual(await scrypt(p, Buffer.from(s!, 'base64')), Buffer.from(k!, 'base64')) && !!stored;
}
const COMMON = ['password', '12345', 'qwerty', 'kenya', 'nairobi', 'blood', 'letmein', 'welcome', 'admin', 'abc123', 'iloveyou'];
export async function weakPassword(p: string, min: number) {
  if (p.length < min || new Set(p).size < 5) return true;
  const low = p.toLowerCase();
  if (COMMON.some((c) => low.replace(c, '').length < 5 && low.includes(c))) return true;
  if (!env.checkLeaks) return false;
  try { // only the first five characters of a hash leave this server
    const h = createHash('sha1').update(p).digest('hex').toUpperCase();
    const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { signal: AbortSignal.timeout(2500), headers: { 'Add-Padding': 'true' } });
    return r.ok && (await r.text()).split('\n').some((l) => { const [x, n] = l.trim().split(':'); return x === h.slice(5) && Number(n) > 0; });
  } catch { return false; }
}
export const token = () => randomBytes(32).toString('base64url');
export const sixDigits = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const pepper = (s: string) => createHmac('sha256', env.sessionPepper).update(s).digest();
export const idHash = (type: string, n: string) => createHmac('sha256', env.idHashKey).update(`${type}:${n}`).digest();
export const sha = (s: string) => createHash('sha256').update(s).digest();
export const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

/** A single key without a number, as Render generates it, is version 1. */
const keys = (env.idKeys.includes(':') ? env.idKeys : '1:' + env.idKeys).split(',').map((x) => { const i = x.indexOf(':'); return { v: Number(x.slice(0, i)), k: Buffer.from(x.slice(i + 1), 'base64') }; });
if (keys.some((k) => k.k.length !== 32 || !(k.v > 0 && k.v < 256))) throw new Error('ID_ENCRYPTION_KEYS must be version:base64 pairs of 32-byte keys.');
export function encrypt(s: string) {
  const { v, k } = keys.at(-1)!; const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([Buffer.from([v]), iv, c.getAuthTag(), body]);
}
export function decrypt(b: Buffer) {
  const k = keys.find((x) => x.v === b[0]); if (!k) throw new Error('unknown key version');
  const d = createDecipheriv('aes-256-gcm', k.k, b.subarray(1, 13)); d.setAuthTag(b.subarray(13, 29));
  return Buffer.concat([d.update(b.subarray(29)), d.final()]).toString('utf8');
}
/** Proof that a phone number was checked, or that this system cannot send codes yet and the number is unchecked. */
export function ticket(phone: string, checked = true, minutes = 60) { const b = Buffer.from(JSON.stringify({ phone, checked, exp: Date.now() + minutes * 60_000 })).toString('base64url'); return `${b}.${pepper('ticket' + b).toString('base64url')}`; }
export function readTicket(t: string): { phone: string; checked: boolean } | null {
  const [b, m] = t.split('.'); if (!b || !m || !same(pepper('ticket' + b), Buffer.from(m, 'base64url'))) return null;
  const v = JSON.parse(Buffer.from(b, 'base64url').toString()); return v.exp > Date.now() ? v : null;
}
