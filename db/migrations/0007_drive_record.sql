-- The foundation's own record of drives held before this system, brought in from its workbook, and one answer that feeds the drive dashboards.
-- The figures themselves are never in the code: an administrator uploads the workbook.
create table bms.past_drives (
  past_drive_id uuid primary key default gen_random_uuid(),
  source_ref varchar(40) not null unique,                          -- the drive's number in the workbook, so a second upload updates and never doubles
  event_name varchar(300) not null, event_date date not null, venue varchar(200), team varchar(120),
  county varchar(100) not null, sub_county varchar(100),
  partner varchar(200), partner_type varchar(40) not null default 'Not recorded',
  units int not null check (units between 0 and 20000), cost_kes int check (cost_kes between 0 and 100000000),
  place_checked boolean not null default false,                    -- a person set the place, so a later upload leaves it alone
  created_by uuid references bms.users, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on bms.past_drives(event_date);
create trigger aa_no_delete before delete on bms.past_drives for each row execute function bms.tg_forbid();
create trigger zz_audit after insert or update on bms.past_drives for each row execute function bms.tg_audit('past_drive_id');
alter table bms.past_drives enable row level security;
create policy admin_only on bms.past_drives to bms_staff using (bms.is_admin()) with check (bms.is_admin());
grant select, insert, update on bms.past_drives to bms_staff;

-- Drives only: no donor, no bag. Money is shown to KBBF and to nobody else.
-- p_live adds finished drives run in this system. A practice system leaves them out, because they are invented.
create function knbts_api.drive_record(p_live boolean) returns jsonb
language sql stable security definer set search_path=bms,pg_temp as $$
  with money as (select bms.ctx_role() in ('KBBF_ADMIN','SYSTEM') as ok),
  d as (
    select source_ref as id, event_name as name, event_date as date, venue, county, sub_county, partner, partner_type as type, team, units, cost_kes as cost from bms.past_drives
    union all
    select e.event_id::text, e.event_name, e.event_date, e.venue_name, e.county, e.sub_county, null, 'Not recorded', c.name, e.actual_bag_count, null
      from bms.drive_events e left join bms.centres c on c.centre_id=e.nearest_centre_id where p_live and e.status='COMPLETE' and e.event_kind='DRIVE'
  )
  select jsonb_build_object('money',m.ok,'live',p_live,
    'model',case when m.ok then (select value from bms.settings where key='drive_cost') end,
    'drives',(select coalesce(jsonb_agg(case when m.ok then to_jsonb(d) else to_jsonb(d)-'cost' end order by d.date,d.id),'[]') from d))
  from money m
$$;
revoke execute on function knbts_api.drive_record(boolean) from public;
grant execute on function knbts_api.drive_record(boolean) to bms_knbts, bms_staff;
