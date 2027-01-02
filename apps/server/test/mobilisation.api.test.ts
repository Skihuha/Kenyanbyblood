import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addDays } from '@kbbf/shared';
import { ANSWERS, GOOD, type Kit, boot, madeUp, uuid, world } from './kit.js';
const P1 = madeUp();
let k: Kit, w: Awaited<ReturnType<typeof world>>; beforeAll(async () => { k = await boot(); w = await world(k); }); afterAll(() => k.close());
const bag = (id: string, q: string, o = {}) => ({ bag_id: id, queue_entry_id: q, volume_ml: 450, collection_time: new Date().toISOString(), blood_type: 'O+', entry_method: 'SCANNED', ...o });

describe('a donor gives blood', () => {
  it('from registering at the drive to the donor card and the centre, each person doing only their own part', async () => {
    const ev = await w.drive({ sub_county: 'Malindi' }), u = (p: string) => `/nurse/events/${ev}${p}`, d = await k.donor({ account: true, first: 'Neema' }); await k.sys((tx) => tx`update bms.donors set email='neema@test.invalid' where donor_id=${d.id}`);
    // the team joins
    expect((await w.nurse.call('GET', '/nurse/events')).body.find((x: any) => x.event_id === ev).joined_at).toBeNull(); expect((await w.nurse.call('POST', u('/join'))).status).toBe(200); expect((await w.phleb.call('POST', u('/join'))).status).toBe(200);
    expect((await w.admin.call('GET', `/drives/${ev}`)).body.team.filter((x: any) => x.joined_at).map((x: any) => x.role).sort()).toEqual(['NURSE', 'PHLEBOTOMIST']);
    // the donor registers at the drive and answers the questions there
    expect((await d.me.call('GET', '/donor/home')).body.today.map((e: any) => e.event_id)).toContain(ev);
    expect((await d.me.call('POST', '/donor/arrivals', { event_id: ev })).body.code).toBe('ANSWERS_NEEDED');
    const a = await d.me.call('POST', '/donor/arrivals', { event_id: ev, answers: { ...ANSWERS, medication: 'yes' } }); expect(a.body).toMatchObject({ queue_number: 1, ahead: 0, screening_status: 'PENDING' }); expect((await d.me.call('POST', '/donor/arrivals', { event_id: ev, answers: ANSWERS })).body.queue_number).toBe(1);
    // the nurse sees them with their answers; the phlebotomist does not see them yet
    const q = a.body.queue_entry_id, seen = (await w.nurse.call('GET', u('/state'))).body.entries.find((x: any) => x.queue_entry_id === q); expect(seen).toMatchObject({ first_name: 'Neema', self_arrived: true, answers: { medication: 'yes' } }); expect(seen.flags.length).toBe(1);
    let ph = (await w.phleb.call('GET', u('/state'))).body; expect(ph.entries).toEqual([]); expect(ph.counts).toMatchObject({ waiting: 1, cleared: 0 });
    expect((await w.phleb.call('POST', u('/bags'), bag('MOB000001', q))).body.code).toBe('NOT_CLEARED'); expect((await w.phleb.call('POST', u(`/queue/${q}/outcome`), GOOD)).body.code).toBe('FORBIDDEN');
    await w.nurse.call('POST', u(`/queue/${q}/start`)); expect((await w.nurse.call('POST', u(`/queue/${q}/answers`), { answers: ANSWERS })).status).toBe(200); expect((await w.nurse.call('GET', u('/state'))).body.entries[0].flags).toEqual([]); expect((await w.nurse.call('POST', u(`/queue/${q}/outcome`), GOOD)).status).toBe(200);
    ph = await w.phleb.call('GET', u('/state')); expect(ph.body.entries.length).toBe(1); expect(ph.body.entries[0]).toMatchObject({ first_name: 'Neema', answers: null, flags: [], medical_hold: null }); expect(ph.raw).not.toContain('medication');
    expect((await w.nurse.call('POST', u('/bags'), bag('MOB000001', q))).body.code).toBe('FORBIDDEN');
    // the bag adds up at the destination at once
    const before = (await w.srbtc.call('GET', '/srbtc/home')).body.coming; expect(before.tally.at_drives).toBe(0); expect(before.drives.find((x: any) => x.event_id === ev).bags).toBeNull();
    expect((await w.phleb.call('POST', u('/bags'), bag('MOB000001', q))).body).toEqual({ bag_id: 'MOB000001', bags: 1 });
    const now = (await w.srbtc.call('GET', '/srbtc/home')).body; expect(now.coming.tally.at_drives).toBe(1); expect(now.coming.drives.find((x: any) => x.event_id === ev)).toMatchObject({ bags: 1, ml: 450, types: { 'O+': 1 } }); expect(now.bags).toEqual([]); expect((await w.rbtc.call('GET', '/rbtc/home')).body.coming.tally.at_drives).toBe(0);
    // the donor card goes to the inbox and shows in the app
    const m = await k.sys((tx) => tx`select channel, status, params from bms.notifications where template_key='donor.card' and recipient_donor_id=${d.id} order by channel::text`); expect(m.map((x: any) => x.channel).sort()).toEqual(['EMAIL', 'IN_APP', 'SMS']); expect((await d.me.call('GET', '/me/messages')).raw).toContain('Your donor card is ready');
    // closing hands the bags over by itself
    const h = uuid(), c = await w.phleb.call('POST', u('/close'), { bags: 1, handover_id: h }); expect(c.body).toMatchObject({ handover_id: h, bags: 1, destination: 'Kilifi SRBTC' }); const home = (await w.srbtc.call('GET', '/srbtc/home')).body; expect(home.coming.tally).toMatchObject({ at_drives: 0, on_the_way: 1 }); expect(home.inbound[0]).toMatchObject({ id: h, bag_count_logged: 1 });
    expect((await w.srbtc.call('POST', `/srbtc/handovers/${h}/receipt`, { bag_ids: ['MOB000001'] })).body.matched).toBe(true);
    // both keep their record
    const n = (await w.nurse.call('GET', '/nurse/records')).body; expect(n.totals).toMatchObject({ served: 1, cleared: 1, rested: 0, today: 1, drives: 1 }); expect(n.rows[0]).toMatchObject({ first_name: 'Neema', gave: true, hb: 13.5 }); expect((await w.nurse2.call('GET', '/nurse/records')).body.rows).toEqual([]);
    const p = (await w.phleb.call('GET', '/phlebotomy/records')).body; expect(p.totals).toMatchObject({ units: 1, ml: 450, today: 1 }); expect(p.rows[0]).toMatchObject({ bag_id: 'MOB000001', stage: 'RECEIVED', destination: 'Kilifi SRBTC' }); expect(JSON.stringify([n, p])).not.toMatch(/phone|national_id|"email"/);
  });
  it('registers at a drive only on its day, and a nurse can take out someone who is not there', async () => {
    const later = await w.drive({ event_date: addDays(w.today, 2) }), ev = await w.drive(), d = await k.donor({ account: true }); expect((await d.me.call('POST', '/donor/arrivals', { event_id: later, answers: ANSWERS })).body.code).toBe('NOT_TODAY');
    const b = await d.me.call('POST', '/donor/bookings', { event_id: ev, slot_id: null, answers: ANSWERS }); expect(b.body.queue_number).toBeNull(); const a = await d.me.call('POST', '/donor/arrivals', { event_id: ev }); expect(a.body.queue_entry_id).toBe(b.body.queue_entry_id); expect(a.body.queue_number).toBe(1);
    expect((await w.nurse.call('POST', `/nurse/events/${ev}/queue/${a.body.queue_entry_id}/not-here`)).status).toBe(200); expect((await d.me.call('POST', '/donor/arrivals', { event_id: ev })).body.queue_number).toBe(2);
    await k.sys((tx) => tx`update bms.donors set medical_hold=true where donor_id=${d.id}`); const r = await d.me.call('POST', '/donor/arrivals', { event_id: later, answers: ANSWERS }); expect(r.body.code).toBe('CONTACT_KBBF');
  });
  it('asks what is about today on the day, and takes no form that is incomplete or not agreed to', async () => {
    const { feeling_well: _f, eaten_6h: _e, ...ahead } = ANSWERS, later = await w.drive({ event_date: addDays(w.today, 5) }), ev = await w.drive(), d = await k.donor({ account: true }), kept = async (e: string) => (await k.sys((tx) => tx`select answers, answer_flags from bms.donor_queue_entries where event_id=${e} and donor_id=${d.id}`))[0]!;
    const { agreed: _g, ...unsigned } = ANSWERS; expect((await d.me.call('POST', '/donor/bookings', { event_id: later, slot_id: null, answers: unsigned })).body.code).toBe('ANSWERS_NEEDED');
    const { pregnant_breastfeeding: _p, ...short } = ahead; expect((await d.me.call('POST', '/donor/bookings', { event_id: later, slot_id: null, answers: short })).body.code).toBe('ANSWERS_NEEDED');
    expect((await d.me.call('POST', '/donor/bookings', { event_id: later, slot_id: null, answers: ANSWERS })).status).toBe(200); let r = await kept(later); expect(r.answers).not.toHaveProperty('feeling_well'); expect(r.answers.signed).toMatchObject({ by: 'donor' }); expect(r.answers.agreed.research).toBe(false);
    // the day comes
    await k.sys(async (tx) => { await tx`update bms.drive_events set event_date=bms.today() where event_id=${later}`; }); expect((await d.me.call('POST', '/donor/arrivals', { event_id: later })).body.code).toBe('ANSWERS_NEEDED'); expect((await d.me.call('POST', '/donor/arrivals', { event_id: later, answers: { feeling_well: 'yes' } })).body.code).toBe('ANSWERS_NEEDED');
    expect((await d.me.call('POST', '/donor/arrivals', { event_id: later, answers: { feeling_well: 'yes', eaten_6h: 'no' } })).status).toBe(200); r = await kept(later); expect(r.answers).toMatchObject({ ...ANSWERS, eaten_6h: 'no' }); expect(r.answer_flags).toEqual(['eaten_6h']);
    // without a booking the two answers alone are not enough, whatever was said at another drive
    expect((await d.me.call('POST', '/donor/arrivals', { event_id: ev, answers: { feeling_well: 'yes', eaten_6h: 'yes' } })).body.code).toBe('ANSWERS_NEEDED');
  });
  it('will not publish a drive without a phlebotomist, or put a nurse in that place', async () => {
    const make = (o: object) => w.admin.call('POST', '/drives', w.form(o)); const r = await make({ phlebotomist_ids: [] }); expect((await w.admin.call('POST', `/drives/${r.body.event_id}/activate`)).body.code).toBe('NEEDS_PHLEBOTOMIST'); expect((await make({ phlebotomist_ids: [w.nurse.user_id] })).body.fields).toHaveProperty('phlebotomist_ids'); expect((await make({ sub_county: 'Westlands' })).body.fields).toHaveProperty('sub_county');
  });
  it('writes the card email: beautiful, attached, safe, and without a clinical word', async () => {
    const { cardMail } = await import('../src/card-mail.js'); for (const language of ['en', 'sw']) { const m = await cardMail({ first_name: '<b>Neema</b>', last_name: 'Demo', donor_ref: 'don_ABCDEFGH', blood_type: 'O+', donations: 3, language }, 'Kilifi & Malindi Drive'); expect(m.html).toContain('MKENYA DAMU'); expect(m.html).toContain('&lt;b&gt;Neema'); expect(m.html).not.toContain('<b>Neema'); expect(m.html).toContain('Kilifi &amp; Malindi'); expect(m.html + m.text).not.toMatch(/\bhiv\b|hepat|syph|ukimwi|kaswende|reactive|reject/i); expect(Buffer.from(m.attachments![0]!.content, 'base64').subarray(0, 4).toString()).toBe('%PDF'); expect(m.attachments![1]!.content_id).toBe('donor-qr'); }
  });
});

