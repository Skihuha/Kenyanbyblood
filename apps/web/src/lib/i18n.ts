import { useSyncExternalStore } from 'react';
import { SW } from './sw';
export type Lang = 'en' | 'sw';
let lang: Lang = (() => { try { return localStorage.getItem('lang') === 'sw' ? 'sw' : 'en'; } catch { return 'en'; } })(); const subs = new Set<() => void>();
export const getLang = () => lang;
export function setLang(l: Lang) { if (l === lang) return; lang = l; try { localStorage.setItem('lang', l); } catch { /* private window */ } document.documentElement.lang = l; subs.forEach((f) => f()); }
/** The English sentence is the key. Donor, public and sign-in text must have a Swahili entry; a test checks every one. */
/** "3 bag(s)" reads as "3 bags", and "1 bag(s)" as "1 bag". */
const plural = (s: string) => (s.includes('(s)') ? s.replace(/(\d+)((?: [\w-]+)*? [\w-]+)\(s\)/g, (_, n, w) => n + w + (n === '1' ? '' : 's')) : s);
/** English that had no Swahili on the pages opened so far. The browser tests fail if a donor page adds any. */
export const missing = new Set<string>(); const made = new Set<string>(Object.values(SW)); (globalThis as any).kbbfMissing = () => [...missing];
export function t(s: string, v?: Record<string, string | number>) { if (lang === 'sw' && !SW[s] && !made.has(s) && /[a-z]{2}/.test(s)) missing.add(s); const m = (lang === 'sw' && SW[s]) || s, r = plural(v ? m.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? '')) : m); if (lang === 'sw' && v) made.add(r); return r; }
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getLang);
