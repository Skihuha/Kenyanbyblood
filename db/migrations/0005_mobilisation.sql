-- Blood mobilisation release: phlebotomists, drive teams that join, health answers for each visit,
-- registering at the drive, bags that belong to their destination from the start, and sign-in with Google.
-- The new role is compared as text everywhere in this file: a new enum value cannot be used in the transaction that adds it.

alter type bms.user_role add value if not exists 'PHLEBOTOMIST' after 'NURSE';
select set_config('app.system','on',true);

-- ───────────── Columns ─────────────
alter table bms.drive_event_nurses add column joined_at timestamptz;                 -- the person pressed "Join this drive"
alter table bms.drive_events add column sub_county varchar(100);
alter table bms.donor_queue_entries add column answers jsonb, add column answer_flags text[] not null default '{}', add column answers_at timestamptz,
  add column self_arrived boolean not null default false;                            -- joined the queue from their own phone
alter table bms.one_time_codes drop constraint one_time_codes_purpose_check;
alter table bms.one_time_codes add constraint one_time_codes_purpose_check check (purpose in ('PHONE_VERIFY','INVITE','PASSWORD_RESET','CLAIM_ACCOUNT','SIGN_IN'));

create table bms.user_identities (                   -- "Sign in with Google"
  provider varchar(12) not null check (provider in ('GOOGLE')), subject text not null, user_id uuid not null references bms.users,
  email varchar(254) not null, created_at timestamptz not null default now(), last_used_at timestamptz not null default now(),
  primary key (provider, subject), unique (provider, user_id)
);
create trigger aa_no_delete before delete on bms.user_identities for each row execute function bms.tg_forbid();
alter table bms.user_identities enable row level security;
create policy system_only on bms.user_identities to bms_staff using (bms.ctx_role()='SYSTEM') with check (bms.ctx_role()='SYSTEM');
grant select, insert, update on bms.user_identities to bms_staff;

