-- Runs after core.test.sql on the same database: who can see what, every status move, every lab outcome.
\set QUIET on
\set adm '''a0000000-0000-0000-0000-000000000001'''
\set nur '''a0000000-0000-0000-0000-000000000002'''
\set sub '''a0000000-0000-0000-0000-000000000003'''
\set lab '''a0000000-0000-0000-0000-000000000004'''
\set cs '''c0000000-0000-0000-0000-000000000001'''
\set cr '''c0000000-0000-0000-0000-000000000002'''
reset role;
create function t.n(q text) returns text language plpgsql as $$ declare r text; begin execute 'select count(*)::text from '||q into r; return r; end $$;
grant execute on all functions in schema t to public;

-- a request with no context reads nothing sensitive
set role bms_staff;
select set_config('app.role','',false),set_config('app.user_id','',false),set_config('app.centre_id','',false),set_config('app.system','',false);
select t.is(t.n(x),'0','no context, no rows: '||x) from unnest(array['bms.blood_bags','bms.donors','bms.donor_queue_entries','bms.fitness_checks','bms.lab_test_results',
  'bms.audit_log','bms.drive_handovers','bms.srbtc_storage','bms.srbtc_transfers','bms.rbtc_receipts','bms.user_credentials','bms.staff_donor_card','bms.lab_bag_card']) x;
with u as (update bms.donor_queue_entries set nurse_id=null returning 1) select t.is((select count(*)::text from u),'0','no context can change nothing');

-- each role sees its own rows only
insert into bms.users(user_id,role,full_name,centre_id) values ('a0000000-0000-0000-0000-000000000012','NURSE','Other nurse',null);
select t.act('NURSE','a0000000-0000-0000-0000-000000000012');
select t.is(t.n('bms.blood_bags')||t.n('bms.donor_queue_entries')||t.n('bms.fitness_checks')||t.n('bms.drive_handovers'),'0000','a nurse on no drive sees none');
select t.act('NURSE',:nur); select t.is(t.n('bms.donors'),'0','a nurse cannot read identity columns');
select t.is(t.n('bms.lab_test_results'),'0','a nurse cannot read lab results');
select t.is((t.n('bms.staff_donor_card')::int>0)::text,'true','a nurse can read the safe donor card');
select t.act('SRBTC',:sub,:cs); select t.is(t.n('bms.donors')||t.n('bms.lab_test_results')||t.n('bms.staff_donor_card')||t.n('bms.donor_queue_entries'),'0000','a sub-regional agent sees no donors, screening or results');
select t.is((t.n('bms.blood_bags')::int>0)::text,'true','a sub-regional agent sees bags it stored');
select t.act('SRBTC',:sub,:cr); select t.is(t.n('bms.srbtc_storage'),'0','storage at another centre is hidden');
select t.act('RBTC',:lab,:cs); select t.is(t.n('bms.lab_test_results'),'0','results from another lab are hidden');
select t.act('RBTC',:lab,:cr); select t.is(t.n('bms.donors')||t.n('bms.staff_donor_card'),'00','the lab never sees a donor name');
select t.is(t.n('bms.user_credentials'),'0','credentials are hidden from every person');
select t.fails('update bms.bag_transitions set roles=''{NURSE}''','42501','nobody can edit the state machine');
select t.fails('update bms.test_catalogue set mandatory=false','42501','nobody can make a test optional');
select t.fails('insert into bms.audit_log(entity_type,entity_id,action,user_id,user_role,after_value) values (''x'',''x'',''INSERT'',gen_random_uuid(),''x'',''{}'')','42501','nobody can forge audit rows');
reset role;
select t.is((select count(*)::text from bms.audit_log where before_value ?| array['national_id_enc','national_id_hash'] or after_value ?| array['national_id_enc','national_id_hash']),'0','audit never stores ID numbers');

-- the donor door
insert into bms.users(user_id,role,full_name) values ('a0000000-0000-0000-0000-0000000000d2','DONOR','D2'),('a0000000-0000-0000-0000-0000000000d3','DONOR','D3');
update bms.donors set user_id='a0000000-0000-0000-0000-0000000000d2' where first_name='D2'; update bms.donors set user_id='a0000000-0000-0000-0000-0000000000d3' where first_name='D3';
set role bms_donor;
select t.act('DONOR','a0000000-0000-0000-0000-0000000000d2');
select t.is(t.n('donor_api.my_donations'),'1','a donor sees only their own donation');
select t.is((select donor_status from donor_api.my_donations),'UNABLE_TO_BE_PROCESSED','a rejected donation has only the neutral word');
select t.fails('select * from '||x,'42501','donor role cannot read '||x) from unnest(array['bms.blood_bags','bms.lab_test_results','bms.donors','bms.discrepancies','bms.audit_log','knbts_api.test_outcomes']) x;
select t.fails(format('select donor_api.pre_register(%L,null,''{}'',''{}'')','e0000000-0000-0000-0000-000000000001'),'KB024','a donor on hold gets the neutral refusal');
select t.fails($$select donor_api.queue_message('k','SMS','staff.inbound','{}',null)$$,'42501','a donor session cannot queue staff messages');
select t.act('NURSE','a0000000-0000-0000-0000-0000000000d3'); select t.is(t.n('donor_api.my_profile'),'0','the donor door is closed to other roles');

