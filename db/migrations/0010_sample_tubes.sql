-- D35: only the sample tubes travel to the regional laboratory. The bag stays in the fridge of the sub-regional centre until the result.
-- D36: a bag and its tubes carry the same number, so nobody writes a tube down. The tube is known by its bag.
select set_config('app.system','on',true);

alter table bms.blood_bags
  add column lab_centre_id uuid references bms.centres,            -- the laboratory that has, or is about to have, the tubes
  add column sample_status varchar(10) not null default 'WITH_BAG' check (sample_status in ('WITH_BAG','SENT','AT_LAB','AGAIN')), -- AGAIN: unfit or missing, send another
  add constraint sample_has_lab check ((sample_status in ('SENT','AT_LAB')) = (lab_centre_id is not null));
create index on bms.blood_bags(lab_centre_id,status);

create table bms.sample_deliveries (
  delivery_id uuid primary key, srbtc_centre_id uuid not null references bms.centres, rbtc_centre_id uuid not null references bms.centres,
  tube_count int not null check (tube_count>0), sent_at timestamptz not null default now(), sent_by uuid not null references bms.users,
  received_at timestamptz, received_by uuid references bms.users, good_count int, note varchar(500),
  check ((received_at is null) = (received_by is null))
);
create index on bms.sample_deliveries(rbtc_centre_id,received_at); create index on bms.sample_deliveries(srbtc_centre_id,sent_at);
create table bms.sample_delivery_bags (
  delivery_id uuid not null references bms.sample_deliveries, bag_id varchar(30) not null references bms.blood_bags,
  outcome varchar(8) check (outcome in ('GOOD','UNFIT','MISSING')), note varchar(500), primary key (delivery_id, bag_id),
  check (outcome is distinct from 'UNFIT' or note is not null)
);
create index on bms.sample_delivery_bags(bag_id);
create trigger aa_no_delete before delete on bms.sample_deliveries for each row execute function bms.tg_forbid();
create trigger aa_no_delete before delete on bms.sample_delivery_bags for each row execute function bms.tg_forbid();
create trigger zz_audit after insert or update on bms.sample_deliveries for each row execute function bms.tg_audit('delivery_id');
create trigger zz_audit after insert or update on bms.sample_delivery_bags for each row execute function bms.tg_audit('bag_id');
create function bms.tg_sample_lock() returns trigger language plpgsql as $$
begin if old.received_at is not null then raise exception 'Record is locked after receipt' using errcode='KB001'; end if; return new; end $$;
create trigger ba_lock before update on bms.sample_deliveries for each row execute function bms.tg_sample_lock();

create function bms.can_see_samples(d uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.sample_deliveries where delivery_id=d and (bms.is_admin() or (bms.ctx_role() in ('SRBTC','RBTC') and bms.my_centre() in (srbtc_centre_id,rbtc_centre_id)))) $$;
alter table bms.sample_deliveries enable row level security; alter table bms.sample_delivery_bags enable row level security;
create policy staff_scope on bms.sample_deliveries to bms_staff using (bms.is_admin() or (bms.ctx_role() in ('SRBTC','RBTC') and bms.my_centre() in (srbtc_centre_id,rbtc_centre_id))) with check (true);
create policy staff_scope on bms.sample_delivery_bags to bms_staff using (bms.can_see_samples(delivery_id)) with check (true);
grant select, insert, update on bms.sample_deliveries, bms.sample_delivery_bags to bms_staff;

-- ───────────── The laboratory works on bags it does not hold ─────────────
insert into bms.bag_transitions values ('IN_SRBTC_STORAGE','IN_TESTING','{RBTC,KBBF_ADMIN}','tubes received, the bag stays at the centre');
-- The centre that keeps the bag also destroys it
update bms.bag_transitions set roles='{SRBTC,RBTC,KBBF_ADMIN}' where from_status='REJECTED' and to_status='DISCARDED';
create function bms.tg_sample_guard() returns trigger language plpgsql as $$
begin
  if old.status='IN_SRBTC_STORAGE' and new.status='IN_TESTING' and new.sample_status<>'AT_LAB' then raise exception 'No usable tube has been received for bag %', old.bag_id using errcode='KB002'; end if;
  if old.status<>'IN_SRBTC_STORAGE' and (new.sample_status<>old.sample_status or new.lab_centre_id is distinct from old.lab_centre_id)
    then raise exception 'Tubes can only move while bag % is in storage', old.bag_id using errcode='KB002'; end if;
  return new;
end $$;
create trigger bb_sample before update on bms.blood_bags for each row execute function bms.tg_sample_guard();

create function bms.bag_lab(b varchar) returns uuid language sql stable security definer set search_path=bms,pg_temp as
  $$ select coalesce(lab_centre_id,custody_centre_id) from bms.blood_bags where bag_id=b $$;
alter policy staff_scope on bms.blood_bags using (bms.is_admin() or bms.on_team(event_id)
  or (bms.ctx_role() in ('SRBTC','RBTC') and (custody_centre_id=bms.my_centre() or lab_centre_id=bms.my_centre() or bms.was_stored_at(bag_id, bms.my_centre()))));
