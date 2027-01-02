-- D38: KBBF invites donors by text or email. Who is chosen, from which approved wording, and by whom is kept for good.
select set_config('app.system','on',true);
create table bms.campaigns (
  campaign_id uuid primary key, template_key varchar(60) not null check (template_key ~ '^donor\.campaign_'), channel varchar(8) not null check (channel in ('SMS','EMAIL')),
  event_id uuid references bms.drive_events, filters jsonb not null, people int not null check (people>0), left_out int not null, created_by uuid not null references bms.users, created_at timestamptz not null default now()
);
create trigger aa_no_delete before delete on bms.campaigns for each row execute function bms.tg_forbid();
create trigger ab_no_update before update on bms.campaigns for each row execute function bms.tg_forbid();
create trigger zz_audit after insert on bms.campaigns for each row execute function bms.tg_audit('campaign_id');
alter table bms.campaigns enable row level security;
create policy staff_scope on bms.campaigns to bms_staff using (bms.is_admin()) with check (bms.is_admin());
grant select, insert on bms.campaigns to bms_staff;
create index on bms.notifications(entity_id) where entity_type='campaign';
-- SKIPPED: consent was withdrawn, or the donor was asked to rest, between choosing and sending
alter table bms.notifications drop constraint notifications_status_check;
alter table bms.notifications add constraint notifications_status_check check (status in ('QUEUED','SENDING','SENT','DELIVERED','FAILED','HELD','SKIPPED'));
-- Drafts. Nobody can use them until a KBBF administrator approves each one in Set-up.
insert into bms.notification_templates(template_key,channel,language,version,subject,body,is_active) values
 ('donor.campaign_drive','SMS','en',1,null,'{first_name}, give blood with us at {event_name}, {venue}, on {date}. Choose your time: {link} To stop these messages: {stop}',false),
 ('donor.campaign_drive','SMS','sw',1,null,'{first_name}, changia damu nasi katika {event_name}, {venue}, tarehe {date}. Chagua muda wako: {link} Kuacha ujumbe huu: {stop}',false),
 ('donor.campaign_need','SMS','en',1,null,'{first_name}, blood is needed now and you can give again. Find a drive near you: {link} To stop these messages: {stop}',false),
 ('donor.campaign_need','SMS','sw',1,null,'{first_name}, damu inahitajika sasa na unaweza kuchangia tena. Tafuta kampeni karibu nawe: {link} Kuacha ujumbe huu: {stop}',false);

-- ───────────── A donor who felt unwell at the drive ─────────────
-- What happened and what was done, in the words of the person who was there. No severity scale: that belongs to KBBF's medical advisor.
create table bms.donor_reactions (
  reaction_id uuid primary key, event_id uuid not null references bms.drive_events, bag_id varchar(30) not null references bms.blood_bags,
  what varchar(500) not null check (length(btrim(what))>=3), care varchar(500) not null check (length(btrim(care))>=3), recorded_by uuid not null references bms.users, recorded_at timestamptz not null default now()
);
create index on bms.donor_reactions(event_id); create index on bms.donor_reactions(bag_id);
create trigger aa_no_delete before delete on bms.donor_reactions for each row execute function bms.tg_forbid();
create trigger ab_no_update before update on bms.donor_reactions for each row execute function bms.tg_forbid();
create trigger zz_audit after insert on bms.donor_reactions for each row execute function bms.tg_audit('reaction_id');
alter table bms.donor_reactions enable row level security;
create policy staff_scope on bms.donor_reactions to bms_staff using (bms.is_admin() or (bms.ctx_role() in ('NURSE','PHLEBOTOMIST') and bms.on_team(event_id))) with check (true);
grant select, insert on bms.donor_reactions to bms_staff;

