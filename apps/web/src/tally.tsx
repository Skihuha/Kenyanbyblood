import { useSeen } from './charts';
/** A number you can see: one small picture for each thing counted, appearing one after another. The figure beside it says the same in words. */
const SHAPES = { donors: 'M8 1.500c3.200 4 5 6.300 5 8.700a5 5 0 0 1-10 0c0-2.400 1.800-4.700 5-8.700z', drives: 'M3.500 2h9A1.500 1.500 0 0 1 14 3.500v9a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 2 12.500v-9A1.500 1.500 0 0 1 3.500 2z', locations: 'M8 1a5.200 5.200 0 0 0-5.200 5.200C2.800 10 8 15 8 15s5.200-5 5.200-8.800A5.200 5.200 0 0 0 8 1zm0 3.400a1.900 1.900 0 1 1 0 3.800 1.900 1.900 0 0 1 0-3.800z' } as const;
export function Tally({ n, shape }: { n: number; shape: keyof typeof SHAPES }) {
  const [r, on] = useSeen<HTMLDivElement>(), few = n <= 24, count = Math.min(n, 120);
  return <div ref={r} aria-hidden className="flex flex-wrap content-start gap-1">{Array.from({ length: count }, (_, i) => <svg key={i} viewBox="0 0 16 16" className={few ? 'size-7' : 'size-4'}><path d={SHAPES[shape]} fillRule="evenodd" className={on ? 'tally' : undefined} fill={shape === 'donors' ? '#DC241F' : shape === 'drives' ? '#111827' : '#006600'} style={{ animationDelay: `${i * (few ? 60 : 18)}ms` }} /></svg>)}</div>;
}
