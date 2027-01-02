import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import map from './kenya-dots.json';
import { still } from './charts';
import type { Any } from './lib/api';
import { cx } from './ui';

const W = 588, H = 706, REACH = 300, TURN = 6500;
/** The moving background: Kenya in dots, with light spreading from the counties that have a drive coming up. Nairobi stands in when there is none.
 * It is drawn 30 times a second at most, rests when nobody can see it, and stands still for anyone who has asked their device for less motion. */
export function Lights({ light, className }: { light?: boolean; className?: string }) {
  const el = useRef<HTMLCanvasElement>(null), ev = useQuery<Any[]>({ queryKey: ['/public/events'] }).data, key = [...new Set((ev ?? []).map((e) => e.county as string))].slice(0, 6).join('|');
  useEffect(() => {
    const c = el.current, g = c?.getContext('2d'); if (!c || !g) return;
    const at = map.at as unknown as Record<string, [number, number]>, from = key.split('|').map((k) => at[k]).filter((x) => !!x), src = from.length ? from : [at.Nairobi!], n = map.dots.length / 2, far = src.map(([x, y]) => Float32Array.from({ length: n }, (_, i) => Math.hypot(map.dots[i * 2]! - x, map.dots[i * 2 + 1]! - y)));
    let k = 1, f = 0, last = 0, seen = true;
    const draw = (now: number) => {
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = light ? '#B01C19' : '#fff';
      for (let i = 0; i < n; i++) { let glow = 0; for (let s = 0; s < src.length; s++) { const p = (now / TURN + s / src.length) % 1, d = (far[s]![i]! - p * REACH) / 26; if (d > -3 && d < 3) glow = Math.max(glow, Math.exp(-d * d) * (1 - p)); } g.globalAlpha = (light ? 0.1 : 0.2) + glow * (light ? 0.35 : 0.75); g.beginPath(); g.arc(map.dots[i * 2]!, map.dots[i * 2 + 1]!, 2.6 + glow * 3, 0, 7); g.fill(); }
      for (const [x, y] of src) { g.globalAlpha = light ? 0.5 : 1; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
    };
    const size = () => { const w = c.clientWidth * Math.min(2, devicePixelRatio || 1); c.width = w; c.height = (w * H) / W; k = w / W; draw(last || TURN * 0.35); };
    const run = (now: number) => { if (now - last > 32) { last = now; draw(now); } f = requestAnimationFrame(run); }, go = () => { cancelAnimationFrame(f); if (seen && !document.hidden && !still()) f = requestAnimationFrame(run); };
    const r = new ResizeObserver(size), o = new IntersectionObserver((x) => { seen = !!x.at(-1)?.isIntersecting; go(); }); size(); r.observe(c); o.observe(c); document.addEventListener('visibilitychange', go); go();
    return () => { cancelAnimationFrame(f); r.disconnect(); o.disconnect(); document.removeEventListener('visibilitychange', go); };
  }, [key, light]);
  return <canvas ref={el} aria-hidden className={cx('pointer-events-none absolute aspect-[588/706]', className)} />;
}
