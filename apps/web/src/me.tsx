import { BASE } from './lib/base';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { HOME, IDLE_MINUTES, type Permission, type Role } from '@kbbf/shared';
import { type Any, ApiError, api, get, idleFor, onReauth, onSignedOut, qc } from './lib/api';
import { forget, startOffline, syncState } from './lib/offline';
import { getLang, setLang, t } from './lib/i18n';
import { Btn, Buttons, Empty, Modal, Password, Problem, Skeleton, useAsk } from './ui';
export interface Me { user_id: string; role: Role; full_name: string; language: 'en' | 'sw'; centre: { centre_id: string; name: string; centre_type: string; county: string } | null; unread: number; next: 'home' | 'code'; has_password: boolean; google: boolean; permissions: Permission[]; _saved?: string }
const KEEP = 'kbbf-who';
export const useMe = () => useQuery<Me | null>({ queryKey: ['/me'], staleTime: 20_000, refetchInterval: 60_000, networkMode: 'always', retry: false, queryFn: async () => {
  try { const m = await api<Me>('GET', '/me', undefined, { quiet: true }); try { m.next === 'home' ? localStorage.setItem(KEEP, JSON.stringify(m)) : localStorage.removeItem(KEEP); } catch { /* private window */ } return m; }
  catch (e) { const x = e as ApiError; if (x.offline) { const k = localStorage.getItem(KEEP); if (k) return { ...JSON.parse(k), _saved: 'yes' }; throw x; } if (x.code === 'UNAUTHENTICATED') { localStorage.removeItem(KEEP); return null; } throw x; } } });
export const useUser = () => useMe().data!;
export const useConfig = () => useQuery<Any>({ queryKey: ['/public/config'], staleTime: 300_000 });
export async function enter(role: Role, next: string, go: (p: string, o?: Any) => void, back?: string | null, test?: string) { qc.clear(); await qc.fetchQuery({ queryKey: ['/me'], queryFn: () => get('/me') }); if (next !== 'home') return go('/sign-in-code', { state: { back, test }, replace: true }); go(back && back.startsWith('/') && !back.startsWith('//') ? back : HOME[role], { replace: true }); }
export function useSignOut() { const go = useNavigate(), ask = useAsk(); return async () => {
  if (syncState().ops.length && !(await ask({ title: 'You have work that has not been sent', text: `${t(`${syncState().ops.length} item(s)`)} waiting for a connection. They stay on this device, encrypted, and are sent when you sign in here again.`, yes: 'Sign out anyway', no: 'Stay signed in', danger: true }))) return;
  try { await api('POST', '/auth/logout', {}, { quiet: true }); } catch (e) { if ((e as ApiError).offline) { await ask({ title: 'You are offline', text: 'Signing out needs a connection, so that nobody else can use your session.', yes: 'OK, stay signed in' }); return; } } await forget(); localStorage.removeItem(KEEP); qc.clear(); go('/', { replace: true }); }; }

/** Signed in, email code typed where one is needed, and allowed to be here. The server checks all of this again on every request. */
export function Guard({ need, children }: { need?: Permission; children: ReactNode }) {
  const q = useMe(), at = useLocation(), m = q.data; useEffect(() => { if (m?.next === 'home') { void startOffline(m.user_id); if (m.role === 'DONOR' && m.language !== getLang()) setLang(m.language); } }, [m?.user_id, m?.next]);
  if (q.isPending) return <div className="wrap py-10"><Skeleton /></div>; if (q.isError) return <div className="wrap py-10"><Empty title="We cannot reach the service">{t('Check your connection and try again.')}<Btn z="sm" onClick={() => void q.refetch()}>Try again</Btn></Empty></div>;
  if (!m) return <Navigate to={`/login?next=${encodeURIComponent(at.pathname + at.search)}`} replace />; if (m.next !== 'home') return <Navigate to="/sign-in-code" state={{ back: at.pathname }} replace />;
  if (need && !m.permissions.includes(need)) return <div className="wrap py-10"><Empty title="This page is not part of your account">{t('If you need it for your work, contact KBBF administration.')}<Btn z="sm" onClick={() => location.assign(BASE + HOME[m.role])}>Go to my home</Btn></Empty></div>; return <>{children}</>;
}
/** Password check before serious actions, idle warning, and return to sign-in when a session ends. */
export function Session() {
  const [ask, set] = useState<((v: boolean) => void) | null>(null), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState<ApiError | null>(null), [warn, setWarn] = useState(false), me = useMe().data, w = useRef(false), nav = useNavigate();
  useEffect(() => { onReauth(() => new Promise((r) => { setPw(''); setErr(null); set(() => r); })); onSignedOut(() => void qc.invalidateQueries({ queryKey: ['/me'] })); }, []);
  useEffect(() => { if (!me || me.role === 'DONOR') return; const lim = IDLE_MINUTES[me.role] * 60_000; const i = setInterval(() => { const idle = idleFor(); if (idle > lim - 120_000 && idle < lim) { w.current = true; setWarn(true); } else if (w.current && idle >= lim) { w.current = false; setWarn(false); void qc.invalidateQueries({ queryKey: ['/me'] }); } }, 5000); return () => clearInterval(i); }, [me?.role]);
  const close = (v: boolean) => { ask?.(v); set(null); }; const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { await api('POST', '/auth/reauth', { password: pw }, { quiet: true }); close(true); } catch (x) { const y = x as ApiError; setErr(y.code === 'LOGIN_FAILED' ? new ApiError('X', t('That password is not right.'), t('Try again.')) : y); } setBusy(false); };
  return <>{ask && me && !me.has_password && <Modal title="Choose a password first" onClose={() => close(false)}><p>{t('This step is signed with your name, and you came in with Google. Choose a password in your account, then try again.')}</p><Buttons><Btn v="outlineBlack" onClick={() => close(false)}>Cancel</Btn><Btn onClick={() => { close(false); nav(me.role === 'DONOR' ? '/me/settings?tab=security' : '/account?tab=security'); }}>Go to my account</Btn></Buttons></Modal>}
    {ask && me?.has_password !== false && <Modal title="Confirm it is you" onClose={() => close(false)}><form onSubmit={go}><p className="mb-4">{t('This step is signed with your name. Enter your password to continue.')}</p><Password label="Password" autoFocus autoComplete="current-password" value={pw} onValue={setPw} /><Problem e={err} className="mt-4" /><Buttons><Btn v="outlineBlack" onClick={() => close(false)}>Cancel</Btn><Btn type="submit" busy={busy} disabled={!pw}>Confirm</Btn></Buttons></form></Modal>}
    {warn && !ask && <Modal title="Are you still there?" onClose={() => { setWarn(false); w.current = false; void api('POST', '/auth/heartbeat', {}); }}><p>For safety you will be signed out in two minutes. Anything you typed on this page stays until then.</p><Buttons><Btn onClick={() => { setWarn(false); w.current = false; void api('POST', '/auth/heartbeat', {}); }}>Stay signed in</Btn></Buttons></Modal>}</>;
}
