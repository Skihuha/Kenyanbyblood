import { type Clinical, FORM_VERSION, S, nairobiDate, nextEligible, type Sex, TODAY_QUESTIONS, type VisitForm, formLeft, questionnaireFlags } from '@kbbf/shared';
import { type C, Fail, route } from '../http.js';
import { type Tx, publish } from '../db.js';
import { niceDate, tellMe } from '../notify.js';
import { certificatePdf, donorCardPdf, historyPdf } from '../pdf.js';

const door = 'donor' as const, perm = 'donor.self' as const;
async function me(tx: Tx) {
  const [d] = await tx`select * from donor_api.my_profile`; if (!d) throw new Fail('NOT_FOUND');
  const [s] = await tx`select value from donor_api.public_settings where key='clinical_public'`;
  const [l] = await tx`select max(donated_on) as last, count(*)::int n, coalesce(sum(volume_ml),0)::int ml from donor_api.my_donations`;
  const next = nextEligible(d.sex, l!.last, d.deferral_until, s!.value as Clinical);
  return { ...d, donations: l!.n, volume_ml: l!.ml, last_donation: l!.last, next_eligible: next && next > nairobiDate() ? next : null } as Record<string, any>;
}
route({ method: 'GET', url: '/donor/home', perm, door, handler: async ({ tx }) => ({
  profile: await me(tx),
  bookings: await tx`select * from donor_api.my_bookings where event_date>=bms.today() and screening_status not in ('WITHDRAWN','NO_SHOW') and event_status<>'CANCELLED' order by event_date limit 3`,
  today: await tx`select * from donor_api.events where status='ACTIVE' and event_date=bms.today() order by start_time`,
  latest: (await tx`select * from donor_api.my_donations order by collection_time desc limit 1`)[0] ?? null }) });
route({ method: 'GET', url: '/donor/profile', perm, door, handler: ({ tx }) => me(tx) });
route({ method: 'PATCH', url: '/donor/profile', perm, door, body: S.profile, handler: async ({ tx, body }) => {
  const { messages, ...b } = body; await tx`select donor_api.update_contact(${tx.json({ ...b, ...(messages === undefined ? {} : { consents: { messages } }) })})`; return me(tx);
} });
/** Who agreed, and when, is written by the server and not by the page. */
const signed = (f: VisitForm) => ({ ...f, signed: { at: new Date().toISOString(), by: 'donor' } }) as VisitForm;
/** The newest answers are also kept on the donor's own record, so the parts that do not change start filled in next time. */
async function keepAnswers(tx: Tx, d: Record<string, any>, answers: VisitForm | null) {
  if (answers) await tx`select donor_api.submit_questionnaire(${tx.json({ form: FORM_VERSION, questionnaire_version: Number(d.questionnaire_json.questionnaire_version ?? 1) + (d.questionnaire_completed ? 1 : 0), completed: true, answers: answers as any, at: new Date().toISOString(), by: 'donor' })},${questionnaireFlags(answers, d.sex)})`;
}
/** Register at the drive: on the day, from the donor's own phone. They get a queue number and the nurses see them at once (D14). */
route({ method: 'POST', url: '/donor/arrivals', perm, door, body: S.arrive, handler: async ({ tx, body }) => {
  const d = await me(tx), [b] = await tx`select screening_status, arrived_at from donor_api.my_bookings where event_id=${body.event_id}`, kept = (d.questionnaire_json.answers ?? {}) as VisitForm, live = b && b.screening_status !== 'WITHDRAWN'; let form: VisitForm | null = null;
  /** Someone who booked ahead only answers what is about today. Someone without a live booking fills in the whole form. */
  if (!b?.arrived_at) { if (body.answers) form = signed({ ...(live ? kept : {}), ...body.answers }); if ((form || b) && ((!form && !live) || formLeft(form ?? kept, d.sex as Sex).length)) throw new Fail('ANSWERS_NEEDED'); }
  const [r] = await tx`select donor_api.arrive(${body.event_id},${form ? tx.json(form as any) : null},${form ? questionnaireFlags(form, d.sex) : []}) as id`; await keepAnswers(tx, d, form);
  await publish(tx, 'queue:' + body.event_id); return (await tx`select * from donor_api.my_bookings where queue_entry_id=${r!.id}`)[0];
} });
route({ method: 'PUT', url: '/donor/questionnaire', perm, door, body: S.answers, handler: async ({ tx, body }) => {
  const d = await me(tx); if (formLeft(body.answers, d.sex as Sex).length) throw new Fail('ANSWERS_NEEDED'); await keepAnswers(tx, d, signed(body.answers));
} });
route({ method: 'GET', url: '/donor/donations', perm, door, handler: async ({ tx }) => ({ profile: await me(tx), donations: await tx`select * from donor_api.my_donations order by collection_time desc` }) });
route({ method: 'GET', url: '/donor/bookings', perm, door, handler: async ({ tx }) => ({
  bookings: await tx`select * from donor_api.my_bookings order by event_date desc`,
  saved: await tx`select e.*, s.saved_at from donor_api.my_saved s join donor_api.events e using(event_id) where e.event_date>=bms.today() and e.status='ACTIVE' order by e.event_date`,
  waitlist: await tx`select e.event_id, e.event_name, e.event_date, e.venue_name, w.offered_at from donor_api.my_waitlist w join donor_api.events e using(event_id) where e.event_date>=bms.today() order by e.event_date` }) });
