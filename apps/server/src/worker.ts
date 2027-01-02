import { type Clinical, nairobiDate, nextEligible } from '@kbbf/shared';
import { type Row, type Tx, asSystem, settings, sql } from './db.js';
import { cardMail } from './card-mail.js';
import { niceDate, link, render, sendEmail, sendSms, tellAdmin, tellDonor, tellStaff, templateFor } from './notify.js';
const log = (o: object) => console.log(JSON.stringify({ at: new Date().toISOString(), ...o }));

/** Claims a message, sends it outside the transaction, then records the result. A crash in between leaves it SENDING; it is retried after five minutes. */
export async function sendDue(max = 20): Promise<number> {
  const jobs = await asSystem(async (tx) => {
    const rows = await tx`update bms.notifications set status='SENDING', attempts=attempts+1, next_attempt_at=now()+interval '5 minutes' where notification_id in (
      select notification_id from bms.notifications where status in ('QUEUED','SENDING') and next_attempt_at<=now() order by created_at limit ${max} for update skip locked) returning *`;
    const cap = (await settings(tx)).messages.daily_sms_cap, [used] = await tx`select count(*)::int n from bms.notifications where channel='SMS' and sent_at>now()-interval '24 hours'`; const out = [];
    for (const n of rows) {
      // Chosen an hour ago is not agreed now: a donor may have said stop, or been asked to rest, since then
      if (n.entity_type === 'campaign' && !(await tx`select 1 from bms.donors where donor_id=${n.recipient_donor_id} and status='ACTIVE' and not medical_hold and (consents->>'messages')::boolean and (deferral_until is null or deferral_until<=coalesce((select e.event_date from bms.campaigns c join bms.drive_events e using(event_id) where c.campaign_id::text=${n.entity_id}),bms.today()))`).length) { await tx`update bms.notifications set status='SKIPPED', last_error=null where notification_id=${n.notification_id}`; continue; }
      const [r] = n.recipient_donor_id ? await tx`select phone_number, email, language from bms.donors where donor_id=${n.recipient_donor_id}` : n.recipient_user_id ? await tx`select phone_number, email, language from bms.users where user_id=${n.recipient_user_id}` : [null];
      const body = n.params.text ?? render((await templateFor(tx, n.template_key, r?.language ?? 'en')) ?? '', n.params), to = n.params.to || (n.channel === 'SMS' ? r?.phone_number : r?.email);
      const card: Row | null = n.template_key === 'donor.card' && n.channel === 'EMAIL' ? (await tx`select d.first_name, d.last_name, d.donor_ref, case when d.blood_type_confirmed then d.blood_type end as blood_type, d.language, count(b.*)::int as donations from bms.donors d left join bms.blood_bags b using(donor_id) where d.donor_id=${n.recipient_donor_id} group by d.donor_id`)[0] ?? null : null;
      out.push({ n, body, to, card, over: n.channel === 'SMS' && used!.n >= cap });
    }
    return Object.assign(out, { took: rows.length });
  });
  for (const { n, body, to, card, over } of jobs) {
    let err: string | null = null, id: string | null = null;
    try { if (over) throw new Error('daily message limit reached'); if (!to || !body) throw new Error('no address or no approved wording'); id = n.channel === 'SMS' ? await sendSms(to, body) : card ? await (async () => { const m = await cardMail(card, String(n.params.event_name ?? '')); return sendEmail(to, m.subject, m.text, m); })() : await sendEmail(to, n.params.subject ?? 'Kenyan By Blood Foundation', body); } catch (e: any) { err = String(e.message).slice(0, 300); }
    await asSystem(async (tx) => {
      if (!err) { // codes and links are not kept once sent, except on a test system where nothing really is sent
        await tx`update bms.notifications set status='SENT', sent_at=now(), provider_id=${id}, last_error=null, params=case when template_key in ('auth.code','auth.invite','drive.link') then '{}'::jsonb else params end where notification_id=${n.notification_id}`; return; }
      const wait = [1, 3, 6][n.attempts - 1]; // tries at about 1, 4 and 10 minutes after the first
      if (wait) { await tx`update bms.notifications set status='QUEUED', next_attempt_at=now()+make_interval(mins=>${wait}), last_error=${err} where notification_id=${n.notification_id}`; return; }
      await tx`update bms.notifications set status='FAILED', last_error=${err} where notification_id=${n.notification_id}`;
      if (n.channel === 'EMAIL' && n.recipient_donor_id) await tx`update bms.donors set email_unverified=true where donor_id=${n.recipient_donor_id}`;
      await tellAdmin(tx, 'admin.message_failed', 'fail:' + n.notification_id, `A ${n.channel === 'SMS' ? 'text message' : 'email'} could not be delivered after three retries.`, '/admin/messages?status=FAILED');
    });
  }
  return jobs.took;
}

