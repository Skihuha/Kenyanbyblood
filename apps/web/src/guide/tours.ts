/** Where Mkenya takes each kind of user. She only walks and points: a tour never presses, sends or changes anything.
 *  A step names a page and something on it, found by what is written there, so the screens themselves do not know about her:
 *    "h:Ready for you"  the box under that heading      "t:Check in"  the button, link, figure or field that starts with those words      "c:..."  a CSS selector
 *  The words are in packages/shared/src/mkenya.ts under the step's id. A place that is not on the page, such as a drive when there is none today, is passed over; `maybe` marks those for the tests. */
export type Who = 'visitor' | 'donor' | 'NURSE' | 'PHLEBOTOMIST' | 'SRBTC' | 'RBTC' | 'KNBTS' | 'PS_OVERSIGHT';
export type Pose = 'wave' | 'talk' | 'point' | 'cheer';
export interface Step { id: string; title: string; to: string; /** The page after the drive that is on today */ drive?: string; at?: string; pose?: Pose; maybe?: true }
export interface TourOf { home: string; /** Pages where a tour may start: never one with something half written on it */ from: RegExp; steps: Step[] }

const menu = (home: string): Step[] => [{ id: 'staff.menu', title: 'Your menu', to: home, at: 'c:nav[aria-label="Main"]' }, { id: 'staff.bell', title: 'Messages', to: home, at: 'c:header button[aria-label^="Messages"]' }], bye = (home: string): Step => ({ id: 'staff.end', title: 'The end', to: home, pose: 'cheer' });
const boards = (b: string): Step[] => [
  { id: 'board.filters', title: 'Year, host and county', to: b, at: 'c:main div:has(> [role="group"][aria-label="Year"])', maybe: true }, { id: 'board.headline', title: 'The main numbers', to: b, at: 'c:main section[aria-label="Headline figures"]', maybe: true }, { id: 'board.stands', title: 'What stands out', to: b, at: 'h:What stands out', maybe: true }, { id: 'board.days', title: 'Every day', to: b, at: 'h:Every day of the year', maybe: true },
  { id: 'board.places', title: 'The map', to: `${b}/places`, at: 'h:Map of drives', maybe: true }, { id: 'board.hosts', title: 'Hosts', to: `${b}/institutions`, at: 'h:Units by kind of host', maybe: true }, { id: 'board.dates', title: 'Days and months', to: `${b}/dates`, at: 'h:Units given', maybe: true },
  { id: 'board.rankings', title: 'Rankings', to: `${b}/rankings`, at: 'h:All drives', maybe: true }, { id: 'board.donors', title: 'Donors', to: `${b}/people`, at: 'h:The pulse of Kenya' }, { id: 'board.results', title: 'Drive results', to: `${b}/results`, at: 'h:From registering to giving', maybe: true }, { id: 'board.stock', title: 'Blood in stock', to: `${b}/supply`, at: 'h:Blood in stock' }, { id: 'board.where', title: 'Where the blood is', to: `${b}/supply`, at: 'h:Where the blood is' },
];
const after = (b: string): Step[] => [{ id: 'board.centres', title: 'Centres', to: `${b}/centres`, at: 'h:How well each centre keeps up' }, { id: 'board.reports', title: 'Reports', to: `${b}/reports`, at: 't:Download PDF' }];