-- ───────────── The drive team: nurses and phlebotomists ─────────────
create function bms.on_team(e uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select bms.ctx_role() in ('NURSE','PHLEBOTOMIST') and bms.is_my_event(e) $$;
alter policy staff_scope on bms.blood_bags using (bms.is_admin() or bms.on_team(event_id)
  or (bms.ctx_role() in ('SRBTC','RBTC') and (custody_centre_id=bms.my_centre() or bms.was_stored_at(bag_id, bms.my_centre()))));
alter policy staff_scope on bms.donor_queue_entries using (bms.is_admin() or bms.on_team(event_id));
alter policy staff_scope on bms.fitness_checks using (bms.is_admin() or bms.on_team(bms.queue_event(queue_entry_id)));
alter policy staff_scope on bms.drive_handovers using (bms.is_admin() or bms.on_team(event_id) or (bms.ctx_role() in ('SRBTC','RBTC') and destination_id=bms.my_centre()));
create or replace function bms.can_see_handover(h uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.drive_handovers where handover_id=h and (bms.is_admin()
       or bms.on_team(event_id) or (bms.ctx_role() in ('SRBTC','RBTC') and destination_id=bms.my_centre()))) $$;
update bms.bag_transitions set roles='{NURSE,PHLEBOTOMIST,KBBF_ADMIN}' where from_status='COLLECTED' and to_status='IN_TRANSIT';

-- A phlebotomist learns who the donor is and that they are cleared, never what they answered
create or replace view bms.staff_donor_card with (security_barrier) as
  select d.donor_id, d.donor_ref, d.first_name, d.last_name, d.sex, d.blood_type, d.blood_type_confirmed,
         extract(year from age(bms.today(), d.date_of_birth))::int as age,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.questionnaire_json end as questionnaire_json,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.questionnaire_flags end as questionnaire_flags,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.deferral_until end as deferral_until,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.medical_hold end as medical_hold, d.status,
         (select count(*)::int from bms.blood_bags b where b.donor_id=d.donor_id) as donations,
         (select max((b.collection_time at time zone 'Africa/Nairobi')::date) from bms.blood_bags b where b.donor_id=d.donor_id) as last_donation
  from bms.donors d where bms.ctx_role() in ('NURSE','PHLEBOTOMIST','KBBF_ADMIN','SYSTEM');

-- KB017: a blood drive needs someone who can collect
create or replace function bms.tg_event_guard() returns trigger language plpgsql as $$
declare ok text[] := array['actual_bag_count','actual_donor_count','updated_at','nearest_centre_id','nearest_centre_type'];
begin
  if new.status <> old.status then
    if (old.status,new.status) not in (('DRAFT','ACTIVE'),('DRAFT','CANCELLED'),('ACTIVE','COMPLETE'),('ACTIVE','CANCELLED'))
      then raise exception 'Drive cannot go from % to %', old.status, new.status using errcode='KB002'; end if;
    if new.status='ACTIVE' and new.event_kind='DRIVE' then
      if not exists (select 1 from bms.drive_event_nurses n join bms.users u on u.user_id=n.nurse_id where n.event_id=new.event_id and n.removed_at is null and u.role::text='NURSE')
        then raise exception 'Assign at least one nurse first' using errcode='KB015'; end if;
      if not exists (select 1 from bms.drive_event_nurses n join bms.users u on u.user_id=n.nurse_id where n.event_id=new.event_id and n.removed_at is null and u.role::text='PHLEBOTOMIST')
        then raise exception 'Assign at least one phlebotomist first' using errcode='KB017'; end if;
    end if;
    if new.status='CANCELLED' and old.actual_bag_count > 0
      then raise exception 'Bags exist; this drive cannot be cancelled' using errcode='KB016'; end if;
  elsif old.status in ('COMPLETE','CANCELLED') and (to_jsonb(new)-ok) <> (to_jsonb(old)-ok)
      then raise exception 'Drive is locked' using errcode='KB001'; end if;
  return new;
end $$;

-- ───────────── A bag belongs to the drive's destination from the moment it is recorded ─────────────
create function bms.tg_bag_destination() returns trigger language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if new.custody_centre_id is null then select nearest_centre_id into new.custody_centre_id from bms.drive_events where event_id=new.event_id; end if;
  return new;
end $$;
create trigger bb_destination before insert on bms.blood_bags for each row execute function bms.tg_bag_destination();
create function bms.tg_event_destination() returns trigger language plpgsql security definer set search_path=bms,pg_temp as $$
begin
  if new.nearest_centre_id <> old.nearest_centre_id then
    update bms.blood_bags set custody_centre_id=new.nearest_centre_id where event_id=new.event_id and status='COLLECTED';
  end if;
  return null;
end $$;
create trigger cb_destination after update on bms.drive_events for each row execute function bms.tg_event_destination();
update bms.blood_bags b set custody_centre_id=e.nearest_centre_id from bms.drive_events e where e.event_id=b.event_id and b.status='COLLECTED' and b.custody_centre_id is null;

-- ───────────── Donor door ─────────────
create or replace view donor_api.events as
  select e.event_id, e.event_kind, e.event_name, e.description, e.image_path, e.event_date, e.start_time, e.end_time, e.venue_name, e.venue_address,
         e.venue_latitude, e.venue_longitude, e.county, e.blood_types_needed, e.status,
         coalesce((select sum(capacity-booked) from bms.drive_slots s where s.event_id=e.event_id and not s.closed),0)::int as places_left,
         (e.target_bag_count is not null and e.target_bag_count <= (select count(*) from bms.donor_queue_entries q
            where q.event_id=e.event_id and q.screening_status not in ('WITHDRAWN','NO_SHOW','DEFERRED'))) as may_be_full,
         e.sub_county,
         (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.screening_status not in ('WITHDRAWN','NO_SHOW')) as going
  from bms.drive_events e where e.status in ('ACTIVE','COMPLETE','CANCELLED');
create or replace view donor_api.my_bookings with (security_barrier) as
  select q.queue_entry_id, q.event_id, q.screening_status, q.queue_number, q.created_at, s.slot_id, s.starts_at, s.ends_at,
         e.event_name, e.event_date, e.start_time, e.end_time, e.venue_name, e.county, e.image_path, e.status event_status,
         q.arrived_at,
         case when q.arrived_at is not null and q.screening_status='PENDING' then (select count(*)::int from bms.donor_queue_entries o
           where o.event_id=q.event_id and o.screening_status='PENDING' and o.queue_number<q.queue_number) end as ahead
  from bms.donor_queue_entries q join bms.drive_events e using(event_id) left join bms.drive_slots s on s.slot_id=q.slot_id
  where q.donor_id = donor_api.me();
create or replace view donor_api.impact as
  select (select count(*)::int from bms.blood_bags) bags, (select count(distinct donor_id)::int from bms.blood_bags) donors,
         (select count(*)::int from bms.drive_events where status='COMPLETE') drives, (select count(distinct county)::int from bms.drive_events where status='COMPLETE') counties,
         (select count(*)::int from bms.blood_bags where (collection_time at time zone 'Africa/Nairobi')::date >= date_trunc('month',bms.today())::date) bags_this_month,
         (select count(*)::int from bms.donors where status='ACTIVE' and (consents->>'messages')::boolean) movement;

-- Health answers belong to a visit. The newest set is also kept on the donor's own record.
drop function donor_api.pre_register(uuid, uuid);
create function donor_api.pre_register(p_event uuid, p_slot uuid, p_answers jsonb, p_flags text[]) returns uuid language plpgsql security definer set search_path=bms,pg_temp as $$
declare d bms.donors; e bms.drive_events; q bms.donor_queue_entries; s bms.drive_slots; has_slots boolean; id uuid;
begin
  select * into d from bms.donors where donor_id=donor_api.me() for update;
  if d.donor_id is null then raise exception 'no donor' using errcode='42501'; end if;
  if d.medical_hold or d.status<>'ACTIVE' then raise exception 'hold' using errcode='KB024'; end if;
  if p_answers is null then raise exception 'questionnaire' using errcode='KB023'; end if;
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
    update bms.donor_queue_entries set screening_status='PENDING', slot_id=s.slot_id, answers=p_answers, answer_flags=p_flags, answers_at=now() where queue_entry_id=q.queue_entry_id; id := q.queue_entry_id;
  else
    insert into bms.donor_queue_entries(donor_id,event_id,slot_id,answers,answer_flags,answers_at) values (d.donor_id,p_event,s.slot_id,p_answers,p_flags,now()) returning queue_entry_id into id;
  end if;
  delete from bms.drive_waitlist where event_id=p_event and donor_id=d.donor_id;
  return id;
end $$;
-- KB025: the drive is not today
create function donor_api.arrive(p_event uuid, p_answers jsonb, p_flags text[]) returns uuid language plpgsql security definer set search_path=bms,pg_temp as $$
declare d bms.donors; e bms.drive_events; q bms.donor_queue_entries; n int; id uuid;
begin
  select * into d from bms.donors where donor_id=donor_api.me() for update;
  if d.donor_id is null then raise exception 'no donor' using errcode='42501'; end if;
  if d.medical_hold or d.status<>'ACTIVE' then raise exception 'hold' using errcode='KB024'; end if;
  select * into e from bms.drive_events where event_id=p_event;
  if e.event_id is null or e.status<>'ACTIVE' then raise exception 'closed' using errcode='KB022'; end if;
  if e.event_date<>bms.today() then raise exception 'not today' using errcode='KB025'; end if;
  select * into q from bms.donor_queue_entries where event_id=p_event and donor_id=d.donor_id for update;
  if q.arrived_at is not null then return q.queue_entry_id; end if;                  -- pressing twice changes nothing
  if q.answers is null and p_answers is null then raise exception 'questionnaire' using errcode='KB023'; end if;
  update bms.drive_events set next_queue_number=next_queue_number+1 where event_id=p_event returning next_queue_number-1 into n;
  if q.queue_entry_id is null then
    insert into bms.donor_queue_entries(donor_id,event_id,source,queue_number,arrived_at,self_arrived,answers,answer_flags,answers_at)
      values (d.donor_id,p_event,'WALK_IN',n,now(),true,p_answers,p_flags,now()) returning queue_entry_id into id;
  else
    if q.screening_status='WITHDRAWN' then update bms.donor_queue_entries set screening_status='PENDING' where queue_entry_id=q.queue_entry_id; end if;
    update bms.donor_queue_entries set queue_number=n, arrived_at=now(), self_arrived=true, answers=coalesce(p_answers,answers),
      answer_flags=case when p_answers is null then answer_flags else p_flags end, answers_at=case when p_answers is null then answers_at else now() end where queue_entry_id=q.queue_entry_id;
    id := q.queue_entry_id;
  end if;
  return id;
end $$;

-- ───────────── Settings and wording ─────────────
update bms.settings set value=value||'{"whatsapp_url":null}' where key='display';
insert into bms.notification_templates(template_key,channel,language,version,subject,body,is_active) values
 ('donor.card','SMS','en',1,null,'Asante sana, {first_name}! You gave blood today at {event_name}. You are Mkenya Damu. Your donor card is ready: {link}',true),
 ('donor.card','SMS','sw',1,null,'Asante sana, {first_name}! Umechangia damu leo katika {event_name}. Wewe ni Mkenya Damu. Kadi yako ya mchangiaji iko tayari: {link}',false);
select set_config('app.system','',true);

revoke execute on function bms.on_team(uuid), bms.tg_bag_destination(), bms.tg_event_destination(), donor_api.pre_register(uuid,uuid,jsonb,text[]), donor_api.arrive(uuid,jsonb,text[]) from public;
grant execute on function bms.on_team(uuid) to bms_staff;
grant execute on function donor_api.pre_register(uuid,uuid,jsonb,text[]), donor_api.arrive(uuid,jsonb,text[]) to bms_donor;
