import { type Clinical, S, nairobiDate, nextEligible } from '@kbbf/shared';
import { type C, Fail, limit, route } from '../http.js';
import { type Row, type Tx, settings } from '../db.js';
import { link, niceDate, render, templateFor } from '../notify.js';

/** Messages to many donors (D40). Only wording whose key starts like this can be chosen, so no message about a result ever can. */
const KINDS = ['donor.campaign_drive', 'donor.campaign_need'] as const;
/** A text holds 160 characters, or 153 each when it is joined from several. Any letter outside the basic set halves that. */
export const parts = (s: string) => { const wide = /[^\n\r -~£¥§¿¡ÄÅÆÇÉÑÖØÜßàäåæèéìñòöøùü€]/.test(s), one = wide ? 70 : 160, many = wide ? 67 : 153; return s.length <= one ? 1 : Math.ceil(s.length / many); };
const stop = () => link('/me/settings');
type Ask = { kind: (typeof KINDS)[number]; channel: 'SMS' | 'EMAIL'; event_id: string | null; filters: { county?: string; sub_county?: string; attended?: string; blood_type?: string; quiet_months?: number } };

/** Everyone who fits, sorted into those who may be written to and a single total of those who may not. Nobody learns who was left out, or why. */
async function audience(tx: Tx, a: Ask) {
  const c = (await settings(tx)).clinical as Clinical, f = a.filters, today = nairobiDate();
  const [e] = a.event_id ? await tx`select event_id, event_name, event_date, venue_name from bms.drive_events where event_id=${a.event_id} and status='ACTIVE' and event_date>=${today}` : [null];
  if (a.kind === 'donor.campaign_drive' && !e) throw new Fail('INVALID', { fields: { event_id: 'Choose a drive that is still to come.' } });
  const rows = await tx`select * from (select d.donor_id, d.first_name, d.language, d.sex, d.status, d.medical_hold, d.deferral_until, coalesce((d.consents->>'messages')::boolean,false) as consent, (d.email is not null and not d.email_unverified) as mail,
      (select max((b.collection_time at time zone 'Africa/Nairobi')::date) from bms.blood_bags b where b.donor_id=d.donor_id) as last_donation,
      ${e ? tx`exists(select 1 from bms.donor_queue_entries q where q.donor_id=d.donor_id and q.event_id=${e.event_id} and q.screening_status<>'WITHDRAWN')` : tx`false`} as booked
    from bms.donors d where (${f.county ?? null}::text is null or d.county=${f.county ?? null}) and (${f.sub_county ?? null}::text is null or d.sub_county=${f.sub_county ?? null})
      and (${f.blood_type ?? null}::text is null or (d.blood_type_confirmed and d.blood_type::text=${f.blood_type ?? null}))
      and (${f.attended ?? null}::uuid is null or exists(select 1 from bms.donor_queue_entries q where q.donor_id=d.donor_id and q.event_id=${f.attended ?? null} and q.arrived_at is not null))) x
    where (${f.quiet_months ?? null}::int is null or last_donation is null or last_donation<=(bms.today()-make_interval(months=>${f.quiet_months ?? 0}::int))::date)`;
  const on = e ? e.event_date as string : today, ok = rows.filter((r) => { const next = nextEligible(r.sex, r.last_donation, r.deferral_until, c); return r.consent && r.status === 'ACTIVE' && !r.medical_hold && !r.booked && (!next || next <= on) && (a.channel === 'SMS' || r.mail); });
  return { e, ok, left_out: rows.length - ok.length };
}
const words = (e: Row | null | undefined, d: { first_name: string; language: string }): Row => ({ first_name: d.first_name, stop: stop(), ...(e ? { event_name: e.event_name, venue: e.venue_name, date: niceDate(e.event_date, d.language), link: link('/events/' + e.event_id) } : { link: link('/events') }) });
const wording = async (tx: Tx, kind: string, lang: string) => { const t = await templateFor(tx, kind, lang); if (!t) throw new Fail('WORDING_FIRST'); return t; };

