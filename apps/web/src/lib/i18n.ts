import { useSyncExternalStore } from 'react';
import { SW } from './sw';
export type Lang = 'en' | 'sw';
let lang: Lang = (() => { try { return localStorage.getItem('lang') === 'sw' ? 'sw' : 'en'; } catch { return 'en'; } })(); const subs = new Set<() => void>();
export const getLang = () => lang;
export function setLang(l: Lang) { if (l === lang) return; lang = l; try { localStorage.setItem('lang', l); } catch { /* private window */ } document.documentElement.lang = l; subs.forEach((f) => f()); }
/** The English sentence is the key. Donor, public and sign-in text must have a Swahili entry; a test checks every one. */
export function t(s: string, v?: Record<string, string | number>) { const m = (lang === 'sw' && SW[s]) || s; return v ? m.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? '')) : m; }
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getLang);
