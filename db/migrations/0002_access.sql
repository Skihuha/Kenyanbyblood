-- Row scope for every staff table, the donor's own door (donor_api), and the oversight door (knbts_api).

-- ───────────── Helpers. SECURITY DEFINER so a policy can look past the policy it serves ─────────────
create function bms.is_admin() returns boolean language sql stable as $$ select bms.ctx_role() in ('KBBF_ADMIN','SYSTEM') $$;
create function bms.my_centre() returns uuid language sql stable as $$ select bms.ctx('centre_id')::uuid $$;
create function bms.queue_event(q uuid) returns uuid language sql stable security definer set search_path=bms,pg_temp as
  $$ select event_id from bms.donor_queue_entries where queue_entry_id=q $$;
create function bms.bag_custody(b varchar) returns uuid language sql stable security definer set search_path=bms,pg_temp as
  $$ select custody_centre_id from bms.blood_bags where bag_id=b $$;
create function bms.can_see_handover(h uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.drive_handovers where handover_id=h and (bms.is_admin()
       or (bms.ctx_role()='NURSE' and bms.is_my_event(event_id)) or (bms.ctx_role() in ('SRBTC','RBTC') and destination_id=bms.my_centre()))) $$;
create function bms.can_see_transfer(t uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.srbtc_transfers where transfer_id=t and (bms.is_admin()
       or (bms.ctx_role() in ('SRBTC','RBTC') and bms.my_centre() in (srbtc_centre_id, rbtc_centre_id)))) $$;

do $$ declare r record; begin
  for r in select * from (values
    ('donors',              $q$bms.is_admin()$q$),
    ('fitness_checks',      $q$bms.is_admin() or (bms.ctx_role()='NURSE' and bms.is_my_event(bms.queue_event(queue_entry_id)))$q$),
    ('drive_handovers',     $q$bms.is_admin() or (bms.ctx_role()='NURSE' and bms.is_my_event(event_id)) or (bms.ctx_role() in ('SRBTC','RBTC') and destination_id=bms.my_centre())$q$),
    ('drive_handover_bags', $q$bms.can_see_handover(handover_id)$q$),
    ('srbtc_storage',       $q$bms.is_admin() or (bms.ctx_role()='SRBTC' and srbtc_centre_id=bms.my_centre())$q$),
    ('srbtc_transfers',     $q$bms.is_admin() or (bms.ctx_role() in ('SRBTC','RBTC') and bms.my_centre() in (srbtc_centre_id, rbtc_centre_id))$q$),
    ('srbtc_transfer_bags', $q$bms.can_see_transfer(transfer_id)$q$),
    ('rbtc_receipts',       $q$bms.is_admin() or (bms.ctx_role()='RBTC' and rbtc_centre_id=bms.my_centre())$q$),
    ('lab_test_results',    $q$bms.is_admin() or (bms.ctx_role()='RBTC' and bms.bag_custody(bag_id)=bms.my_centre())$q$),
    ('audit_log',           $q$bms.is_admin()$q$)
  ) v(t,q) loop
    execute format('alter table bms.%I enable row level security', r.t);
    execute format('create policy staff_scope on bms.%I to bms_staff using (%s) with check (true)', r.t, r.q);
  end loop; end $$;
alter table bms.audit_log_default enable row level security;
revoke insert, update on bms.audit_seals from bms_staff;

-- Credentials: readable by the sign-in code only, which runs in system context
alter table bms.user_credentials enable row level security;
create policy system_only on bms.user_credentials to bms_staff using (bms.ctx_role()='SYSTEM') with check (bms.ctx_role()='SYSTEM');

-- What staff may know about a donor (SR-3): never the ID, phone or email
create view bms.staff_donor_card with (security_barrier) as
  select d.donor_id, d.donor_ref, d.first_name, d.last_name, d.sex, d.blood_type, d.blood_type_confirmed,
         extract(year from age(bms.today(), d.date_of_birth))::int as age, d.questionnaire_json, d.questionnaire_flags,
         d.deferral_until, d.medical_hold, d.status,
         (select count(*)::int from bms.blood_bags b where b.donor_id=d.donor_id) as donations,
         (select max((b.collection_time at time zone 'Africa/Nairobi')::date) from bms.blood_bags b where b.donor_id=d.donor_id) as last_donation
  from bms.donors d where bms.ctx_role() in ('NURSE','KBBF_ADMIN','SYSTEM');
