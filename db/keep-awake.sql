-- Keeps the free Render service awake. Render puts it to sleep after 15 minutes without a visit, so the database visits it every 5 minutes.
-- Run once in Supabase: SQL Editor, New query, paste, Run. Running it again is safe. It is not a migration, because it belongs to one address only.
-- To check it: Render's log shows "keepAwake":true every 5 minutes. Here: select status_code, error_msg, created from net._http_response order by created desc limit 5;
-- To stop it (paid plan, or a new address): select cron.unschedule('kbbf-keep-awake');
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- /healthz only answers "ok": no donor data is read or sent. 90 seconds leaves time to wake up if it ever did fall asleep.
select cron.schedule('kbbf-keep-awake', '*/5 * * * *', $$select net.http_get(url := 'https://kbbf-bms.onrender.com/healthz', timeout_milliseconds := 90000)$$);
-- The scheduler writes a line for every run. Keep one week of them.
select cron.schedule('kbbf-keep-awake-tidy', '17 0 * * 0', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
select jobname, schedule, active from cron.job where jobname like 'kbbf-%';
