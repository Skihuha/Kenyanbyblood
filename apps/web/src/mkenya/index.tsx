/** Mkenya, KBBF's 3D character. Copy this folder and the files in public/mkenya to use her on another React 19 site. How to: mkenya/docs/README.md */
import { Component, type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { SceneProps } from './types';

export * from './types';
const Scene = lazy(() => import('./scene'));
export type MkenyaProps = Partial<Pick<SceneProps, 'animation' | 'loop' | 'face' | 'scale' | 'position' | 'rotation' | 'view' | 'lights' | 'background' | 'shadow' | 'onReady' | 'onEnd'>> & {
  /** Folder that holds mkenya.bin, mkenya-lite.bin and poster.webp. */ base: string;
  /** What a screen reader says. */ label: string;
  /** auto sends the light version to phones, slow computers and anyone saving data. */ quality?: 'auto' | 'full' | 'lite';
  /** Shown over the picture when she cannot move, for example on a device without WebGL. */ note?: ReactNode; className?: string;
};
let able: boolean | undefined;
const webgl = () => (able ??= (() => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g && 'DecompressionStream' in window; } catch { return false; } })());
const small = () => matchMedia('(max-width: 767px), (pointer: coarse)').matches || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
class Guard extends Component<{ onLost: () => void; children: ReactNode }, { bad: boolean }> { override state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } override componentDidCatch() { this.props.onLost(); } override render() { return this.state.bad ? null : this.props.children; } }
const REST: [number, number, number] = [0, 0, 0], NONE = {};

export function Mkenya({ base, label, quality = 'auto', note, className, animation = 'Idle', loop = true, scale = 1, position = REST, rotation = -0.26, view = 'full', lights = NONE, shadow = true, onReady, ...p }: MkenyaProps) {
  const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [seen, setSeen] = useState(false), [ready, setReady] = useState(false), [lost, setLost] = useState(false), [still, setStill] = useState(false), [src, setSrc] = useState(''), told = useRef(onReady); told.current = onReady;
  useEffect(() => {
    if (!webgl()) { setLost(true); return; } setSrc(`${base}/mkenya${quality === 'lite' || (quality === 'auto' && small()) ? '-lite' : ''}.bin`);
    const m = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => setStill(m.matches); calm(); m.addEventListener('change', calm); const el = box.current!, shown = () => setSeen(!document.hidden && el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight);
    const a = new IntersectionObserver((e) => { if (e.at(-1)?.isIntersecting) { setNear(true); a.disconnect(); } }, { rootMargin: '300px' }), b = new IntersectionObserver((e) => setSeen(!!e.at(-1)?.isIntersecting && !document.hidden)); a.observe(el); b.observe(el); document.addEventListener('visibilitychange', shown);
    return () => { a.disconnect(); b.disconnect(); m.removeEventListener('change', calm); document.removeEventListener('visibilitychange', shown); };
  }, [base, quality]);
  const onLost = useCallback(() => { setLost(true); setReady(false); }, []), up = useCallback(() => { setReady(true); told.current?.(); }, []);
  const onSlow = useCallback(() => { const lite = `${base}/mkenya-lite.bin`; if (quality !== 'auto' || src === lite) return false; setSrc(lite); return true; }, [base, quality, src]);
  return <div ref={box} role="img" aria-label={label} data-mkenya={lost ? 'picture' : ready ? 'ready' : 'loading'} data-clip={animation} className={className} style={{ position: 'relative', overflow: 'hidden', background: p.background }}>
    {!ready && <img src={`${base}/poster.webp`} alt="" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: view === 'full' ? 'contain' : 'cover', objectPosition: view === 'full' ? 'center' : 'top', opacity: lost ? 1 : 0.35 }} />}
    {near && !lost && src && <Guard onLost={onLost}><Suspense fallback={null}><Scene {...{ src, animation, loop, scale, position, rotation, view, lights, shadow, still, onLost, onSlow }} {...p} run={seen} onReady={up} /></Suspense></Guard>}
    {lost && note}
  </div>;
}