grant select on bms.staff_donor_card to bms_staff;
create view bms.lab_bag_card with (security_barrier) as   -- the lab sees a reference, never a name
  select b.bag_id, d.donor_ref, d.blood_type donor_blood_type, d.blood_type_confirmed
  from bms.blood_bags b join bms.donors d using(donor_id)
  where bms.is_admin() or (bms.ctx_role()='RBTC' and b.custody_centre_id=bms.my_centre());
grant select on bms.lab_bag_card to bms_staff;

create function bms.find_donor(p_ref text, p_hash bytea) returns uuid language sql stable security definer set search_path=bms,pg_temp as
  $$ select donor_id from bms.donors where bms.ctx_role() in ('NURSE','KBBF_ADMIN','SYSTEM') and (donor_ref=p_ref or national_id_hash=p_hash) limit 1 $$;
create function bms.bag_taken(p_bag varchar) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.blood_bags where bag_id=p_bag) $$;
create function bms.set_deferral(p_donor uuid, p_until date) returns void language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if bms.ctx_role() not in ('NURSE','KBBF_ADMIN','SYSTEM') then raise exception 'not allowed' using errcode='42501'; end if;
  update bms.donors set deferral_until=p_until where donor_id=p_donor;
end $$;
create function bms.staff_questionnaire(p_donor uuid, p_json jsonb, p_flags text[]) returns void language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if bms.ctx_role() not in ('NURSE','KBBF_ADMIN') then raise exception 'not allowed' using errcode='42501'; end if;
  update bms.donors set questionnaire_json=p_json, questionnaire_flags=p_flags where donor_id=p_donor;
end $$;
create function bms.set_onsite_type(p_donor uuid, p_type bms.abo_rh) returns void language sql security definer set search_path=bms,pg_temp as
  $$ update bms.donors set blood_type=p_type where donor_id=p_donor and blood_type is null and bms.ctx_role() in ('NURSE','KBBF_ADMIN') $$;

-- Audit upkeep. Partitions for the next three months, and a fingerprint of each finished day so a later change shows.
create function bms.make_audit_partitions() returns void language plpgsql security definer set search_path=bms,pg_temp as $$
declare m date; n text;
begin
  for i in 1..3 loop
    m := date_trunc('month', now())::date + make_interval(months=>i); n := 'audit_log_'||to_char(m,'YYYY_MM');
    if to_regclass('bms.'||n) is null then
      execute format('create table bms.%I partition of bms.audit_log for values from (%L) to (%L)', n, m, m + interval '1 month');
      execute format('alter table bms.%I enable row level security', n);
    end if;
  end loop;
end $$;
create function bms.audit_digest(p_day date, out n bigint, out d bytea) language sql stable security definer set search_path=bms,pg_temp as $$
  select count(*), sha256(convert_to(coalesce(string_agg(md5(a::text), '' order by logged_at, log_id),''),'utf8')) from bms.audit_log a
  where logged_at >= p_day::timestamp at time zone 'Africa/Nairobi' and logged_at < (p_day+1)::timestamp at time zone 'Africa/Nairobi' $$;
create function bms.seal_audit(p_day date) returns void language sql security definer set search_path=bms,pg_temp as
  $$ insert into bms.audit_seals(day,rows,digest) select p_day, n, d from bms.audit_digest(p_day) on conflict do nothing $$;

-- A repeated key returns the first answer; a different body under the same key is refused by the caller.
create function bms.begin_command(p_key uuid, p_name text, p_hash bytea, p_time timestamptz) returns table(fresh boolean, same boolean, status int, body jsonb)
language plpgsql security definer set search_path=bms,pg_temp as $$
declare c bms.commands;
begin
  insert into bms.commands(idempotency_key,user_id,name,request_hash,client_time) values (p_key,bms.ctx_user(),p_name,p_hash,p_time) on conflict do nothing;
  if found then return query select true, true, null::int, null::jsonb; return; end if;
  select * into c from bms.commands where idempotency_key=p_key;
  return query select false, (c.request_hash=p_hash and c.user_id=bms.ctx_user() and c.name=p_name), c.response_status, c.response_body;