export const TOURS: Record<Who, TourOf> = {
  visitor: { home: '/', from: /^\/(events(\/[\w-]+)?|centres|how-it-works|about|contact|at)?$/, steps: [
    { id: 'visitor.hi', title: 'Karibu', to: '/', pose: 'wave' }, { id: 'visitor.doors', title: 'Where to start', to: '/', at: 'c:[data-guide="doors"]' }, { id: 'visitor.calendar', title: 'The drive calendar', to: '/', at: 'c:[data-guide="calendar"]', maybe: true },
    { id: 'visitor.drives', title: 'All blood drives', to: '/events', at: 'c:main a[href*="/events/"]', maybe: true }, { id: 'visitor.how', title: 'What happens on the day', to: '/how-it-works', at: 'c:[data-guide="steps"]' }, { id: 'visitor.centres', title: 'Blood centres', to: '/centres', at: 'c:main li.card', maybe: true },
    { id: 'visitor.signup', title: 'Your own account', to: '/', at: 'c:main a[href$="/register"]', pose: 'cheer' }] },
  donor: { home: '/me', from: /^\/(me(\/(card|events|history))?|events(\/[\w-]+)?|centres|how-it-works|about|contact|at)?$/, steps: [
    { id: 'donor.hi', title: 'Karibu', to: '/me', pose: 'wave' }, { id: 'donor.date', title: 'When you can give again', to: '/me', at: 'c:[data-guide="date"]' }, { id: 'donor.calendar', title: 'The drive calendar', to: '/me', at: 'c:[data-guide="calendar"]' }, { id: 'donor.at', title: 'When you are at a drive', to: '/me', at: 'c:main a[href$="/at"].card' },
    { id: 'donor.card', title: 'My donor card', to: '/me/card', at: 'c:[data-guide="card"]' }, { id: 'donor.bookings', title: 'My bookings', to: '/me/events', at: 'c:main [role="group"]' }, { id: 'donor.history', title: 'My donations', to: '/me/history', at: 'c:main .stat' }, { id: 'donor.centres', title: 'Blood centres', to: '/centres', at: 'c:main li.card', maybe: true },
    { id: 'donor.settings', title: 'Profile and settings', to: '/me/settings', at: 'c:main [role="group"]' }, { id: 'donor.bell', title: 'Messages', to: '/me', at: 'c:[data-guide="bell"]' }, { id: 'donor.end', title: 'The end', to: '/me', at: 'c:[data-guide="mkenya"]', pose: 'cheer' }] },
  NURSE: { home: '/nurse', from: /^\/nurse(\/records)?$/, steps: [
    { id: 'nurse.hi', title: 'Karibu', to: '/nurse', pose: 'wave' }, ...menu('/nurse'), { id: 'nurse.drives', title: 'Your drives', to: '/nurse', at: 'c:main li.card', maybe: true }, { id: 'nurse.next', title: 'The next donor', to: '/nurse', drive: '', at: 't:Call next donor', maybe: true }, { id: 'nurse.checkin', title: 'Checking in', to: '/nurse', drive: '', at: 't:Check in', maybe: true }, { id: 'nurse.walkin', title: 'Walk-ins', to: '/nurse', drive: '', at: 't:Walk-in', maybe: true },
    { id: 'nurse.queue', title: 'The queue', to: '/nurse', drive: '', at: 'c:main div:has(> button[aria-pressed])', maybe: true }, { id: 'nurse.offline', title: 'Working without signal', to: '/nurse', drive: '', at: 'h:Work without signal', maybe: true }, { id: 'nurse.close', title: 'Closing the day', to: '/nurse', drive: '', at: 't:Close collection', maybe: true }, { id: 'nurse.records', title: 'Your records', to: '/nurse/records', at: 'c:main .stat' }, bye('/nurse')] },
  PHLEBOTOMIST: { home: '/phlebotomy', from: /^\/phlebotomy(\/records)?$/, steps: [
    { id: 'phleb.hi', title: 'Karibu', to: '/phlebotomy', pose: 'wave' }, ...menu('/phlebotomy'), { id: 'phleb.drives', title: 'Your drives', to: '/phlebotomy', at: 'c:main li.card', maybe: true }, { id: 'phleb.counts', title: 'The drive at a glance', to: '/phlebotomy', drive: '', at: 't:Waiting for a nurse', maybe: true }, { id: 'phleb.ready', title: 'Ready for you', to: '/phlebotomy', drive: '', at: 'h:Ready for you', maybe: true },
    { id: 'phleb.offline', title: 'Working without signal', to: '/phlebotomy', drive: '', at: 'h:Work without signal', maybe: true }, { id: 'phleb.close', title: 'Closing the day', to: '/phlebotomy', drive: '', at: 't:Close collection', maybe: true }, { id: 'phleb.records', title: 'Your records', to: '/phlebotomy/records', at: 'c:main .stat' }, bye('/phlebotomy')] },
  SRBTC: { home: '/srbtc', from: /^\/srbtc(\/(storage|stock|history))?$/, steps: [
    { id: 'srbtc.hi', title: 'Karibu', to: '/srbtc', pose: 'wave' }, ...menu('/srbtc'), { id: 'srbtc.coming', title: 'On the way to you', to: '/srbtc', at: 'h:Coming to you' }, { id: 'srbtc.store', title: 'Storing bags', to: '/srbtc/store', at: 'h:Store bags' },
    { id: 'srbtc.storage', title: 'Your fridges', to: '/srbtc/storage', at: 't:FRIDGE', maybe: true }, { id: 'srbtc.send', title: 'Sending tubes', to: '/srbtc/samples', at: 'h:Send samples' }, { id: 'srbtc.stock', title: 'Labels and ready blood', to: '/srbtc/stock', at: 'h:Ready to use' }, { id: 'srbtc.disposal', title: 'Disposal', to: '/srbtc/disposal', at: 'h:Disposal' }, { id: 'srbtc.history', title: 'History', to: '/srbtc/history', at: 'h:Received' }, bye('/srbtc')] },
  RBTC: { home: '/rbtc', from: /^\/rbtc(\/stock)?$/, steps: [
    { id: 'rbtc.hi', title: 'Karibu', to: '/rbtc', pose: 'wave' }, ...menu('/rbtc'), { id: 'rbtc.today', title: 'Your work today', to: '/rbtc', at: 't:On the way' }, { id: 'rbtc.coming', title: 'Tubes on the way', to: '/rbtc', at: 'h:Samples on the way to you' }, { id: 'rbtc.sheet', title: 'Entering results', to: '/rbtc/sheet', at: 'h:Enter results' }, { id: 'rbtc.sign', title: 'Signing', to: '/rbtc/sign', at: 'h:Sign results' },
    { id: 'rbtc.queue', title: 'The testing queue', to: '/rbtc/queue', at: 't:Open a bag' }, { id: 'rbtc.stock', title: 'Safe stock', to: '/rbtc/stock', at: 'h:Ready to use' }, { id: 'rbtc.disposal', title: 'Disposal', to: '/rbtc/disposal', at: 'h:Disposal' }, bye('/rbtc')] },
  KNBTS: { home: '/national', from: /^\/national(\/(places|institutions|dates|rankings|people|results|supply|drives|centres|reports))?$/, steps: [
    { id: 'national.hi', title: 'Karibu', to: '/national', pose: 'wave' }, ...menu('/national'), ...boards('/national'), { id: 'national.drives', title: 'Drives', to: '/national/drives', at: 't:Create drive' }, ...after('/national'), bye('/national')] },
  PS_OVERSIGHT: { home: '/executive', from: /^\/executive(\/\w+)?$/, steps: [
    { id: 'executive.hi', title: 'Karibu', to: '/executive', pose: 'wave' }, ...menu('/executive'), ...boards('/executive'), { id: 'executive.drives', title: 'Drives', to: '/executive/drives', at: 'h:Coming up' }, ...after('/executive'), bye('/executive')] },
};

