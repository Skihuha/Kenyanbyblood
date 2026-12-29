import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { BASE } from './base';
import { getLang } from './i18n';
export type Any = any;
export class ApiError extends Error { constructor(public code: string, message: string, public action = '', public extra: Any = {}, public status = 0) { super(message); } get offline() { return this.code === 'OFFLINE'; } }
export const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(c) / 4)))).toString(16));
let touched = Date.now(); if (typeof window !== 'undefined') for (const e of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(e, () => { touched = Date.now(); }, { passive: true });
export const idleFor = () => Date.now() - touched;
let askPassword: (() => Promise<boolean>) | null = null; export const onReauth = (f: typeof askPassword) => { askPassword = f; };
let signedOut: () => void = () => {}; export const onSignedOut = (f: () => void) => { signedOut = f; };
export interface Opts { key?: string; offline?: boolean; clientTime?: string; quiet?: boolean }
export async function api<T = Any>(method: string, url: string, body?: unknown, o: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-kbbf': '1', 'accept-language': getLang() }; if (idleFor() > 60_000) headers['x-background'] = '1'; // screens refreshing by themselves must not keep a session alive
  if (method !== 'GET') { headers['content-type'] = 'application/json'; headers['idempotency-key'] = o.key ?? uuid(); } if (o.offline) { headers['x-offline'] = '1'; headers['x-client-time'] = o.clientTime ?? new Date().toISOString(); }
  let r: Response; const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25_000);
  try { r = await fetch(BASE + '/api/v1' + url, { method, headers, credentials: 'same-origin', signal: stop.signal, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); } catch { throw new ApiError('OFFLINE', getLang() === 'sw' ? 'Hakuna mtandao.' : 'No connection.', getLang() === 'sw' ? 'Angalia mtandao wako ujaribu tena.' : 'Check your signal and try again.'); } finally { clearTimeout(timer); }
  const j = await r.json().catch(() => null); if (r.ok && j !== null) return j as T;
  if (!j?.code) throw new ApiError('OFFLINE', 'The service did not answer.', 'Try again in a moment.');
  const { code, message, action, ...extra } = j; if (code === 'REAUTH' && askPassword && !o.quiet && (await askPassword())) return api(method, url, body, o);
  if (code === 'UNAUTHENTICATED' && !o.quiet) signedOut(); throw new ApiError(code, message, action, extra, r.status);
}
export const get = <T = Any>(url: string) => api<T>('GET', url);
export const qc = new QueryClient({ defaultOptions: { queries: { queryFn: ({ queryKey }) => get(String(queryKey[0])), staleTime: 5_000, retry: (n, e) => n < 1 && e instanceof ApiError && e.offline, refetchOnWindowFocus: true } } });

/** One write button. The same press repeated after a lost connection carries the same key, so it can never happen twice. */
export function useSend<T = Any>(done?: (r: T, body: Any) => void, refresh: string[] | true = true) {
  const q = useQueryClient(), [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null), last = useRef<{ sig: string; key: string } | null>(null), lock = useRef(false);
  const send = async (method: string, url: string, body: Any = {}): Promise<T | null> => {
    if (lock.current) return null; lock.current = true; setBusy(true); setError(null); const sig = method + url + JSON.stringify(body); if (last.current?.sig !== sig) last.current = { sig, key: uuid() };
    try { const r = await api<T>(method, url, body, { key: last.current.key }); last.current = null; if (refresh === true) void q.invalidateQueries(); else for (const k of refresh) void q.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith(k) }); done?.(r, body); return r; }
    catch (e) { const x = e as ApiError; if (!x.offline && x.code !== 'REAUTH') last.current = null; setError(x); return null; } finally { lock.current = false; setBusy(false); }
  };
  return { send, busy, error, clear: () => setError(null), setError };
}
/** Opens a file from the server, showing any problem in the page rather than in a blank tab. */
export async function download(url: string, name: string) {
  let r: Response; try { r = await fetch(BASE + '/api/v1' + url, { credentials: 'same-origin' }); } catch { throw new ApiError('OFFLINE', 'No connection.', 'Check your signal and try again.'); } if (!r.ok) { const j = await r.json().catch(() => ({})); throw new ApiError(j.code ?? 'SERVER', j.message ?? 'The file could not be made.', j.action ?? 'Try again.'); }
  save(await r.blob(), name);
}
export function save(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30_000); }