end $$;
create function bms.finish_command(p_key uuid, p_status int, p_body jsonb) returns void language sql security definer set search_path=bms,pg_temp as
  $$ update bms.commands set response_status=p_status, response_body=p_body where idempotency_key=p_key and user_id=bms.ctx_user() $$;

-- ───────────── Donor door ─────────────
create function donor_api.me() returns uuid language sql stable security definer set search_path=bms,pg_temp as
  $$ select donor_id from bms.donors where user_id=bms.ctx_user() and bms.ctx_role()='DONOR' $$;
drop view donor_api.my_profile;
create view donor_api.my_profile with (security_barrier) as
  select donor_id, donor_ref, first_name, last_name, date_of_birth, sex, blood_type, blood_type_confirmed, phone_number, email,
         county, sub_county, preferred_county, language, questionnaire_json, (questionnaire_json->>'completed')::boolean questionnaire_completed,
         consents, status, deferral_until, created_at
  from bms.donors where donor_id = donor_api.me();
drop view donor_api.my_donations;
create view donor_api.my_donations with (security_barrier) as
  select md5(b.bag_id) as donation_key, b.collection_time, (b.collection_time at time zone 'Africa/Nairobi')::date as donated_on,
    e.event_name, e.venue_name, e.county, b.volume_ml,
    case when b.status in ('CLEARED','IN_INVENTORY') then 'CLEARED_AND_IN_USE'
         when b.status in ('REJECTED','DISCARDED') then 'UNABLE_TO_BE_PROCESSED'
         when b.status in ('IN_TESTING','RECEIVED_RBTC') then 'IN_THE_LAB' else 'ON_ITS_WAY' end donor_status
  from bms.blood_bags b join bms.drive_events e using(event_id) where b.donor_id = donor_api.me();

create view donor_api.events as
  select e.event_id, e.event_kind, e.event_name, e.description, e.image_path, e.event_date, e.start_time, e.end_time, e.venue_name, e.venue_address,
         e.venue_latitude, e.venue_longitude, e.county, e.blood_types_needed, e.status,
         coalesce((select sum(capacity-booked) from bms.drive_slots s where s.event_id=e.event_id and not s.closed),0)::int as places_left,
         (e.target_bag_count is not null and e.target_bag_count <= (select count(*) from bms.donor_queue_entries q
            where q.event_id=e.event_id and q.screening_status not in ('WITHDRAWN','NO_SHOW','DEFERRED'))) as may_be_full
  from bms.drive_events e where e.status in ('ACTIVE','COMPLETE','CANCELLED');
create view donor_api.slots as
  select s.slot_id, s.event_id, s.starts_at, s.ends_at, (s.capacity-s.booked) as places_left
  from bms.drive_slots s join bms.drive_events e using(event_id) where e.status='ACTIVE' and not s.closed;
create view donor_api.centres as
  select centre_id, centre_type, name, county, address, latitude, longitude, phone, opening_hours from bms.centres where is_active;
create view donor_api.impact as
  select (select count(*)::int from bms.blood_bags) bags, (select count(distinct donor_id)::int from bms.blood_bags) donors,
         (select count(*)::int from bms.drive_events where status='COMPLETE') drives, (select count(distinct county)::int from bms.drive_events where status='COMPLETE') counties;
create view donor_api.public_settings as select key, value from bms.settings where key='display'
  union all select 'clinical_public', jsonb_build_object('interval_months_m',value->'interval_months_m','interval_months_f',value->'interval_months_f','interval_months_other',value->'interval_months_other')
  from bms.settings where key='clinical';
