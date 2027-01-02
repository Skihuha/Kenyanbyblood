import { Phone, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { get, qc } from '../lib/api';
import { today } from '../lib/format';
import { t } from '../lib/i18n';
import { useConfig, useMe } from '../me';
import { Btn, LinkBtn, Modal, OutBtn, cx, useToast } from '../ui';
import { Face, Her, Voice } from './her';
import { keepPlace, remember, startTour, stopTour, useKeep, useSay, useTour } from './say';
import { ASK, LEADS, type Step, TOURS, type Who, find } from './tours';

/** Whose tour this is. KBBF's administrators have none, and staff looking at the public pages see no Mkenya there. */
export function useWho(): Who | null { const me = useMe(), at = useLocation().pathname, m = me.data; if (me.isPending || (m && m.next !== 'home')) return null; if (!m) return 'visitor'; if (m.role === 'DONOR') return 'donor'; return m.role !== 'KBBF_ADMIN' && at.startsWith(TOURS[m.role as Who].home) ? (m.role as Who) : null; }
const staff = (w: Who) => w !== 'visitor' && w !== 'donor';
function useSteps(who: Who | null) { const { say } = useSay(), l = who ? TOURS[who].steps.filter((s) => say(s.id)) : []; return l.length > 2 ? l : []; }

/** Mkenya's place in a page frame: her button, what opens from it, and the tour while one is running. */
export function Guide() {
  const who = useWho(), tour = useTour(), { any, hidden } = useSay(); if (!who || !any) return null;
  return <>{!hidden && <Ask who={who} />}{tour?.who === who && <Tour key={tour.from ?? ''} who={who} from={tour.from} />}</>;
}
/** An offer on the first screen, in its own space above the work. It goes away for good once answered. */
export function Invite() {
  const who = useWho(), k = useKeep(), { say, hidden, tag } = useSay(), steps = useSteps(who), at = useLocation().pathname; if (!who || who === 'visitor' || hidden || at !== TOURS[who].home || k.met.includes(who) || !steps.length) return null;
  const line = say(staff(who) ? 'invite.staff' : 'invite.donor'); if (!line) return null; const bar = <section aria-label={t('Mkenya can show you around')} className="card flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:px-4"><Face className="size-11" /><p lang={tag} className="min-w-48 flex-1 text-md text-ink">{line}</p><div className="flex gap-2"><Btn z="sm" v="quiet" onClick={() => remember({ met: [...k.met, who] })}>Not now</Btn><Btn z="sm" v="dark" onClick={() => startTour(who)}>Show me around</Btn></div></section>;
  return staff(who) ? <div className="mb-4">{bar}</div> : <div className="wrap pt-5">{bar}</div>;
}
/** The quiet offer on the front page, for somebody who has never been here. */
export function FirstTime() { const who = useWho(), { say, hidden, tag } = useSay(), steps = useSteps(who), line = say('home.first'); if (who !== 'visitor' || hidden || !line || !steps.length) return null; return <div className="border-b border-line bg-white"><div className="wrap flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><Face className="size-11" /><p lang={tag} className="min-w-40 flex-1 font-semibold text-ink">{line}</p><Btn z="sm" v="outlineBlack" onClick={() => startTour('visitor')}>Show me around</Btn></div></div>; }
/** The way back for somebody who hid her. */
export function BringBack({ className }: { className?: string }) { const { hidden, any } = useSay(), who = useWho(); return hidden && any && who ? <button type="button" onClick={() => remember({ hide: false })} className={className}>{t('Show Mkenya')}</button> : null; }

function Ask({ who }: { who: Who }) {
  const { say, tag } = useSay(), at = useLocation().pathname, k = useKeep(), c = useConfig().data, toast = useToast(), [open, set] = useState(false), [q, pick] = useState<string | null>(null), steps = useSteps(who), work = staff(who);
  const ids = (ASK.find(([p]) => p.test(at))?.[1] ?? []).filter((x) => say(`ask.${x}.q`) && say(`ask.${x}.a`)), walk = TOURS[who].from.test(at) && steps.length > 0, hi = say(work ? 'staff.ask' : 'ask.hi'), resting = qc.getQueryData<any>(['/donor/home'])?.bookings?.some((b: any) => b.screening_status === 'DEFERRED' && b.event_date === today());
  const on = !!hi && (work ? walk : ids.length > 0) && !resting, left = k.at[who] && steps.some((s) => s.id === k.at[who]) ? k.at[who] : undefined, go = (from?: string) => { set(false); startTour(who, from); }, lead = q ? LEADS[q] : undefined;
  useEffect(() => { set(false); pick(null); }, [at]); useLayoutEffect(() => { if (work || !on) return; const e = document.documentElement.classList; e.add('with-mkenya'); return () => e.remove('with-mkenya'); }, [on, work]); if (!on) return null;
  const places = walk && <div><h3 className="mb-2 text-base">{t('Take me to')}</h3><ul className="flex flex-wrap gap-2">{steps.filter((s) => s.at && !s.id.endsWith('.end')).map((s) => <li key={s.id}><Btn v="outlineBlack" z="sm" onClick={() => go(s.id)}>{s.title}</Btn></li>)}</ul></div>;
  return <>{work ? <button type="button" data-guide="mkenya" onClick={() => set(true)} className="flex min-h-11 items-center gap-2 rounded-full pr-1 text-md font-medium hover:underline desk:min-h-7"><Face className="size-9 desk:size-7" /><span className="max-md:sr-only">Show me around</span></button>
    : <button type="button" data-guide="mkenya" aria-label={t('Ask Mkenya')} onClick={() => set(true)} className="no-print fixed right-3 bottom-3 z-20 grid size-14 place-items-center rounded-full border-2 border-white bg-white shadow-lift ring-1 ring-gray-300 transition-transform hover:scale-105 sm:right-5 sm:bottom-5"><Face className="size-full" /></button>}
    {open && <Modal title={work ? 'Show me around' : 'Ask Mkenya'} onClose={() => { set(false); pick(null); }}><div className="grid gap-5 text-base"><div className="flex items-end gap-3 rounded-lg bg-mist pr-4"><Her pose={q ? 'talk' : 'wave'} className="h-28 w-31 shrink-0" /><div aria-live="polite" lang={tag} className="self-center py-3 text-ink">{say(q ? `ask.${q}.a` : work ? 'staff.ask' : 'ask.hi')}</div></div>
      {lead && lead.to !== at && at !== '/register' && !(who === 'visitor' && lead.to.startsWith('/me')) && <LinkBtn to={lead.to} v="dark" arrow>{lead.label}</LinkBtn>}
      {ids.length > 0 && <ul className="grid gap-2">{ids.filter((x) => x !== q).map((x) => <li key={x}><button type="button" lang={tag} onClick={() => pick(x)} className="min-h-11 w-full rounded-lg border border-gray-300 px-3.5 py-2 text-left font-semibold text-ink hover:bg-gray-100">{say(`ask.${x}.q`)}</button></li>)}</ul>}
      {walk && <div className="flex flex-wrap gap-2"><Btn v={work ? 'dark' : 'outlineBlack'} onClick={() => go()}>{work ? 'Show me everything' : 'Show me around'}</Btn>{left && <Btn v="outlineBlack" onClick={() => go(left)}>Carry on where I stopped</Btn>}</div>}
      {work ? places : walk && <details><summary className="min-h-11 content-center font-semibold text-ink">{t('Take me to one place')}</summary><div className="pt-2">{places}</div></details>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><Voice /><div className="flex flex-wrap gap-2">{!work && c && <OutBtn icon={Phone} href={`tel:${c.support_phone.replace(/\s/g, '')}`}>Talk to KBBF</OutBtn>}<Btn z="sm" v="quiet" onClick={() => { remember({ hide: true }); toast(t(work ? 'Mkenya is hidden. She is in your account menu if you need her.' : 'Mkenya is hidden. You can bring her back at the foot of the page.')); }}>Hide Mkenya</Btn></div></div></div></Modal>}</>;
}

/** The drive a nurse or phlebotomist would open now: today's first, otherwise the next one. */
async function driveNow(): Promise<string | null> { try { const l = Object.values(await get<any>('/nurse/events')).filter((e: any) => e?.event_id && e.status === 'ACTIVE') as any[]; return (l.find((e) => e.event_date === today()) ?? l[0])?.event_id ?? null; } catch { return null; } }
type Box = { x: number; y: number; w: number; h: number }; const GAP = 12, PAD = 8;
/** Walks through the real pages. The page underneath is out of reach while it runs, so nothing can be pressed or sent by mistake. */
function Tour({ who, from }: { who: Who; from?: string }) {
  const { say, tag } = useSay(), nav = useNavigate(), at = useLocation().pathname, here = useRef(at); here.current = at;
  const [steps] = useState<Step[]>(() => TOURS[who].steps.filter((s) => say(s.id))), [i, set] = useState(() => Math.max(0, steps.findIndex((s) => s.id === from))), way = useRef(1), dlg = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null), [box, setBox] = useState<Box | null>(null), [spot, setSpot] = useState<{ x: number; y: number } | null>(null), [ready, setReady] = useState(false), drive = useRef<Promise<string | null> | null>(null);
  const s = steps[i], last = i === steps.length - 1, close = (done?: boolean) => { keepPlace(who, done ? undefined : s?.id); stopTour(); }, move = (d: number) => { if (!ready) return; way.current = d; setReady(false); set((n) => n + d); };
  useEffect(() => { const d = dlg.current!; d.showModal(); return () => d.close(); }, []);
  useEffect(() => {
    if (!s) { stopTour(); return; } let live = true, frame = 0, began = 0, el: HTMLElement | null = null, was = '';
    const pass = () => { if (!live) return; if (i === steps.length - 1 && way.current > 0) { track(); setReady(true); return; } const n = i + way.current; if (n < 0) { way.current = 1; set(i + 1); } else set(n); };
    /** Puts the place where it can be seen, between the page's header and her card. */
    const show = (e: HTMLElement) => { const fixed = (() => { for (let x: HTMLElement | null = e; x; x = x.parentElement) if (/fixed|sticky/.test(getComputedStyle(x).position)) return true; return false; })(); if (fixed) return; const r = e.getBoundingClientRect(), top = 84, room = innerHeight - top - (innerWidth < 1024 ? (card.current?.offsetHeight ?? 220) + 24 : 24); scrollTo({ top: scrollY + r.top - top - Math.max(0, (room - r.height) / 2), behavior: 'instant' }); };
    const track = () => { if (!live) return; frame = requestAnimationFrame(track); if (el && !el.isConnected) el = s.at ? find(s.at) : null; if (el && performance.now() - began < 1500) { const q = el.getBoundingClientRect(); if (q.top > innerHeight - 90 || q.bottom < 90) show(el); }   // the page may still be settling
      const r = el?.getBoundingClientRect(), b = r ? { x: Math.max(4, r.left - PAD), y: Math.max(4, r.top - PAD), w: 0, h: 0 } : null; if (r && b) { b.w = Math.min(innerWidth - 4, r.right + PAD) - b.x; b.h = Math.min(innerHeight - 4, r.bottom + PAD) - b.y; }
      const c = card.current!, cw = c.offsetWidth, ch = c.offsetHeight, W = innerWidth, H = innerHeight, clamp = (v: number, hi: number) => Math.max(GAP, Math.min(v, hi - GAP)); let p: { x: number; y: number };
      if (!b) p = { x: (W - cw) / 2, y: W < 1024 ? H - ch - GAP : (H - ch) / 2 }; else if (W < 1024) p = { x: (W - cw) / 2, y: b.y + b.h > H - ch - GAP * 2 && b.y > ch + GAP * 2 ? GAP : H - ch - GAP };
      else { const mid = clamp(b.y + b.h / 2 - ch / 2, H - ch); p = W - b.x - b.w > cw + GAP * 2 ? { x: b.x + b.w + GAP, y: mid } : b.x > cw + GAP * 2 ? { x: b.x - cw - GAP, y: mid } : H - b.y - b.h > ch + GAP * 2 ? { x: clamp(b.x, W - cw), y: b.y + b.h + GAP } : b.y > ch + GAP * 2 ? { x: clamp(b.x, W - cw), y: b.y - ch - GAP } : { x: W - cw - GAP * 2, y: H - ch - GAP * 2 }; }
      const now = JSON.stringify([b, p]); if (now !== was) { was = now; setBox(b); setSpot(p); } };
    void (async () => {
      let to = s.to; if (s.drive !== undefined) { const id = await (drive.current ??= driveNow()); if (!id) return pass(); to += `/${id}${s.drive}`; } if (!live) return; if (here.current !== to) nav(to);
      if (s.at) { const until = Date.now() + 6000; for (;;) { await new Promise((r) => setTimeout(r, 60)); if (!live) return; if (here.current === to && !document.querySelector('main .skeleton')) { el = find(s.at); if (el) break; if (Date.now() > until - 4500) return pass(); } if (Date.now() > until) return pass(); } show(el!); }
      else { await new Promise((r) => setTimeout(r, 60)); if (!live) return; scrollTo({ top: 0, behavior: 'instant' }); }
      began = performance.now(); track(); setReady(true); keepPlace(who, s.id);
    })(); return () => { live = false; cancelAnimationFrame(frame); };
  }, [i]);
  if (!s) return null; const pose = s.pose ?? (box && spot && box.x > spot.x + 200 ? 'point' : 'talk');
  return <dialog ref={dlg} aria-label={t('Mkenya shows you around')} data-tour={s.id} data-ready={ready} onCancel={(e) => { e.preventDefault(); close(); }} className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-transparent backdrop:backdrop-blur-none">
    <div aria-hidden data-spot={!!box} className={cx('fixed rounded-lg', box && ready ? 'outline-4 outline-offset-0 outline-red outline-solid' : '')} style={{ boxShadow: '0 0 0 9999px rgb(0 0 0 / .62)', ...(box && ready ? { left: box.x, top: box.y, width: box.w, height: box.h } : { left: '50%', top: '40%', width: 0, height: 0 }) }} />
    <div ref={card} className="fixed w-[min(25rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl bg-white text-body shadow-lift" style={spot ? { left: spot.x, top: spot.y } : { left: GAP, bottom: GAP }}>
      <div className="flex items-center justify-between gap-2 border-b border-line py-1 pr-1 pl-4"><h2 className="min-w-0 truncate text-base">{t(s.title)}</h2><span className="flex shrink-0 items-center gap-1"><span className="num text-sm">{t('{a} of {b}', { a: i + 1, b: steps.length })}</span><button type="button" aria-label={t('Stop the tour')} onClick={() => close()} className="grid size-11 place-items-center rounded-md text-ink hover:bg-gray-100"><X size={20} /></button></span></div>
      <div className="flex min-h-28 items-end gap-3 pr-4 pl-2"><Her pose={pose} className="h-26 w-29 shrink-0" /><p aria-live="polite" lang={tag} className="min-w-0 flex-1 self-center py-3 text-md leading-snug text-ink">{say(s.id)}</p></div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3"><Voice /><div className="flex gap-2">{i > 0 && <Btn z="sm" v="outlineBlack" onClick={() => move(-1)}>Back</Btn>}{last ? <Btn z="sm" v="dark" autoFocus onClick={() => close(true)}>Done</Btn> : <Btn z="sm" v="dark" autoFocus onClick={() => move(1)}>Next</Btn>}</div></div></div>
  </dialog>;
}