alter policy staff_scope on bms.lab_test_results using (bms.is_admin() or (bms.ctx_role()='RBTC' and bms.bag_lab(bag_id)=bms.my_centre()));
create or replace view bms.lab_bag_card with (security_barrier) as   -- the lab sees a reference, never a name
  select b.bag_id, d.donor_ref, case when d.blood_type_confirmed then d.blood_type end donor_blood_type, d.blood_type_confirmed
  from bms.blood_bags b join bms.donors d using(donor_id)
  where bms.is_admin() or (bms.ctx_role()='RBTC' and bms.my_centre() in (b.custody_centre_id,b.lab_centre_id));

-- Unsigned results belong to the laboratory, not to the centre that keeps the bag
create or replace view knbts_api.centre_compliance as
  select c.centre_id, c.name, c.centre_type, c.county,
    (select count(*)::int from bms.discrepancies d left join bms.drive_handovers h using(handover_id) left join bms.srbtc_transfers t on t.transfer_id=d.transfer_id
       where d.status<>'RESOLVED' and coalesce(h.destination_id,t.rbtc_centre_id)=c.centre_id) open_discrepancies,
    (select count(distinct r.bag_id)::int from bms.lab_test_results r join bms.blood_bags b using(bag_id) where coalesce(b.lab_centre_id,b.custody_centre_id)=c.centre_id
       and b.status='IN_TESTING' and r.is_current and not r.signed_off and r.recorded_at<now()-interval '24 hours') unsigned_over_24h,
    (select count(*)::int from bms.blood_bags b where b.custody_centre_id=c.centre_id and b.status='REJECTED' and b.status_updated_at<now()-interval '48 hours') disposal_over_48h,
    (select count(*)::int from bms.blood_bags b where b.custody_centre_id=c.centre_id and b.status='DISCARDED' and b.discard_reason ilike 'expired%') expired,
    (select round(avg(extract(epoch from (receipt_confirmed_at-handover_time))/3600)::numeric,1) from bms.drive_handovers h where h.destination_id=c.centre_id and receipt_confirmed) avg_hours_to_receive,
    (select count(*)::int from bms.srbtc_storage s where s.srbtc_centre_id=c.centre_id and (s.temp_at_storage_c<2 or s.temp_at_storage_c>6)) temperature_exceptions
  from bms.centres c where c.is_active;

-- ───────────── Every bag of a drive, accounted for ─────────────
-- One row for each drive whose blood this centre was meant to get. `gave` is counted from the donors and `collected` from the bags, so the two check each other.
create function bms.drive_tally(p_event uuid default null) returns table (event_id uuid, event_name varchar, event_date date, county varchar, gave int, collected int, at_drive int, on_the_way int, to_store int,
    stored int, tubes_out int, at_lab int, testing int, in_stock int, out_of_stock int, quarantined int, rejected int, discarded int, lost int) language sql stable security definer set search_path=bms,pg_temp as $$
  select e.event_id, e.event_name, e.event_date, e.county, (select count(*)::int from bms.donor_queue_entries q where q.event_id=e.event_id and q.screening_status='COLLECTED'), count(b.bag_id)::int,
    count(*) filter (where b.status='COLLECTED')::int, count(*) filter (where b.status='IN_TRANSIT')::int, count(*) filter (where b.status='RECEIVED_SRBTC')::int,
    count(*) filter (where b.status='IN_SRBTC_STORAGE' and b.sample_status in ('WITH_BAG','AGAIN'))::int, count(*) filter (where b.status='IN_SRBTC_STORAGE' and b.sample_status in ('SENT','AT_LAB'))::int,
    count(*) filter (where b.status in ('IN_TRANSIT_TO_RBTC','RECEIVED_RBTC'))::int, count(*) filter (where b.status='IN_TESTING')::int,
    count(*) filter (where b.status in ('CLEARED','IN_INVENTORY') and i.status is not distinct from 'AVAILABLE')::int, count(*) filter (where b.status in ('CLEARED','IN_INVENTORY') and i.status is distinct from 'AVAILABLE')::int,
    count(*) filter (where b.status='QUARANTINED')::int, count(*) filter (where b.status='REJECTED')::int, count(*) filter (where b.status='DISCARDED' and b.discard_reason not ilike '%lost%')::int, count(*) filter (where b.status='DISCARDED' and b.discard_reason ilike '%lost%')::int
  from bms.drive_events e left join bms.blood_bags b using(event_id) left join bms.blood_inventory i using(bag_id)
  where (p_event is null or e.event_id=p_event) and e.status in ('ACTIVE','COMPLETE') and e.event_date<=bms.today() and (bms.is_admin() or (bms.ctx_role() in ('SRBTC','RBTC') and e.nearest_centre_id=bms.my_centre()))
  group by e.event_id having count(b.bag_id)>0 or e.status='ACTIVE' order by e.event_date desc limit 60 $$;

-- ───────────── A link instead of a code to scan (D37) ─────────────
insert into bms.notification_templates(template_key,channel,language,version,subject,body,is_active) values
 ('drive.link','SMS','en',1,null,'Karibu! Register to give blood at {event_name} on your phone: {link} You get a queue number when you finish.',true),
 ('drive.link','SMS','sw',1,null,'Karibu! Jiandikishe kuchangia damu katika {event_name} kwa simu yako: {link} Utapata nambari ya foleni ukimaliza.',false);
select set_config('app.system','',true);
revoke execute on function bms.tg_sample_lock(), bms.tg_sample_guard(), bms.can_see_samples(uuid), bms.bag_lab(varchar), bms.drive_tally(uuid) from public;
grant execute on function bms.can_see_samples(uuid), bms.bag_lab(varchar), bms.drive_tally(uuid) to bms_staff;