create view donor_api.my_bookings with (security_barrier) as
  select q.queue_entry_id, q.event_id, q.screening_status, q.queue_number, q.created_at, s.slot_id, s.starts_at, s.ends_at,
         e.event_name, e.event_date, e.start_time, e.end_time, e.venue_name, e.county, e.image_path, e.status event_status
  from bms.donor_queue_entries q join bms.drive_events e using(event_id) left join bms.drive_slots s on s.slot_id=q.slot_id
  where q.donor_id = donor_api.me();
create view donor_api.my_saved with (security_barrier) as select event_id, saved_at from bms.saved_events where donor_id=donor_api.me();
create view donor_api.my_waitlist with (security_barrier) as select event_id, joined_at, offered_at from bms.drive_waitlist where donor_id=donor_api.me();
create view donor_api.my_messages with (security_barrier) as
  select notification_id, params, link, created_at, read_at from bms.notifications
  where channel='IN_APP' and recipient_donor_id=donor_api.me();

create view donor_api.templates as select template_key, language, version, body from bms.notification_templates where is_active and template_key ~ '^donor\.';

create function donor_api.submit_questionnaire(p_json jsonb, p_flags text[]) returns void language sql security definer set search_path=bms,pg_temp as
  $$ update bms.donors set questionnaire_json=p_json, questionnaire_flags=p_flags where donor_id=donor_api.me() $$;
create function donor_api.update_contact(p jsonb) returns void language sql security definer set search_path=bms,pg_temp as $$
  update bms.donors set email=case when p ? 'email' then nullif(p->>'email','') else email end, county=coalesce(p->>'county',county),
    sub_county=case when p ? 'sub_county' then p->>'sub_county' else sub_county end,
    preferred_county=case when p ? 'preferred_county' then nullif(p->>'preferred_county','') else preferred_county end,
    language=coalesce(p->>'language',language), consents=consents||coalesce(p->'consents','{}') where donor_id=donor_api.me() $$;
create function donor_api.change_phone(p_phone text) returns void language sql security definer set search_path=bms,pg_temp as $$
  update bms.donors set phone_number=p_phone, phone_verified_at=now() where donor_id=donor_api.me();
  update bms.users set phone_number=p_phone where user_id=bms.ctx_user() and role='DONOR' $$;

-- KB020 already booked · KB021 slot full · KB022 not open · KB023 health answers missing · KB024 on hold
create function donor_api.pre_register(p_event uuid, p_slot uuid) returns uuid language plpgsql security definer set search_path=bms,pg_temp as $$
declare d bms.donors; e bms.drive_events; q bms.donor_queue_entries; s bms.drive_slots; has_slots boolean; id uuid;
begin
  select * into d from bms.donors where donor_id=donor_api.me() for update;
  if d.donor_id is null then raise exception 'no donor' using errcode='42501'; end if;
  if d.medical_hold or d.status<>'ACTIVE' then raise exception 'hold' using errcode='KB024'; end if;
  if not (d.questionnaire_json->>'completed')::boolean then raise exception 'questionnaire' using errcode='KB023'; end if;
  select * into e from bms.drive_events where event_id=p_event;
  if e.event_id is null or e.status<>'ACTIVE' or e.event_date<bms.today() then raise exception 'closed' using errcode='KB022'; end if;
  select * into q from bms.donor_queue_entries where event_id=p_event and donor_id=d.donor_id;
  if q.queue_entry_id is not null and q.screening_status<>'WITHDRAWN' then raise exception 'booked' using errcode='KB020'; end if;
  select exists(select 1 from bms.drive_slots where event_id=p_event and not closed) into has_slots;
  if has_slots and p_slot is not null then
    update bms.drive_slots set booked=booked+1 where slot_id=p_slot and event_id=p_event and not closed and booked<capacity returning * into s;
    if s.slot_id is null then raise exception 'full' using errcode='KB021'; end if;
  end if;
  if q.queue_entry_id is not null then
    update bms.donor_queue_entries set screening_status='PENDING', slot_id=s.slot_id where queue_entry_id=q.queue_entry_id; id := q.queue_entry_id;
  else
    insert into bms.donor_queue_entries(donor_id,event_id,slot_id) values (d.donor_id,p_event,s.slot_id) returning queue_entry_id into id;
  end if;
  delete from bms.drive_waitlist where event_id=p_event and donor_id=d.donor_id;
  return id;