/** What can be asked on each page, and where the answer leads. Pages with health questions, results or account trouble have none. */
export const ASK: [page: RegExp, ids: string[]][] = [
  [/^\/$/, ['who', 'time', 'goes', 'near']], [/^\/events$/, ['bring', 'walkin', 'time']], [/^\/events\/[\w-]+$/, ['bring', 'time', 'walkin']], [/^\/centres$/, ['near', 'goes']], [/^\/how-it-works$/, ['hurt', 'often', 'who', 'private']], [/^\/(about|contact)$/, ['who', 'goes']], [/^\/at$/, ['number', 'walkin', 'bring']],
  [/^\/register$/, ['id', 'private']], [/^\/me$/, ['often', 'change', 'private']], [/^\/me\/card$/, ['card', 'number']], [/^\/me\/events$/, ['change', 'bring', 'time']], [/^\/me\/history$/, ['goes', 'often']], [/^\/me\/settings$/, ['private', 'id']],
];
export const LEADS: Record<string, { to: string; label: string }> = { walkin: { to: '/events', label: 'See the drives' }, near: { to: '/centres', label: 'Find a centre' }, number: { to: '/at', label: 'Register at the drive' }, often: { to: '/how-it-works', label: 'How it works' }, who: { to: '/how-it-works', label: 'How it works' }, change: { to: '/me/events', label: 'My bookings' } };

const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }, words = (e: Element) => (e.textContent ?? '').trim();
/** Finds a step's place on the page as it is now, or null. */
export function find(at: string): HTMLElement | null {
  const kind = at[0], what = at.slice(2); if (kind === 'c') return ([...document.querySelectorAll<HTMLElement>(what)].find(shown) ?? null);
  const e = [...document.querySelectorAll<HTMLElement>(kind === 'h' ? 'main h1, main h2, main h3' : 'main button, main a, main label, main .stat')].find((x) => words(x).startsWith(what) && shown(x)); if (!e) return null;
  if (kind === 'h') return e.tagName === 'H1' ? e.parentElement!.parentElement! : (e.closest<HTMLElement>('main section, main .card') ?? e.parentElement!);
  return e.tagName === 'LABEL' ? e.parentElement!.parentElement! : e;
}