type Job = { name: string; every: 'minute' | 'quarter' | 'hour' | number; run: (tx: Tx) => Promise<unknown> };
export const JOBS: Job[] = [
  { name: 'release-screening', every: 'minute', run: (tx) => tx`with r as (update bms.donor_queue_entries set screening_status='PENDING', nurse_id=null, screening_started_at=null where screening_status='IN_SCREENING' and screening_started_at<now()-interval '10 minutes' returning event_id) select pg_notify('bms','queue:'||event_id) from r` },
  { name: 'expire-bags', every: 'hour', run: async (tx) => {
    const gone = await tx`update bms.blood_bags set status='DISCARDED', discarded_at=now(), discarded_by=bms.ctx_user(), discard_reason=case status when 'IN_SRBTC_STORAGE' then 'Expired in SRBTC storage.' else 'Expired before clearance.' end
      where expiry_date<bms.today() and status in ('COLLECTED','RECEIVED_SRBTC','IN_SRBTC_STORAGE','RECEIVED_RBTC','IN_TESTING') returning bag_id, custody_centre_id`;
    if (gone.length) await tx`update bms.srbtc_storage set removed_at=now(), removed_by=bms.ctx_user() where bag_id in ${tx(gone.map((g) => g.bag_id))} and removed_at is null`;
    const inv = await tx`update bms.blood_inventory set status='EXPIRED' where status='AVAILABLE' and expiry_date<bms.today() returning bag_id, rbtc_centre_id as custody_centre_id`;
    for (const g of [...gone, ...inv]) { const text = `Bag ${g.bag_id} has expired. Dispose of it by the national protocol.`; await tellAdmin(tx, 'admin.expired', 'exp:' + g.bag_id, text, '/admin/trace?bag=' + g.bag_id);
      if (g.custody_centre_id) { const [c] = await tx`select centre_type from bms.centres where centre_id=${g.custody_centre_id}`; await tellStaff(tx, [{ role: c!.centre_type, centre_id: g.custody_centre_id }], 'staff.expired', 'exp:' + g.bag_id, text, c!.centre_type === 'SRBTC' ? '/srbtc/storage' : '/rbtc/stock'); } } } },
  { name: 'near-expiry-digest', every: 7, run: async (tx) => {
    const days = (await settings(tx)).clinical.near_expiry_days, day = nairobiDate(); const rows = await tx`select custody_centre_id id, c.name, c.centre_type, count(*)::int n from bms.blood_bags b join bms.centres c on c.centre_id=b.custody_centre_id where b.status in ('RECEIVED_SRBTC','IN_SRBTC_STORAGE','RECEIVED_RBTC','IN_TESTING','IN_INVENTORY') and b.expiry_date<=bms.today()+${days}::int group by 1,2,3`;
    for (const r of rows) await tellStaff(tx, [{ role: r.centre_type, centre_id: r.id }], 'staff.near_expiry', `near:${r.id}:${day}`, `${r.n} bag(s) expire within ${days} days. Use them first.`, r.centre_type === 'SRBTC' ? '/srbtc/storage' : '/rbtc/queue'); if (rows.length) await tellAdmin(tx, 'admin.near_expiry', 'near:' + day, `Expiring soon: ${rows.map((r) => `${r.name} ${r.n}`).join(', ')}.`, '/admin'); } },
  { name: 'unsigned-results', every: 'hour', run: async (tx) => { for (const r of await tx`select distinct b.bag_id from bms.lab_test_results r join bms.blood_bags b using(bag_id) where b.status='IN_TESTING' and r.is_current and not r.signed_off and r.recorded_at<now()-interval '24 hours'`) await tellAdmin(tx, 'admin.unsigned', 'uns:' + r.bag_id, `Bag ${r.bag_id} has unsigned test results older than 24 hours.`, '/admin/trace?bag=' + r.bag_id); } },
  { name: 'disposal-overdue', every: 'hour', run: async (tx) => { for (const r of await tx`select bag_id, custody_centre_id, c.centre_type from bms.blood_bags join bms.centres c on c.centre_id=custody_centre_id where status='REJECTED' and status_updated_at<now()-interval '48 hours'`) await tellAdmin(tx, 'admin.disposal_overdue', `dis:${r.bag_id}:${nairobiDate()}`, `Rejected bag ${r.bag_id} has not been confirmed as disposed. Please investigate.`, '/admin/trace?bag=' + r.bag_id).then(() => tellStaff(tx, [{ role: r.centre_type, centre_id: r.custody_centre_id }], 'staff.disposal', `dis:${r.bag_id}:${nairobiDate()}`, `Bag ${r.bag_id} did not pass and is still on your list. Dispose of it and confirm.`, r.centre_type === 'SRBTC' ? '/srbtc/disposal' : '/rbtc/disposal')); } },
  { name: 'drive-reminders', every: 'quarter', run: async (tx) => { for (const q of await tx`select q.queue_entry_id, q.donor_id, e.event_name, e.event_date, e.venue_name, to_char(coalesce(s.starts_at, (e.event_date+e.start_time) at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi','HH24:MI') as t from bms.donor_queue_entries q join bms.drive_events e using(event_id) left join bms.drive_slots s on s.slot_id=q.slot_id
      where e.status='ACTIVE' and q.screening_status='PENDING' and q.arrived_at is null and coalesce(s.starts_at,(e.event_date+e.start_time) at time zone 'Africa/Nairobi') between now()+interval '2 hours' and now()+interval '24 hours'`) await tellDonor(tx, q.donor_id, 'donor.reminder', `rem:${q.queue_entry_id}:${q.event_date}`, { event_name: q.event_name, date: niceDate(q.event_date), time: q.t, venue: q.venue_name }, '/me/events'); } },
  { name: 'waitlist-offers', every: 'quarter', run: async (tx) => { for (const w of await tx`select distinct on (e.event_id) w.donor_id, e.event_id, e.event_name, e.event_date from bms.drive_waitlist w join bms.drive_events e using(event_id) where e.status='ACTIVE' and e.event_date>=bms.today() and w.offered_at is null
      and exists(select 1 from bms.drive_slots s where s.event_id=e.event_id and not closed and booked<capacity) order by e.event_id, w.joined_at`) { await tx`update bms.drive_waitlist set offered_at=now() where event_id=${w.event_id} and donor_id=${w.donor_id}`; await tellDonor(tx, w.donor_id, 'donor.place_free', `free:${w.event_id}:${w.donor_id}`, { event_name: w.event_name, date: niceDate(w.event_date), link: link('/events/' + w.event_id) }, '/events/' + w.event_id); } } },
  { name: 'eligible-again', every: 9, run: async (tx) => { const c = (await settings(tx)).clinical as Clinical, today = nairobiDate(); for (const d of await tx`select donor_id, sex, last_donation, deferral_until from bms.staff_donor_card x where not medical_hold and status='ACTIVE' and (last_donation>=bms.today()-370 or deferral_until=bms.today()) and exists(select 1 from bms.donors d where d.donor_id=x.donor_id and (d.consents->>'messages')::boolean)`) if (nextEligible(d.sex, d.last_donation, d.deferral_until, c) === today) await tellDonor(tx, d.donor_id, 'donor.eligible_again', `elig:${d.donor_id}:${today}`, { link: link('/events') }, '/events'); } },
  { name: 'audit-partitions', every: 1, run: (tx) => tx`select bms.make_audit_partitions()` },
  { name: 'audit-seal', every: 1, run: (tx) => tx`select bms.seal_audit(bms.today()-1)` },
  { name: 'purge', every: 3, run: async (tx) => { await tx`delete from bms.commands where created_at<now()-interval '30 days'`; await tx`delete from bms.one_time_codes where created_at<now()-interval '7 days'`; await tx`delete from bms.app_sessions where ended_at<now()-interval '1 year'`; } },
];
const key = (j: Job, now: Date): string | null => {
  const [d, t] = [nairobiDate(now), new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)], [h, m] = t.split(':').map(Number) as [number, number];
  return j.every === 'minute' ? `${d}T${t}` : j.every === 'quarter' ? `${d}T${h}:${Math.floor(m / 15)}` : j.every === 'hour' ? `${d}T${h}` : h >= j.every ? d : null;
};
/** Each run leaves a key behind in the same transaction, so a restart or a second worker never repeats it. */
export async function runJobs(now = new Date(), only?: string) {
  for (const j of JOBS) { if (only && j.name !== only) continue; const k = only ? `manual:${now.getTime()}` : key(j, now); if (!k) continue;
    try { await asSystem(async (tx) => { const [f] = await tx`insert into bms.job_runs(job,run_key) values (${j.name},${k}) on conflict do nothing returning 1 as ok`; if (f) await j.run(tx); }); } catch (e: any) { log({ job: j.name, failed: e.code ?? 'error', message: String(e.message).slice(0, 200) }); if (only) throw e; } }
}
export function startWorker() {
  let stop = false, busy = false; const beat = async () => { await sql`insert into bms.job_runs(job,run_key) values ('heartbeat','now') on conflict (job,run_key) do update set finished_at=now()`; };
  const tick = async () => { if (busy || stop) return; busy = true; try { while ((await sendDue()) === 20 && !stop); } catch (e: any) { log({ worker: 'messages', failed: e.code ?? e.message }); } busy = false; };
  let jobs = false; const minute = async () => { if (jobs || stop) return; jobs = true; try { await beat(); await runJobs(); } catch (e: any) { log({ worker: 'jobs', failed: e.code ?? e.message }); } jobs = false; };
  const a = setInterval(tick, 5000), b = setInterval(minute, 30_000); void minute(); void tick(); log({ worker: 'started' }); return () => { stop = true; clearInterval(a); clearInterval(b); };
}
