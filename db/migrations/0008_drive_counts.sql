-- The national service manages drives but may not open donor records, so its count of bookings came back as 0.
-- This gives the numbers alone: how many people at each step of one drive, never who.
create function bms.drive_counts(e uuid) returns jsonb language sql stable security definer set search_path=bms,pg_temp as $$
  select coalesce(jsonb_object_agg(s,n),'{}') from (
    select case when screening_status='PENDING' and arrived_at is null then 'EXPECTED' else screening_status::text end as s, count(*)::int as n
      from bms.donor_queue_entries where event_id=e and bms.ctx_role() in ('KBBF_ADMIN','KNBTS','SYSTEM') group by 1) x
$$;
revoke execute on function bms.drive_counts(uuid) from public;
grant execute on function bms.drive_counts(uuid) to bms_staff;
