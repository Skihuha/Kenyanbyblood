import { useQuery } from '@tanstack/react-query';
import { Building2, CalendarDays, Droplets, MapPin } from 'lucide-react';
import { type Drive, groups, units } from './lib/drives';
import { day, num } from './lib/format';
import { LinkBtn, Pill, Section, Stat, Table } from './ui';

export interface Rec { money: boolean; live: boolean; practice: boolean; model: { fixed: number; per_unit: number } | null; drives: Drive[] }
/** KBBF's own drives, from its workbook. Every page that lists drives reads this one answer. */
export const useRecord = () => useQuery<Rec>({ queryKey: ['/oversight/record'], refetchInterval: 60_000 });
/** On a practice system the invented drives say so, because they stand beside real ones. */
export const Practice = () => <Pill>Practice</Pill>;

/** The figures that matter most, at the top of a page. Nothing is drawn until there is a record. */
export function SoFar({ to }: { to: string }) {
  const l = useRecord().data?.drives ?? []; if (!l.length) return null; const y = l.map((d) => d.date.slice(0, 4)).sort(), last = [...l].sort((a, b) => b.date.localeCompare(a.date))[0]!;
  return <Section title="KBBF so far" sub={`Every drive from ${y[0]} to ${y.at(-1)}. The latest was ${last.name}, ${day(last.date)}.`} right={<LinkBtn to={to} v="outline" z="sm" arrow>All statistics</LinkBtn>}><div className="grid grid-cols-2 gap-4 lg:grid-cols-4"><Stat icon={Droplets} value={num(units(l))} label="Units given" /><Stat icon={CalendarDays} value={num(l.length)} label="Drives held" tone="green" /><Stat icon={MapPin} value={num(groups(l, (d) => d.county).length)} label="Counties reached" tone="black" /><Stat icon={Building2} value={num(groups(l, (d) => d.partner).length)} label="Hosts" tone="green" /></div></Section>;
}
/** The blood centre or satellite that worked at each drive. Spelling differs only in capitals, so that is put right here. */
export function Partners() {
  const l = useRecord().data?.drives ?? [], g = groups(l, (d) => d.team?.replace(/\bsatellite\b/i, 'Satellite') ?? null); if (!g.length) return null;
  return <Section title="Centres that have worked at KBBF drives" sub="From KBBF's own record. Most units first."><Table caption="Centres at KBBF drives" empty="None" rows={g} k={(x) => x.k} head={['Centre', 'Drives', 'Units', 'Average a drive', 'Latest']} row={(x) => [<b className="text-ink">{x.k}</b>, num(x.drives), num(x.units), num(x.avg), day(x.l.map((d) => d.date).sort().at(-1)!)]} /></Section>;
}