-- ───────────── Drives side by side ─────────────
-- Every filter changes every number. Small groups are hidden from everyone but KBBF, as on the other pages.
create function knbts_api.drive_comparison(p_from date, p_to date, p_county text default null, p_sub text default null) returns jsonb
language plpgsql stable security definer set search_path=bms,pg_temp as $$
declare loose boolean := bms.ctx_role() not in ('KBBF_ADMIN','SYSTEM'); out jsonb;
begin
  if p_to<p_from or p_to-p_from>400 then raise exception 'range' using errcode='22023'; end if;
  with e as materialized (
    select event_id, event_name, event_date, county, sub_county, target_bag_count from bms.drive_events
    where status in ('ACTIVE','COMPLETE') and event_date<=bms.today() and event_date between (p_from-interval '1 year')::date and p_to and (p_county is null or county=p_county) and (p_sub is null or sub_county=p_sub)
  ), q as (select event_id, count(*) filter (where screening_status<>'WITHDRAWN')::int registered, count(*) filter (where arrived_at is not null and screening_status<>'WITHDRAWN')::int attended, count(*) filter (where screening_status='COLLECTED')::int gave from bms.donor_queue_entries where event_id in (select event_id from e) group by 1
  ), d as materialized (select e.*, coalesce(registered,0) registered, coalesce(attended,0) attended, coalesce(gave,0) gave, (select count(*)::int from bms.donor_reactions r where r.event_id=e.event_id) unwell from e left join q using(event_id)
  ), cur as (select * from d where event_date between p_from and p_to), old as (select * from d where event_date between (p_from-interval '1 year')::date and (p_to-interval '1 year')::date
  ), w as (select case when b.status in ('CLEARED','IN_INVENTORY') then case when i.status='AVAILABLE' then 'IN_STOCK' else 'LEFT_STOCK' end when b.status='COLLECTED' then 'AT_DRIVE' when b.status in ('IN_TRANSIT','IN_TRANSIT_TO_RBTC') then 'ON_THE_WAY'
      when b.status in ('RECEIVED_SRBTC','IN_SRBTC_STORAGE','RECEIVED_RBTC') then 'WAITING' when b.status='IN_TESTING' then 'TESTING' when b.status='QUARANTINED' then 'QUARANTINED' else 'NOT_USED' end k, count(*)::int n
      from bms.blood_bags b left join bms.blood_inventory i using(bag_id) where b.event_id in (select event_id from cur) group by 1)
  select jsonb_build_object('from',p_from,'to',p_to,'exact',not loose,
    'totals',(select jsonb_build_object('drives',count(*),'registered',coalesce(sum(registered),0),'attended',coalesce(sum(attended),0),'gave',coalesce(sum(gave),0),'unwell',case when loose and sum(unwell)<5 and sum(unwell)>0 then null else coalesce(sum(unwell),0) end) from cur),
    'before',(select jsonb_build_object('drives',count(*),'registered',coalesce(sum(registered),0),'attended',coalesce(sum(attended),0),'gave',coalesce(sum(gave),0)) from old),
    'quarters',(select coalesce(jsonb_agg(jsonb_build_object('q',to_char(s,'YYYY "Q"Q'),'drives',coalesce(x.n,0),'registered',coalesce(x.r,0),'attended',coalesce(x.a,0),'gave',coalesce(x.g,0),'before',coalesce(y.g,0)) order by s),'[]')
       from generate_series(date_trunc('quarter',p_from::timestamp),p_to::timestamp,interval '3 months') s
       left join (select date_trunc('quarter',event_date::timestamp) k,count(*) n,sum(registered) r,sum(attended) a,sum(gave) g from cur group by 1) x on x.k=s left join (select date_trunc('quarter',event_date::timestamp)+interval '1 year' k,sum(gave) g from old group by 1) y on y.k=s),
    'drives',(select coalesce(jsonb_agg(jsonb_build_object('id',event_id,'k',event_name,'d',event_date,'county',county,'sub_county',sub_county,'target',target_bag_count,'registered',registered,'attended',attended,'gave',gave) order by event_date desc,event_name),'[]') from (select * from cur order by event_date desc limit 200) z),
    'sub_counties',(select coalesce(jsonb_agg(distinct sub_county order by sub_county),'[]') from bms.drive_events where county=p_county and sub_county is not null and status in ('ACTIVE','COMPLETE')),
    'where',(select coalesce(jsonb_object_agg(k,case when loose and k in ('NOT_USED','QUARANTINED') and n<5 then null else n end),'{}') from w)) into out;
  return out;
end $$;
revoke execute on function knbts_api.drive_comparison(date,date,text,text) from public; grant execute on function knbts_api.drive_comparison(date,date,text,text) to bms_knbts, bms_staff;

-- D34: statistics count the type the laboratory found, never an old reading from a drive
do $$ declare f text := pg_get_functiondef('knbts_api.statistics(date,date,text)'::regprocedure); g text := replace(f,'b.volume_ml, b.blood_type,','b.volume_ml, (select i.blood_type from bms.blood_inventory i where i.bag_id=b.bag_id) as blood_type,');
begin if f=g then raise exception 'statistics changed shape'; end if; execute g; end $$;
select set_config('app.system','',true);