route({ method: 'POST', url: '/donor/bookings', perm, door, body: S.book, handler: async ({ tx, body }) => {
  const d = await me(tx), [e] = await tx`select event_date from donor_api.events where event_id=${body.event_id}`, later = !!e && e.event_date > nairobiDate(); let form: VisitForm | null = null;
  if (body.answers) { form = signed(body.answers); if (later) for (const q of TODAY_QUESTIONS) delete form[q]; if (formLeft(form, d.sex as Sex, later).length) throw new Fail('ANSWERS_NEEDED'); }
  const [r] = await tx`select donor_api.pre_register(${body.event_id},${body.slot_id},${form ? tx.json(form as any) : null},${form ? questionnaireFlags(form, d.sex) : []}) as id`; await keepAnswers(tx, d, form);
  const [b] = await tx`select * from donor_api.my_bookings where queue_entry_id=${r!.id}`;
  const time = b!.starts_at ? new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' }).format(new Date(b!.starts_at)) : b!.start_time.slice(0, 5);
  await tellMe(tx, d, 'donor.booked', `book:${r!.id}:${Date.now()}`, { event_name: b!.event_name, date: niceDate(b!.event_date, d.language), time, venue: b!.venue_name }, '/me/events');
  await publish(tx, 'queue:' + body.event_id); return b;
} });
route({ method: 'DELETE', url: '/donor/bookings/:id', perm, door, handler: async ({ tx, p }) => { const [r] = await tx`select donor_api.withdraw(${p.id}) as event_id`; await publish(tx, 'queue:' + r!.event_id); } });
route({ method: 'PATCH', url: '/donor/bookings/:id', perm, door, body: S.slot, handler: async ({ tx, p, body }) => { await tx`select donor_api.change_slot(${p.id},${body.slot_id})`; } });
route({ method: 'PUT', url: '/donor/saved-events/:id', perm, door, body: S.onOff, handler: async ({ tx, p, body }) => { await tx`select donor_api.save_event(${p.id},${body.on})`; } });
route({ method: 'PUT', url: '/donor/waitlist/:id', perm, door, body: S.onOff, handler: async ({ tx, p, body }) => { await tx`select donor_api.join_waitlist(${p.id},${body.on})`; } });
route({ method: 'POST', url: '/donor/data-requests', perm, door, body: S.dataRequest, handler: async ({ tx, body }) => { await tx`select donor_api.request_data(${body.kind},${body.note ?? null})`; } });
route({ method: 'GET', url: '/donor/data-export', perm, door, handler: async ({ tx, reply }) => {
  const { donor_id: _d, ...profile } = await me(tx); reply.header('content-disposition', 'attachment; filename="my-kbbf-data.json"');
  return { exported_at: new Date().toISOString(), profile, bookings: await tx`select event_name,event_date,venue_name,screening_status from donor_api.my_bookings`, donations: await tx`select donated_on,event_name,venue_name,volume_ml,donor_status from donor_api.my_donations` };
} });
const file = (c: C, name: string, b: Buffer) => c.reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${name}"`).send(b);
route({ method: 'GET', url: '/donor/card.pdf', perm, door, handler: async (c) => file(c, 'KBBF-donor-card.pdf', await donorCardPdf(await me(c.tx))) });
route({ method: 'GET', url: '/donor/donations.pdf', perm, door, handler: async (c) => file(c, 'KBBF-donation-record.pdf', await historyPdf(await me(c.tx), await c.tx`select * from donor_api.my_donations order by collection_time desc`)) });
route({ method: 'GET', url: '/donor/certificates/:key', perm, door, handler: async (c) => {
  const [d] = await c.tx`select * from donor_api.my_donations where donation_key=${c.p.key}`; if (!d) throw new Fail('NOT_FOUND'); return file(c, 'KBBF-certificate.pdf', await certificatePdf(await me(c.tx), d));
} });