end $$;
create function donor_api.withdraw(p_entry uuid) returns uuid language plpgsql security definer set search_path=bms,pg_temp as $$
declare q bms.donor_queue_entries;
begin
  select * into q from bms.donor_queue_entries where queue_entry_id=p_entry and donor_id=donor_api.me() for update;
  if q.queue_entry_id is null then raise exception 'missing' using errcode='P0002'; end if;
  if q.screening_status<>'PENDING' or q.arrived_at is not null then raise exception 'state' using errcode='KB002'; end if;
  update bms.donor_queue_entries set screening_status='WITHDRAWN', slot_id=null where queue_entry_id=p_entry;
  if q.slot_id is not null then update bms.drive_slots set booked=booked-1 where slot_id=q.slot_id; end if;
  return q.event_id;
end $$;
create function donor_api.change_slot(p_entry uuid, p_slot uuid) returns void language plpgsql security definer set search_path=bms,pg_temp as $$
declare q bms.donor_queue_entries; n int;
begin
  select * into q from bms.donor_queue_entries where queue_entry_id=p_entry and donor_id=donor_api.me() for update;
  if q.queue_entry_id is null then raise exception 'missing' using errcode='P0002'; end if;
  if q.screening_status<>'PENDING' or q.arrived_at is not null then raise exception 'state' using errcode='KB002'; end if;
  if q.slot_id is not distinct from p_slot then return; end if;
  update bms.drive_slots set booked=booked+1 where slot_id=p_slot and event_id=q.event_id and not closed and booked<capacity;
  get diagnostics n = row_count;
  if n=0 then raise exception 'full' using errcode='KB021'; end if;
  if q.slot_id is not null then update bms.drive_slots set booked=booked-1 where slot_id=q.slot_id; end if;
  update bms.donor_queue_entries set slot_id=p_slot where queue_entry_id=p_entry;
end $$;
create function donor_api.save_event(p_event uuid, p_on boolean) returns void language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if p_on then insert into bms.saved_events(donor_id,event_id) select donor_api.me(),event_id from bms.drive_events where event_id=p_event and status='ACTIVE' on conflict do nothing;
  else delete from bms.saved_events where donor_id=donor_api.me() and event_id=p_event; end if;
end $$;
create function donor_api.join_waitlist(p_event uuid, p_on boolean) returns void language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if p_on then insert into bms.drive_waitlist(donor_id,event_id) select donor_api.me(),event_id from bms.drive_events where event_id=p_event and status='ACTIVE' on conflict do nothing;
  else delete from bms.drive_waitlist where donor_id=donor_api.me() and event_id=p_event; end if;
end $$;
create function donor_api.request_data(p_kind text, p_note text) returns void language sql security definer set search_path=bms,pg_temp as $$
  insert into bms.data_requests(donor_id,kind,note) select donor_api.me(),p_kind,p_note
  where donor_api.me() is not null and not exists (select 1 from bms.data_requests where donor_id=donor_api.me() and kind=p_kind and status='OPEN') $$;
create function donor_api.read_messages() returns void language sql security definer set search_path=bms,pg_temp as
  $$ update bms.notifications set read_at=now() where recipient_donor_id=donor_api.me() and channel='IN_APP' and read_at is null $$;
create function donor_api.queue_message(p_dedupe text, p_channel text, p_template text, p_params jsonb, p_link text) returns void
language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if p_template !~ '^donor\.' or donor_api.me() is null then raise exception 'not allowed' using errcode='42501'; end if;
  insert into bms.notifications(dedupe_key,recipient_donor_id,channel,template_key,params,link,status,sent_at)
  values (p_dedupe,donor_api.me(),p_channel,p_template,p_params,p_link,case when p_channel='IN_APP' then 'SENT' else 'QUEUED' end,case when p_channel='IN_APP' then now() end)
  on conflict do nothing;
end $$;

-- ───────────── Oversight door: totals only, no person, no bag ─────────────
create view knbts_api.bags_by_stage as
  select b.status, e.county, b.blood_type, count(*)::int n from bms.blood_bags b join bms.drive_events e using(event_id) left join bms.blood_inventory i using(bag_id)
   where b.status<>'IN_INVENTORY' or i.status='AVAILABLE' group by 1,2,3; -- expired and withdrawn units are not stock