route({ method: 'GET', url: '/admin/campaigns', perm: 'admin.messages', handler: async ({ tx }) => ({
  kinds: await tx`select template_key as key, bool_or(is_active) as approved from bms.notification_templates where template_key in ${tx([...KINDS])} group by 1 order by 1`,
  next: await tx`select event_id, event_name, event_date, county from bms.drive_events where status='ACTIVE' and event_date>=bms.today() order by event_date limit 100`,
  past: await tx`select event_id, event_name, event_date from bms.drive_events where status in ('ACTIVE','COMPLETE') and event_date<=bms.today() order by event_date desc limit 200`,
  sent: await tx`select c.*, e.event_name, u.full_name as by, n.* from bms.campaigns c join bms.users u on u.user_id=c.created_by left join bms.drive_events e using(event_id)
    cross join lateral (select count(*) filter (where status in ('SENT','DELIVERED'))::int as sent, count(*) filter (where status='FAILED')::int as failed, count(*) filter (where status='SKIPPED')::int as skipped, count(*) filter (where status in ('QUEUED','SENDING'))::int as waiting,
      count(*) filter (where c.event_id is not null and exists(select 1 from bms.donor_queue_entries q where q.donor_id=n.recipient_donor_id and q.event_id=c.event_id and q.created_at>=c.created_at and q.screening_status<>'WITHDRAWN'))::int as booked
      from bms.notifications n where n.entity_type='campaign' and n.entity_id=c.campaign_id::text) n order by c.created_at desc limit 50` }) });
const look = async ({ tx, body }: C) => {
  const { e, ok, left_out } = await audience(tx, body as Ask), en = await wording(tx, body.kind, 'en'), sw = await wording(tx, body.kind, 'sw'), cap = (await settings(tx)).messages.daily_sms_cap as number, [u] = await tx`select count(*)::int n from bms.notifications where channel='SMS' and ((sent_at>now()-interval '24 hours') or status in ('QUEUED','SENDING'))`;
  const text = (d: { first_name: string; language: string }) => render(d.language === 'sw' ? sw : en, words(e, d));
  return { e, ok, left_out, people: ok.length, texts: body.channel === 'SMS' ? ok.reduce((n, d) => n + parts(text(d as any)), 0) : 0, room: Math.max(0, cap - u!.n), cap, en: text({ first_name: 'Amani', language: 'en' }), sw: text({ first_name: 'Amani', language: 'sw' }) };
};
route({ method: 'POST', url: '/admin/campaigns/preview', perm: 'admin.messages', idempotent: false, body: S.campaign, handler: async (c) => { const { people, left_out, texts, room, cap, en, sw } = await look(c); return { people, left_out, texts, room, cap, en, sw }; } });
/** To the person writing, and nobody else. */
route({ method: 'POST', url: '/admin/campaigns/test', perm: 'admin.messages', body: S.campaign, handler: async (c) => {
  const { tx, user, body } = c; limit('camptest:' + user.user_id, 10, 60); const [me] = await tx`select phone_number, email from bms.users where user_id=${user.user_id}`; if (body.channel === 'SMS' ? !me!.phone_number : !me!.email) throw new Fail('NO_ADDRESS');
  const v = await look(c); for (const [lang, text] of [['en', v.en], ['sw', v.sw]] as const) await tx`insert into bms.notifications(dedupe_key,recipient_user_id,channel,template_key,params) values (${`camptest:${crypto.randomUUID()}:${lang}`},${user.user_id},${body.channel},'staff.campaign_test',${tx.json({ text, subject: 'Test: Kenyan By Blood Foundation' })})`; return { sent: true };
} });
/** `people` is the number the sender saw. If it has changed, nothing is sent and they look again. */
route({ method: 'POST', url: '/admin/campaigns', perm: 'admin.messages', reauth: true, body: S.campaignSend, handler: async (c) => {
  const { tx, user, body: b } = c; await tx`select pg_advisory_xact_lock(7241990)`; const v = await look(c);
  if (!v.people) throw new Fail('NOBODY'); if (v.people !== b.people) throw new Fail('COUNT_CHANGED'); if (b.channel === 'SMS' && v.people > v.room) throw new Fail('OVER_LIMIT', { room: v.room });
  await tx`insert into bms.campaigns(campaign_id,template_key,channel,event_id,filters,people,left_out,created_by) values (${b.campaign_id},${b.kind},${b.channel},${v.e?.event_id ?? null},${tx.json(b.filters)},${v.people},${v.left_out},${user.user_id})`;
  for (let i = 0; i < v.ok.length; i += 500) await tx`insert into bms.notifications ${tx(v.ok.slice(i, i + 500).map((d) => ({ dedupe_key: `camp:${b.campaign_id}:${d.donor_id}`, recipient_donor_id: d.donor_id, channel: b.channel, template_key: b.kind, params: tx.json({ ...words(v.e, d as any), subject: v.e ? 'Give blood at ' + v.e.event_name : 'Blood is needed now' }) as any, entity_type: 'campaign', entity_id: b.campaign_id })))} on conflict do nothing`;
  return { people: v.people };
} });
