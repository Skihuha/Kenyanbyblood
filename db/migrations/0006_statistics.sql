-- One question, one answer: everything the national and KBBF dashboards draw, as totals. No person and no bag leaves this function.
-- KBBF sees exact numbers. For everyone else a group of 1 to 4 people in a small area is returned as null ("under 5").
create index on bms.blood_bags(collection_time);

create function knbts_api.statistics(p_from date, p_to date, p_county text default null) returns jsonb
language plpgsql stable security definer set search_path=bms,pg_temp as $$
declare exact boolean := bms.ctx_role() in ('KBBF_ADMIN','SYSTEM'); tight boolean := not exact and p_county is not null; loose boolean := not exact; span int := p_to-p_from+1; out jsonb;
begin
  if p_to<p_from or span>400 then raise exception 'range' using errcode='22023'; end if;
  with bag as materialized (
    select b.bag_id, b.donor_id, b.event_id, b.volume_ml, b.blood_type, b.custody_centre_id, b.queue_entry_id, b.collection_time,
           b.collection_time at time zone 'Africa/Nairobi' as lt, (b.collection_time at time zone 'Africa/Nairobi')::date as day,
           e.county, coalesce(e.sub_county,'Not recorded') as sub_county,
           not exists (select 1 from bms.blood_bags o where o.donor_id=b.donor_id and o.collection_time<b.collection_time) as first_time
    from bms.blood_bags b join bms.drive_events e using(event_id)
    where (p_county is null or e.county=p_county) and b.collection_time >= ((least(p_from-span, (date_trunc('month',p_to)-interval '23 months')::date))::timestamp at time zone 'Africa/Nairobi')
  ), now_ as materialized (
    select g.*, d.sex, d.county as home_county, coalesce(nullif(d.sub_county,''),'Not recorded') as home_sub, extract(year from age(g.day,d.date_of_birth))::int as age,
           q.source, q.self_arrived, q.arrived_at
    from bag g join bms.donors d using(donor_id) join bms.donor_queue_entries q on q.queue_entry_id=g.queue_entry_id where g.day between p_from and p_to
  ), visit as materialized (
    select q.*, e.event_date from bms.donor_queue_entries q join bms.drive_events e using(event_id)
    where e.event_date between p_from and least(p_to,bms.today()) and e.status in ('ACTIVE','COMPLETE') and (p_county is null or e.county=p_county) and q.screening_status<>'WITHDRAWN'
  ), banded as (select *, case when age<20 then '16-19' when age<25 then '20-24' when age<35 then '25-34' when age<45 then '35-44' when age<55 then '45-54' when age<66 then '55-65' else '66+' end as band from now_)
  select jsonb_build_object(
    'from',p_from,'to',p_to,'county',p_county,'exact',exact,
    'totals',(select jsonb_build_object('units',count(*),'donors',count(distinct donor_id),'ml',coalesce(sum(volume_ml),0),'drives',count(distinct event_id),'first_time',count(*) filter (where first_time)) from now_),
    'before',(select jsonb_build_object('units',count(*),'donors',count(distinct donor_id)) from bag where day between p_from-span and p_from-1),
    'daily',(select jsonb_agg(jsonb_build_object('d',s.d::date,'n',coalesce(x.n,0)) order by s.d) from generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') s(d) left join (select day,count(*) n from now_ group by 1) x on x.day=s.d::date),
    'months',(select jsonb_agg(jsonb_build_object('m',to_char(s.m,'YYYY-MM'),'units',coalesce(x.n,0),'donors',coalesce(x.d,0),'first',coalesce(x.f,0),'again',coalesce(x.n-x.f,0)) order by s.m)
       from generate_series(date_trunc('month',p_to)-interval '23 months',date_trunc('month',p_to),interval '1 month') s(m)
       left join (select date_trunc('month',lt) m,count(*) n,count(distinct donor_id) d,count(*) filter (where first_time) f from bag where day<=p_to group by 1) x on x.m=s.m),
    'counties',(select coalesce(jsonb_agg(jsonb_build_object('k',county,'n',n) order by n desc,county),'[]') from (select county,count(*) n from now_ group by 1) x),
    'sub_counties',(select coalesce(jsonb_agg(jsonb_build_object('county',county,'k',sub_county,'n',case when loose and n<5 then null else n end) order by n desc,sub_county),'[]') from (select county,sub_county,count(*) n from now_ group by 1,2) x),
    'home_counties',(select coalesce(jsonb_agg(jsonb_build_object('k',home_county,'n',case when loose and n<5 then null else n end) order by n desc,home_county),'[]') from (select home_county,count(distinct donor_id) n from now_ group by 1) x),
    'home_sub_counties',(select coalesce(jsonb_agg(jsonb_build_object('county',home_county,'k',home_sub,'n',case when loose and n<5 then null else n end) order by n desc,home_sub),'[]') from (select home_county,home_sub,count(distinct donor_id) n from now_ group by 1,2) x),
    'sex',(select coalesce(jsonb_agg(jsonb_build_object('k',sex,'n',case when tight and n<5 then null else n end) order by n desc),'[]') from (select sex,count(*) n from now_ group by 1) x),
    'age_sex',(select coalesce(jsonb_agg(jsonb_build_object('band',band,'sex',sex,'n',case when tight and n<5 then null else n end) order by band),'[]') from (select band,sex,count(*) n from banded group by 1,2) x),
    'hours',(select coalesce(jsonb_agg(jsonb_build_object('dow',dow,'h',h,'n',n) order by dow,h),'[]') from (select extract(isodow from lt)::int dow,extract(hour from lt)::int h,count(*) n from now_ group by 1,2) x),
    'types',(select coalesce(jsonb_agg(jsonb_build_object('k',t,'n',n) order by n desc),'[]') from (select coalesce(blood_type::text,'Not yet known') t,count(*) n from now_ group by 1) x),
    'came',(select jsonb_build_object('booked',count(*) filter (where source='PRE_REGISTERED'),'self',count(*) filter (where source='WALK_IN' and self_arrived),'nurse',count(*) filter (where source='WALK_IN' and not self_arrived)) from now_),
    'steps',(select jsonb_build_object('registered',count(*),'arrived',count(*) filter (where arrived_at is not null),
       'screened',count(*) filter (where screening_status in ('CLEARED','DEFERRED','COLLECTED')),'cleared',count(*) filter (where screening_status in ('CLEARED','COLLECTED')),'gave',count(*) filter (where screening_status='COLLECTED')) from visit),
    'rest',(select coalesce(jsonb_agg(jsonb_build_object('k',r,'n',case when loose and n<5 then null else n end) order by n desc),'[]') from (
       select case when split_part(deferral_reason,':',1) in ('Low haemoglobin','Blood pressure or pulse out of range','Weight below 50 kg','Unwell, fever or recent infection','Tattoo or piercing','Minor dental treatment','Major dental work','Major surgery','Pregnant, recently pregnant or breastfeeding','Donated too recently')
         then split_part(deferral_reason,':',1) else 'Other' end r,count(*) n from visit where screening_status='DEFERRED' group by 1) x),
    'wait',(select jsonb_build_object('median',percentile_cont(0.5) within group (order by m),'quick',count(*) filter (where m<=30),'hour',count(*) filter (where m>30 and m<=60),'long',count(*) filter (where m>60))
       from (select extract(epoch from (collection_time-arrived_at))/60 m from now_ where collection_time>arrived_at) x),
    'centres',(select coalesce(jsonb_agg(jsonb_build_object('k',name,'n',n) order by n desc),'[]') from (select c.name,count(*) n from now_ x join bms.drive_events e using(event_id) join bms.centres c on c.centre_id=e.nearest_centre_id group by 1) x),
    'drives',(select coalesce(jsonb_agg(jsonb_build_object('k',event_name,'county',county,'d',event_date,'n',actual_bag_count,'target',target_bag_count) order by event_date desc),'[]')
       from (select * from bms.drive_events where event_date between p_from and least(p_to,bms.today()) and status in ('ACTIVE','COMPLETE') and (p_county is null or county=p_county) order by event_date desc limit 40) x)
  ) into out;
  return out;
end $$;
revoke execute on function knbts_api.statistics(date,date,text) from public;
grant execute on function knbts_api.statistics(date,date,text) to bms_knbts, bms_staff;