create view knbts_api.monthly as
  select date_trunc('month',b.collection_time at time zone 'Africa/Nairobi')::date as month, count(*)::int bags, count(distinct b.donor_id)::int donors,
         count(distinct b.event_id)::int drives, sum(b.volume_ml)::int volume_ml from bms.blood_bags b group by 1;
create view knbts_api.centre_compliance as
  select c.centre_id, c.name, c.centre_type, c.county,
    (select count(*)::int from bms.discrepancies d left join bms.drive_handovers h using(handover_id) left join bms.srbtc_transfers t on t.transfer_id=d.transfer_id
       where d.status<>'RESOLVED' and coalesce(h.destination_id,t.rbtc_centre_id)=c.centre_id) open_discrepancies,
    (select count(distinct r.bag_id)::int from bms.lab_test_results r join bms.blood_bags b using(bag_id) where b.custody_centre_id=c.centre_id
       and b.status='IN_TESTING' and r.is_current and not r.signed_off and r.recorded_at<now()-interval '24 hours') unsigned_over_24h,
    (select count(*)::int from bms.blood_bags b where b.custody_centre_id=c.centre_id and b.status='REJECTED' and b.status_updated_at<now()-interval '48 hours') disposal_over_48h,
    (select count(*)::int from bms.blood_bags b where b.custody_centre_id=c.centre_id and b.status='DISCARDED' and b.discard_reason ilike 'expired%') expired,
    (select round(avg(extract(epoch from (receipt_confirmed_at-handover_time))/3600)::numeric,1) from bms.drive_handovers h where h.destination_id=c.centre_id and receipt_confirmed) avg_hours_to_receive,
    (select count(*)::int from bms.srbtc_storage s where s.srbtc_centre_id=c.centre_id and (s.temp_at_storage_c<2 or s.temp_at_storage_c>6)) temperature_exceptions
  from bms.centres c where c.is_active;
create view knbts_api.overrides as
  select date_trunc('month',logged_at)::date as month, entity_type, count(*)::int n from bms.audit_log where action='OVERRIDE' group by 1,2;
create view knbts_api.donors_by_county as select county, count(*)::int n from bms.donors where status='ACTIVE' group by 1;
create view knbts_api.settings as select key, value from bms.settings where key in ('display','planning');
create view knbts_api.centres as select centre_id, centre_type, name, county, latitude, longitude from bms.centres where is_active;

grant select on all tables in schema donor_api to bms_donor, bms_staff;
grant select on all tables in schema knbts_api to bms_knbts, bms_staff;
revoke execute on all functions in schema bms, donor_api, knbts_api from public;
grant execute on all functions in schema bms to bms_staff;
grant execute on all functions in schema donor_api to bms_donor;
grant execute on function bms.ctx(text), bms.ctx_user(), bms.ctx_role(), bms.today(), bms.begin_command(uuid,text,bytea,timestamptz), bms.finish_command(uuid,int,jsonb) to bms_donor, bms_knbts;
grant execute on function donor_api.me() to bms_staff;

-- The one login account switches into a restricted role for every request; it must be a member to do so.
do $$ begin execute format('grant bms_staff, bms_donor, bms_knbts to %I', current_user); end $$;

-- Supabase opens its automatic API to these roles. Nothing of ours is for them.
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
  if exists (select 1 from pg_roles where rolname=r) then execute format('revoke all on schema bms, donor_api, knbts_api from %I', r); end if;
end loop; end $$;

create index on bms.blood_bags(custody_centre_id) where status in ('IN_TRANSIT','IN_TRANSIT_TO_RBTC');
create index on bms.srbtc_storage(srbtc_centre_id) where removed_at is null;
create index on bms.donors(county); create index on bms.notifications(recipient_donor_id, created_at desc);
create index on bms.notifications(status, created_at) where status in ('FAILED','HELD');
create index on bms.transfer_requests(srbtc_centre_id, status);
