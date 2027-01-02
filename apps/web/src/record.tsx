import { useQuery } from '@tanstack/react-query';
import { CountUp } from './charts';
import { Figures, Meter, MiniBars, Spark, Tile } from './motion';
import { Building2, CalendarDays, Droplets, MapPin } from 'lucide-react';
import { type Drive, groups, periods, units } from './lib/drives';
import { day, num } from './lib/format';
import { LinkBtn, Pill, Section, Table, Btn, Empty } from './ui';

export interface Rec { money: boolean; live: boolean; practice: boolean; model: { fixed: number; per_unit: number } | null; drives: Drive[] }
/** KBBF's own drives, from its workbook. Every page that lists drives reads this one answer. */
export const useRecord = () => useQuery<Rec>({ queryKey: ['/oversight/record'], refetchInterval: 60_000 });
/** On a practice system the invented drives say so, because they stand beside real ones. */
export const Practice = () => <Pill>Practice</Pill>;

/** The figures that matter most, at the top of a page. Nothing is drawn until there is a record. */
export function SoFar({ to }: { to: string }) {
  const q = useRecord(), l = q.data?.drives ?? [];
  // The space is kept while the record loads, so nothing below slides away from under a finger or a mouse.
  if (q.isPending) return <div role="status" aria-label="Loading"><div className="skeleton mb-3 h-11 w-60 rounded-lg" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-41 rounded-xl" />)}</div></div>;
  if (q.isError && !q.data) return <Empty title="The record of past drives could not be loaded"><Btn z="sm" v="outlineBlack" onClick={() => void q.refetch()}>Try again</Btn></Empty>;
  if (!l.length) return null; const y = l.map((d) => d.date.slice(0, 4)).sort(), last = [...l].sort((a, b) => b.date.localeCompare(a.date))[0]!, years = periods(l, 'year'), places = groups(l, (d) => d.county), hosts = groups(l, (d) => d.partner), back = hosts.filter((h) => h.drives > 1).length;
  return <Section className="!mb-0" title="KBBF so far" sub={`Every drive from ${y[0]} to ${y.at(-1)}. The latest was ${last.name}, ${day(last.date)}.`} right={<LinkBtn to={to} v="outline" z="sm" arrow>All statistics</LinkBtn>}><Figures cols="grid-cols-2 lg:grid-cols-4"><Tile icon={Droplets} label="Units given" value={<CountUp value={units(l)} />} note={`Latest: ${num(last.units)} at ${last.name}`}><Spark v={periods(l, 'quarter').map((x) => x.units)} /></Tile><Tile icon={CalendarDays} label="Drives held" value={<CountUp value={l.length} />} note={years.length > 1 ? `${years.at(-1)!.drives} in ${years.at(-1)!.k}, ${years.at(-2)!.drives} in ${years.at(-2)!.k}` : years[0]!.k}><MiniBars v={years.map((x) => x.drives)} /></Tile><Tile icon={MapPin} label="Counties reached" value={<><CountUp value={places.length} /><span className="text-base font-semibold text-body"> of 47</span></>} note={`Most units: ${places[0]!.k}`}><span className="flex h-10 items-end"><Meter wide v={places.length} max={47} /></span></Tile><Tile icon={Building2} label="Hosts" value={<CountUp value={hosts.length} />} note={`${back} came back for another drive`}><span className="flex h-10 items-end"><Meter wide v={back} max={hosts.length} color="#1F2430" /></span></Tile></Figures></Section>;
}
/** The blood centre or satellite that worked at each drive. Spelling differs only in capitals, so that is put right here. */
export function Partners() {
  const l = useRecord().data?.drives ?? [], g = groups(l, (d) => d.team?.replace(/\bsatellite\b/i, 'Satellite') ?? null); if (!g.length) return null;
  return <Section title="Centres that have worked at KBBF drives" sub="From KBBF's own record. Most units first."><Table caption="Centres at KBBF drives" empty="None" rows={g} k={(x) => x.k} head={['Centre', 'Drives', 'Units', 'Average a drive', 'Latest']} row={(x) => [<b className="text-ink">{x.k}</b>, num(x.drives), num(x.units), num(x.avg), day(x.l.map((d) => d.date).sort().at(-1)!)]} /></Section>;
}
