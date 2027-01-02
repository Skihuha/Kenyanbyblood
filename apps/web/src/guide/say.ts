import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { MkenyaLang } from '@kbbf/shared';
import { useMe } from '../me';
import type { Who } from './tours';

/** What this device remembers about Mkenya: hidden or not, which voice, who has met her, and where a tour stopped. Nothing leaves the device. */
interface Keep { hide: boolean; lang?: MkenyaLang; met: string[]; at: Partial<Record<Who, string>> }
let keep: Keep = (() => { const k: Keep = { hide: false, met: [], at: {} }; try { return { ...k, ...JSON.parse(localStorage.getItem('mkenya') ?? '{}') }; } catch { return k; } })(), run: { who: Who; from?: string } | null = null;
const subs = new Set<() => void>(), on = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; }, tell = () => subs.forEach((f) => f());
export function remember(p: Partial<Keep>) { keep = { ...keep, ...p }; try { localStorage.setItem('mkenya', JSON.stringify(keep)); } catch { /* private window */ } tell(); }
/** Where each tour had got to, read at the moment it is needed. */
export const keepPlace = (who: Who, step?: string) => remember({ at: { ...keep.at, [who]: step } });
export const useKeep = () => useSyncExternalStore(on, () => keep);
/** A tour starts only when somebody presses for it. */
export const startTour = (who: Who, from?: string) => { run = { who, from }; remember({ met: [...new Set([...keep.met, who])] }); };
export const stopTour = () => { run = null; tell(); };
export const useTour = () => useSyncExternalStore(on, () => run);

/** Her approved words, in the voice chosen. A line KBBF has not approved comes back as null, and then nothing of hers is shown. Everything else works without her. */
export function useSay() {
  const q = useQuery<{ lines: Record<string, Record<MkenyaLang, string>> }>({ queryKey: ['/public/mkenya'], staleTime: 300_000, retry: false, refetchOnWindowFocus: false }), k = useKeep(), me = useMe().data, lang: MkenyaLang = k.lang ?? (me && me.role !== 'DONOR' ? 'en' : 'sheng'), lines = q.data?.lines;
  return { lang, hidden: k.hide, any: !!lines && Object.keys(lines).length > 0, say: (id: string): string | null => lines?.[id]?.[lang] ?? null, /** Sheng is read out by a Swahili voice */ tag: lang === 'sheng' ? 'sw' : 'en' };
}