-- the oversight door
set role bms_knbts;
select t.fails('select * from bms.donors','42501','oversight cannot read donors'); select t.fails('select * from bms.blood_bags','42501','oversight cannot read bags');
select t.is((select count(*)::text from information_schema.columns where table_schema='knbts_api' and column_name in ('donor_id','bag_id','first_name','phone_number','donor_ref')),'0','oversight views carry no person and no bag');

-- all 144 status pairs, for every role: only listed moves succeed
reset role;
do $$ declare f bms.bag_status; g bms.bag_status; rl text; ok int:=0; no int:=0; want boolean; got boolean; st text;
begin
  for f in select unnest(enum_range(null::bms.bag_status)) loop for g in select unnest(enum_range(null::bms.bag_status)) loop
    continue when f=g;
    foreach rl in array array['NURSE','PHLEBOTOMIST','SRBTC','RBTC','KBBF_ADMIN','KNBTS','PS_OVERSIGHT','DONOR','SYSTEM','NONE'] loop
      want := exists (select 1 from bms.bag_transitions where from_status=f and to_status=g and rl=any(roles));
      begin
        alter table bms.blood_bags disable trigger ba_guard;
        update bms.blood_bags set status=f, rejection_reason='x', discarded_at=now(), discarded_by='a0000000-0000-0000-0000-000000000001', blood_type='O+' where bag_id='KNB000004';
        alter table bms.blood_bags enable trigger ba_guard;
        perform set_config('app.role',rl,true);
        begin update bms.blood_bags set status=g where bag_id='KNB000004'; got:=true; exception when sqlstate 'KB002' then got:=false; end;
        raise exception using errcode='ZZ000', message=case when got=want then 'ok' else 'bad' end;
      exception when sqlstate 'ZZ000' then
        if sqlerrm='bad' then raise exception 'WRONG: % -> % as %: allowed=%, expected=%', f,g,rl,got,want; end if;
        if want then ok:=ok+1; else no:=no+1; end if;
      end;
    end loop; end loop; end loop;
  raise notice 'ok   % allowed and % refused status moves, all as listed', ok, no;
end $$;

-- 729 combinations of six results with three outcomes
set role bms_staff; select t.act('RBTC',:lab,:cr);
do $$ declare i int; k int; res text; types text[] := array['HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP','CROSSMATCH']; r text[]; st text; want text; tally jsonb:='{"IN_INVENTORY":0,"REJECTED":0,"IN_TESTING":0}';
begin
  for i in 0..728 loop
    begin
      r := '{}'; for k in 0..5 loop r := r || (array['PASS','FAIL','INCONCLUSIVE'])[(i / (3^k)::int) % 3 + 1]; end loop;
      for k in 1..6 loop insert into bms.lab_test_results(bag_id,test_type,result,technician_id,lab_blood_type)
        values ('KNB000004',types[k]::bms.test_type,r[k]::bms.test_result,'a0000000-0000-0000-0000-000000000004',case when k=5 then 'O+'::bms.abo_rh end); end loop;
      update bms.lab_test_results set signed_off=true,signed_off_at=now(),signed_off_by=technician_id where bag_id='KNB000004' and result<>'INCONCLUSIVE';
      select status into st from bms.blood_bags where bag_id='KNB000004';
      want := case when 'INCONCLUSIVE'=any(r) then 'IN_TESTING' when 'FAIL'=any(r) then 'REJECTED' else 'IN_INVENTORY' end;
      if st<>want then raise exception 'WRONG % for %, want %', st, r, want; end if;
      raise exception using errcode='ZZ000', message=st;
    exception when sqlstate 'ZZ000' then tally := jsonb_set(tally, array[sqlerrm], to_jsonb((tally->>sqlerrm)::int+1)); end;
  end loop;
  raise notice 'ok   729 result combinations: %', tally;
  if tally->>'IN_INVENTORY'<>'1' then raise exception 'only one combination may publish'; end if;
end $$;