describe('sign in with Google', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const jar = () => { const c: Record<string, string> = {}; return { c, go: async (url: string) => { const r = await k.app.inject({ method: 'GET', url: url.startsWith('/api') ? url : '/api/v1' + url, headers: { cookie: Object.entries(c).map(([a, b]) => `${a}=${b}`).join('; ') } }); for (const x of r.cookies as any[]) { if (x.value) c[x.name] = x.value; else delete c[x.name]; } return r; } }; };
  const visit = async (j: ReturnType<typeof jar>, who: Record<string, unknown>, o: { mode?: string; next?: string; tamper?: boolean } = {}) => {
    const { env } = await import('../src/env.js'); env.googleId = 'client-1'; env.googleSecret = 's'; const s = await j.go(`/auth/google/start?mode=${o.mode ?? 'in'}&next=${encodeURIComponent(o.next ?? '')}`); const to = new URL(s.headers.location!); expect(to.host).toBe('accounts.google.com'); expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    const claims = { iss: 'https://accounts.google.com', aud: 'client-1', nonce: to.searchParams.get('nonce'), exp: Date.now() / 1000 + 600, email_verified: true, ...who }; vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y` })));
    return (await j.go(`/auth/google/callback?code=abc&state=${o.tamper ? 'other' : to.searchParams.get('state')}`)).headers.location!;
  };
  it('is off until a client is set up', async () => { expect((await k.client().call('GET', '/auth/google/start')).status).toBe(404); expect((await k.client().call('GET', '/public/config')).body.google).toBe(false); });
  it('refuses a forged trip, another app, an old answer and an unchecked email', async () => {
    expect(await visit(jar(), { sub: '1', email: 'a@test.invalid' }, { tamper: true })).toBe('/login?google=failed'); for (const bad of [{ aud: 'other' }, { nonce: 'x' }, { exp: 1 }, { email_verified: false }, { iss: 'https://evil.test' }]) expect(await visit(jar(), { sub: '1', email: 'a@test.invalid', ...bad })).toBe('/login?google=failed');
  });
  it('registers a donor without a code or password, then signs them straight in', async () => {
    const j = jar(), g = { sub: 'g-donor', email: 'zawadi@test.invalid', given_name: 'Zawadi', family_name: 'Demo' }; expect(await visit(j, g, { next: '/me' })).toBe('/register?with=google&next=%2Fme'); expect((await j.go('/auth/google/pending')).json()).toEqual({ first_name: 'Zawadi', last_name: 'Demo', email: 'zawadi@test.invalid' });
    const body = { google: true, phone: '0711 222 333', first_name: 'Zawadi', last_name: 'Demo', date_of_birth: '1998-03-03', sex: 'F', county: 'Nairobi', sub_county: 'Kibra', id_type: 'NATIONAL_ID', id_number: '29111222', language: 'en', answers: null, consents: { processing: true, abroad: true, messages: true } };
    const post = (b: object, cookie = Object.entries(j.c).map(([a, v]) => `${a}=${v}`).join('; ')) => k.app.inject({ method: 'POST', url: '/api/v1/auth/register/complete', headers: { 'x-kbbf': '1', cookie }, payload: b }); expect((await post(body, '')).json().code).toBe('GOOGLE_FAILED'); expect((await post({ ...body, sub_county: 'Malindi' })).statusCode).toBe(422);
    expect((await post(body)).json()).toMatchObject({ first_name: 'Zawadi', answered: false }); const [d] = await k.sys((tx) => tx`select phone_verified_at, email, email_unverified from bms.donors where first_name='Zawadi'`); expect(d).toEqual({ phone_verified_at: null, email: 'zawadi@test.invalid', email_unverified: false });
    const again = jar(); expect(await visit(again, g, { next: '//evil.test' })).toBe('/me'); expect((await again.go('/me')).json()).toMatchObject({ role: 'DONOR', has_password: false, google: true });
  });
  it('lets invited staff in with the email KBBF invited, past the second step, and refuses someone made inactive', async () => {
    const { env } = await import('../src/env.js'), r = await w.admin.call('POST', '/admin/staff', { full_name: 'Google Admin', email: 'boss@test.invalid', role: 'KBBF_ADMIN' }), g = { sub: 'g-boss', email: 'Boss@test.invalid' }, j = jar(); env.emailCodes = true;
    try { expect(await visit(j, g)).toBe('/admin'); expect((await j.go('/admin/overview')).statusCode).toBe(200); expect((await k.client().call('GET', '/auth/invite/' + r.body.invite_url.split('/').pop())).body.code).toBe('LINK_EXPIRED'); await w.admin.call('POST', `/admin/staff/${r.body.user_id}/active`, { is_active: false }); expect(await visit(jar(), g)).toBe('/login?google=inactive'); } finally { env.emailCodes = false; }
  });
  it('connects Google to an account that is already signed in, once', async () => {
    const a = await k.as('NURSE'), b = await k.as('NURSE'), g = { sub: 'g-link', email: 'anyone@test.invalid' }, ja = jar(), jb = jar(); ja.c['__Host-kbbf'] = a.cookie.split('=')[1]!; jb.c['__Host-kbbf'] = b.cookie.split('=')[1]!;
    expect(await visit(ja, g, { mode: 'link' })).toBe('/account?tab=security&google=linked'); expect(await visit(jb, g, { mode: 'link' })).toBe('/account?tab=security&google=taken'); expect(await visit(jar(), g)).toBe('/nurse');
  });
});

describe('without a text message service', () => {
  it('lets donors register with an unchecked number, but never claim another record', async () => {
    const { env } = await import('../src/env.js'); env.testSystem = false; try {
      const c = k.client(), s = await c.call('POST', '/auth/register/start', { phone: '0733000111' }); expect(s.body).toMatchObject({ state: 'new' }); expect(s.body.test_code).toBeUndefined();
      const walk = await k.donor(), [x] = await k.sys((tx) => tx`select phone_number from bms.donors where donor_id=${walk.id}`); expect((await c.call('POST', '/auth/register/start', { phone: x.phone_number })).body.code).toBe('PHONE_EXISTS'); const { ticket } = await import('../src/crypto.js'); expect((await c.call('POST', '/auth/claim', { ticket: ticket(x.phone_number, false), date_of_birth: '1995-01-01', password: P1 })).body.code).toBe('CODE_WRONG');
    } finally { env.testSystem = true; }
  });
});

describe('statistics', () => {
  it('gives KBBF exact numbers and hides small groups from everyone else', async () => {
    const q = '/oversight/statistics?days=30', a = (await w.admin.call('GET', q)).body, p = (await w.ps.call('GET', q)).body; expect(a.totals.units).toBeGreaterThan(0); expect(a.exact).toBe(true); expect(a.sub_counties.find((x: any) => x.k === 'Malindi').n).toBe(1); expect(p.sub_counties.find((x: any) => x.k === 'Malindi').n).toBeNull(); expect(p.daily.length).toBe(30); expect(p.totals).toEqual(a.totals);
    expect(a.came.self).toBe(1); expect((await w.ps.call('GET', q + '&county=Kilifi')).body.county).toBe('Kilifi'); expect((await w.ps.call('GET', '/oversight/statistics?from=2020-01-01&to=2026-01-01')).body.code).toBe('INVALID'); expect((await w.ps.call('GET', '/oversight/report.xlsx')).status).toBe(200); expect((await w.ps.call('GET', '/oversight/report.pdf')).status).toBe(200);
  });
});

describe('the record of past drives', () => {
  const d = (o: any = {}) => ({ source_ref: 'T-1', event_name: 'Invented drive', event_date: '2024-02-12', venue: 'Hall', team: null, county: 'Kiambu', sub_county: null, partner: 'Example College', partner_type: 'Campus', units: 100, cost_kes: 7000, ...o }), up = (drives: any[], model: any = null, by = w.admin) => by.call('POST', '/admin/past-drives', { drives, model });
  it('is brought in by KBBF once, updates instead of doubling, and keeps a place that a person has set', async () => {
    expect((await up([d(), d({ source_ref: 'T-2', units: 40 })], { fixed: 5000, per_unit: 20 })).body).toMatchObject({ added: 2, changed: 0, same: 0 }); expect((await up([d(), d({ source_ref: 'T-2', units: 45 })])).body).toMatchObject({ added: 0, changed: 1, same: 1 });
    const l = (await w.admin.call('GET', '/admin/past-drives')).body, id = l.find((x: any) => x.source_ref === 'T-1').past_drive_id; expect(l).toHaveLength(2); expect((await w.admin.call('PATCH', `/admin/past-drives/${id}`, { county: 'Kiambu', sub_county: 'Malindi' })).body.code).toBe('INVALID'); expect((await w.admin.call('PATCH', `/admin/past-drives/${id}`, { county: 'Kiambu', sub_county: 'Juja' })).status).toBe(200);
    await up([d({ units: 101 })]); expect((await w.admin.call('GET', '/admin/past-drives')).body.find((x: any) => x.source_ref === 'T-1')).toMatchObject({ units: 101, sub_county: 'Juja' }); for (const bad of [[d({ units: -1 })], [d({ county: 'Atlantis' })], [d(), d()], [d({ event_date: '2024-02-31' })], []]) expect((await up(bad)).body.code, JSON.stringify(bad)).toBe('INVALID');
  });
  it('shows the drives to oversight without any money, and practice drives to nobody', async () => {
    const a = (await w.admin.call('GET', '/oversight/record')).body; expect(a.money).toBe(true); expect(a.model.fixed).toBe(5000); expect(a.drives.map((x: any) => x.cost)).toEqual([7000, 7000]); expect(a.drives.every((x: any) => x.id.startsWith('T-'))).toBe(true);
    for (const who of [w.ps, w.knbts]) { const r = await who.call('GET', '/oversight/record'); expect(r.body.drives).toHaveLength(2); expect(r.body.money).toBe(false); expect(r.body.model).toBeNull(); expect(r.raw).not.toMatch(/cost|7000/); expect((await up([d()], null, who)).status).toBe(403); }
    const { env } = await import('../src/env.js'); try { env.testSystem = false; await k.sys((tx) => tx`select 1`); const live = (await w.ps.call('GET', '/oversight/record')).body, [n] = await k.sys((tx) => tx`select count(*)::int n from bms.drive_events where status='COMPLETE' and event_kind='DRIVE'`); expect(live.drives).toHaveLength(2 + n!.n); } finally { env.testSystem = true; }
  });
});

describe('starting fresh', () => {
  it('moves practice data aside once, keeps it, and leaves an empty working system', async () => {
    const postgres = (await import('postgres')).default, base = process.env.TEST_BASE!, name = `${process.env.TPL}_fresh`, adm = postgres(base, { max: 1, onnotice: () => {} }); await adm.unsafe(`create database ${name} template ${process.env.TPL}`); await adm.end(); const url = base.replace(/\/[^/]*$/, '/' + name), { startFresh } = await import('../src/fresh.js'), { migrate } = await import('../src/migrate.js');
    const x = postgres(url, { max: 1, onnotice: () => {} }); try { await x`insert into bms.centres(centre_type,name,county,address) values ('RBTC','Practice','Kilifi','x')`; expect(await startFresh('', url)).toBe(false); expect(await startFresh('launch-1', url)).toBe(true); await migrate(url); expect((await x`select count(*)::int n from bms.centres`)[0]!.n).toBe(0); expect(await startFresh('launch-1', url)).toBe(false);
      const [s] = await x`select nspname from pg_namespace where nspname like 'bms_practice_%'`; expect((await x`select count(*)::int n from ${x(s!.nspname)}.centres`)[0]!.n).toBe(1); await expect(startFresh('Bad Mark!', url)).rejects.toThrow('START_FRESH'); } finally { await x.end(); }
  });
});
