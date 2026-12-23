import { createHash } from 'node:crypto';
import { env } from './env.js';
import { pepper, same, token } from './crypto.js';

/** Sign in with Google, done between servers: no Google script runs in the browser, so the strict page policy stays. */
export interface Trip { mode: 'in' | 'link'; next: string; state: string; nonce: string; verifier: string; exp: number }
export interface GooglePerson { sub: string; email: string; first_name: string; last_name: string }
export const googleOn = () => !!(env.googleId && env.googleSecret);
export const callbackUrl = () => env.publicUrl + '/api/v1/auth/google/callback';
/** A signed value the browser keeps for us for a few minutes. It cannot be read by scripts or changed by anyone. */
export const seal = (v: object) => { const b = Buffer.from(JSON.stringify(v)).toString('base64url'); return `${b}.${pepper('seal' + b).toString('base64url')}`; };
export function unseal<T extends { exp: number }>(s: string | undefined): T | null {
  const [b, m] = (s ?? '').split('.'); if (!b || !m || !same(pepper('seal' + b), Buffer.from(m, 'base64url'))) return null;
  const v = JSON.parse(Buffer.from(b, 'base64url').toString()) as T; return v.exp > Date.now() ? v : null;
}
/** Only a page of this site may be the place to return to. */
export const safeNext = (s: unknown) => (typeof s === 'string' && /^\/[A-Za-z0-9/_?=&.-]*$/.test(s) && !s.startsWith('//') ? s : '');
export function begin(mode: Trip['mode'], next: string) {
  const t: Trip = { mode, next, state: token(), nonce: token(), verifier: token(), exp: Date.now() + 10 * 60_000 };
  const url = `${env.googleAuthUrl}?${new URLSearchParams({ client_id: env.googleId, redirect_uri: callbackUrl(), response_type: 'code', scope: 'openid email profile', state: t.state, nonce: t.nonce,
    code_challenge: createHash('sha256').update(t.verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' })}`;
  return { url, cookie: seal(t) };
}
/** Swaps the one-time code for the person's details, straight from Google over TLS, and checks they were issued for us and for this trip. */
export async function finish(trip: Trip, code: string): Promise<GooglePerson | null> {
  const r = await fetch(env.googleTokenUrl, { method: 'POST', signal: AbortSignal.timeout(10_000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.googleId, client_secret: env.googleSecret, redirect_uri: callbackUrl(), grant_type: 'authorization_code', code_verifier: trip.verifier }) }).catch(() => null);
  if (!r?.ok) return null; const j: any = await r.json().catch(() => null), body = String(j?.id_token ?? '').split('.')[1]; if (!body) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) || p.aud !== env.googleId || p.nonce !== trip.nonce || !(p.exp * 1000 > Date.now()) || p.email_verified !== true || !p.sub || !p.email) return null;
  return { sub: String(p.sub), email: String(p.email).toLowerCase(), first_name: String(p.given_name ?? p.name ?? '').slice(0, 100), last_name: String(p.family_name ?? '').slice(0, 100) };
}
