-- Run with: npm run test:db
\set QUIET on
set client_min_messages = notice;
create schema t;
create function t.act(r text, u uuid, c uuid default null) returns void language sql as
 $$ select set_config('app.role',r,false), set_config('app.user_id',u::text,false), set_config('app.centre_id',coalesce(c::text,''),false) $$;
create function t.fails(q text, code text, label text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlstate=code then raise notice 'ok   % ', label; return; end if;
  raise exception 'WRONG ERROR % (%) in %', sqlstate, sqlerrm, label; end;
  raise exception 'NOT BLOCKED: %', label; end $$;
create function t.is(a text, b text, label text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FAIL %: got %, want %', label, a, b; end if; raise notice 'ok   %', label; end $$;

\set adm '''a0000000-0000-0000-0000-000000000001'''
\set nur '''a0000000-0000-0000-0000-000000000002'''
\set phl '''a0000000-0000-0000-0000-000000000006'''
\set sub '''a0000000-0000-0000-0000-000000000003'''
\set lab '''a0000000-0000-0000-0000-000000000004'''
\set lab2 '''a0000000-0000-0000-0000-000000000005'''
\set cs '''c0000000-0000-0000-0000-000000000001'''
\set cr '''c0000000-0000-0000-0000-000000000002'''
\set ev '''e0000000-0000-0000-0000-000000000001'''
insert into bms.centres(centre_id,centre_type,name,county,address) values (:cs,'SRBTC','Kilifi SRBTC','Kilifi','x'),(:cr,'RBTC','Mombasa RBTC','Mombasa','x');
insert into bms.fridge_units values ('FRIDGE-01',:cs,true,40);
insert into bms.users(user_id,role,full_name,centre_id,mfa_required) values (:adm,'KBBF_ADMIN','Admin',null,true),(:nur,'NURSE','Nurse',null,false),(:phl,'PHLEBOTOMIST','Phlebotomist',null,false),
 (:sub,'SRBTC','Sub',:cs,false),(:lab,'RBTC','Lab',:cr,false),(:lab2,'RBTC','Lab2',:cr,false);
grant usage on schema t to public;
set role bms_staff;  -- everything below runs exactly as the API will
select t.act('KBBF_ADMIN',:adm);
insert into bms.donors(donor_id,id_type,national_id_hash,national_id_enc,first_name,last_name,date_of_birth,sex,phone_number,county)
 select ('d0000000-0000-0000-0000-00000000000'||n)::uuid,'NATIONAL_ID',('\x0'||n)::bytea,'\x00','D'||n,'X','1995-01-01','F','+25470000000'||n,'Kilifi' from generate_series(1,5) n;
insert into bms.drive_events(event_id,event_name,event_date,venue_name,venue_address,county,nearest_centre_type,nearest_centre_id)
 values (:ev,'Test drive',bms.today(),'Hall','x','Kilifi','SRBTC',:cs);
select t.fails(format('update bms.drive_events set status=''ACTIVE'' where event_id=%L',:ev),'KB015','cannot activate a drive with no nurse');
insert into bms.drive_event_nurses(event_id,nurse_id) values (:ev,:nur);
select t.fails(format('update bms.drive_events set status=''ACTIVE'' where event_id=%L',:ev),'KB017','cannot activate a drive with nobody to collect');
insert into bms.drive_event_nurses(event_id,nurse_id) values (:ev,:phl);
update bms.drive_events set status='ACTIVE' where event_id=:ev;

select t.act('NURSE',:nur);
insert into bms.donor_queue_entries(queue_entry_id,donor_id,event_id,queue_number,arrived_at)
 select ('b0000000-0000-0000-0000-00000000000'||n)::uuid,('d0000000-0000-0000-0000-00000000000'||n)::uuid,:ev,n,now() from generate_series(1,5) n;
update bms.donor_queue_entries set screening_status='IN_SCREENING',nurse_id=:nur;
select t.fails($$update bms.donor_queue_entries set screening_status='CLEARED' where queue_number=1$$,'KB011','cannot clear without a fitness check');
reset role; create function t.fit(n int, hb numeric, o text) returns void language sql as $$ insert into bms.fitness_checks(queue_entry_id,nurse_id,haemoglobin_g_dl,blood_pressure_sys,blood_pressure_dia,pulse_bpm,weight_kg,questionnaire_ok,overall_outcome)
 values (('b0000000-0000-0000-0000-00000000000'||n)::uuid,'a0000000-0000-0000-0000-000000000002',hb,120,80,70,60,true,o::bms.screen_outcome) $$; set role bms_staff;
select t.fails('select t.fit(1,6.5,''CLEARED'')','23514','Hb below 7.0 cannot be cleared');
select t.fit(n,13.5,'CLEARED') from generate_series(1,4) n;
insert into bms.fitness_checks(queue_entry_id,nurse_id,haemoglobin_g_dl,blood_pressure_sys,blood_pressure_dia,pulse_bpm,weight_kg,questionnaire_ok,overall_outcome)
 values ('b0000000-0000-0000-0000-000000000005',:nur,13,195,115,70,43,true,'DEFERRED');
select t.is('stored','stored','abnormal readings can be stored on a deferral');
select t.fails($$update bms.fitness_checks set pulse_bpm=71$$,'KB001','fitness checks are immutable');
select t.fails($$update bms.donor_queue_entries set screening_status='DEFERRED' where queue_number=5$$,'23514','deferral needs reason and date');
update bms.donor_queue_entries set screening_status='CLEARED',cleared_at=now() where queue_number<5;
reset role; create function t.bag(n int, bt text default null) returns void language sql as $$ insert into bms.blood_bags(bag_id,donor_id,queue_entry_id,event_id,nurse_id,volume_ml,collection_time,blood_type,expiry_date)
 values ('KNB00000'||n,('d0000000-0000-0000-0000-00000000000'||n)::uuid,('b0000000-0000-0000-0000-00000000000'||n)::uuid,'e0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002',450,now(),bt::bms.abo_rh,'2099-01-01') $$; set role bms_staff;
select t.fails('select t.bag(5)','KB011','no bag from a donor who is not cleared');
-- bag 1 carries an old drive reading that is wrong; it must not matter
select t.bag(1,'B+'), t.bag(2), t.bag(3,'A+'), t.bag(4);
select t.fails('select t.bag(1)','KB011','second bag blocked once collected');
select t.is((select (expiry_date-bms.today())::text from bms.blood_bags where bag_id='KNB000001'),'35','expiry is forced to collection + 35 days');
select t.is((select actual_bag_count||'/'||actual_donor_count from bms.drive_events),'4/4','drive counters');
select t.fails($$update bms.blood_bags set status='IN_INVENTORY' where bag_id='KNB000001'$$,'KB002','cannot jump to inventory');
update bms.drive_events set status='COMPLETE',collection_closed_at=now(),collection_closed_by=:nur where event_id=:ev;

insert into bms.drive_handovers(handover_id,event_id,nurse_id,destination_type,destination_id,bag_count_logged)
 values ('f0000000-0000-0000-0000-000000000001',:ev,:nur,'SRBTC',:cs,4);
insert into bms.drive_handover_bags select 'f0000000-0000-0000-0000-000000000001',bag_id from bms.blood_bags;
update bms.blood_bags set status='IN_TRANSIT',handover_id='f0000000-0000-0000-0000-000000000001',custody_centre_id=:cs;
select t.act('SRBTC',:sub,:cs);
insert into bms.discrepancies(discrepancy_id,kind,handover_id) values ('90000000-0000-0000-0000-000000000001','COUNT_MISMATCH','f0000000-0000-0000-0000-000000000001');
select t.fails($$update bms.blood_bags set status='RECEIVED_SRBTC'$$,'KB003','open discrepancy holds the whole consignment');
select t.act('KBBF_ADMIN',:adm);
select t.fails($$update bms.discrepancies set status='RESOLVED',resolution='COUNT_CORRECTED',justification='short',resolved_by='a0000000-0000-0000-0000-000000000001'$$,'23514','resolution needs 20+ characters');
update bms.discrepancies set status='RESOLVED',resolution='COUNT_CORRECTED',justification='Recount agreed by both parties',resolved_by=:adm;
select t.act('SRBTC',:sub,:cs);
update bms.blood_bags set status='RECEIVED_SRBTC';
update bms.drive_handovers set receipt_confirmed=true,receipt_confirmed_at=now(),receipt_agent_id=:sub,bag_count_received=4;
select t.fails('update bms.drive_handovers set bag_count_received=3','KB001','handover locked after receipt');
insert into bms.srbtc_storage(bag_id,srbtc_centre_id,fridge_unit_id,temp_at_storage_c,stored_by) select bag_id,:cs,'FRIDGE-01',4,:sub from bms.blood_bags;
update bms.blood_bags set status='IN_SRBTC_STORAGE';
update bms.blood_bags set status='IN_TRANSIT_TO_RBTC',custody_centre_id=:cr where status='IN_SRBTC_STORAGE';
select t.act('RBTC',:lab,:cr);
update bms.blood_bags set status='RECEIVED_RBTC'; update bms.blood_bags set status='IN_TESTING';
select t.fails($$update bms.blood_bags set status='CLEARED',blood_type='O+' where bag_id='KNB000001'$$,'KB002','no human can set CLEARED');

reset role; create function t.res(b text, ty text, r text, who uuid default 'a0000000-0000-0000-0000-000000000004', bt text default 'O+') returns uuid language sql as $$
 insert into bms.lab_test_results(bag_id,test_type,result,technician_id,lab_blood_type) values (b,ty::bms.test_type,r::bms.test_result,who,case when ty='BLOOD_GROUP' then bt::bms.abo_rh end) returning result_id $$; set role bms_staff;
reset role; create function t.sign(b text) returns void language sql as $$ update bms.lab_test_results set signed_off=true,signed_off_at=now(),signed_off_by=technician_id where bag_id=b and is_current and not signed_off $$; set role bms_staff;
select t.fails($$select t.res('KNB000001','HIV','PASS','a0000000-0000-0000-0000-000000000002')$$,'KB005','collector cannot test own bag');
-- bag 1: happy path
select t.res('KNB000001',x,'PASS') from unnest(array['HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP']) x;
select t.sign('KNB000001');
select t.is((select status::text from bms.blood_bags where bag_id='KNB000001'),'IN_TESTING','five of six signed is not enough');
select t.res('KNB000001','CROSSMATCH','PASS');
select t.fails($$update bms.lab_test_results set signed_off=true,signed_off_at=now(),signed_off_by='a0000000-0000-0000-0000-000000000005' where bag_id='KNB000001' and test_type='CROSSMATCH'$$,'KB004','another technician cannot sign off');
select t.fails($$update bms.lab_test_results set signed_off=true,signed_off_at=now(),signed_off_by='a0000000-0000-0000-0000-000000000005',override_justification='trying to pass myself off as a supervisor' where bag_id='KNB000001' and test_type='CROSSMATCH'$$,'KB004','a justification alone does not allow it');
select t.sign('KNB000001');
select t.is((select b.status||' '||i.status||' '||i.blood_type from bms.blood_bags b join bms.blood_inventory i using(bag_id) where bag_id='KNB000001'),'IN_INVENTORY AVAILABLE O+','six signed passes publish the unit');
select set_config('app.system','on',false); select t.is((select blood_type::text from bms.donors where donor_ref=(select donor_ref from bms.donors where first_name='D1')),'O+','donor blood type lab-confirmed'); select set_config('app.system','',false);
select t.fails($$update bms.lab_test_results set result='FAIL' where bag_id='KNB000001'$$,'KB001','signed result is locked');
-- bag 2: failure + inconclusive repeat
select t.res('KNB000002',x,'PASS') from unnest(array['HEP_B','HEP_C','BLOOD_GROUP','CROSSMATCH']) x;
select t.res('KNB000002','HIV','INCONCLUSIVE') r \gset
select t.fails($$select t.sign('KNB000002')$$,'23514','inconclusive cannot be signed');
insert into bms.lab_test_results(bag_id,test_type,result,technician_id,repeat_of_id) values ('KNB000002','HIV','FAIL',:lab,:'r');
select t.res('KNB000002','SYPHILIS','FAIL'); select t.sign('KNB000002');
select t.is((select status||': '||rejection_reason from bms.blood_bags where bag_id='KNB000002'),'REJECTED: HIV, SYPHILIS','any failure rejects, all reasons kept');
select t.is((select count(*)::text from bms.blood_inventory where bag_id='KNB000002'),'0','rejected bag never reaches inventory');
select set_config('app.system','on',false); select t.is((select medical_hold::text from bms.donors where first_name='D2'),'true','donor placed on medical hold'); select set_config('app.system','',false);
select t.fails($$update bms.blood_bags set notes='x' where bag_id='KNB000002'$$,'KB001','rejected bag is locked');
update bms.blood_bags set status='DISCARDED',discarded_at=now(),discarded_by=:lab where bag_id='KNB000002';
-- bag 3: an earlier laboratory test confirmed A+ for this donor, this one says O+
select set_config('app.system','on',false); update bms.donors set blood_type='A+', blood_type_confirmed=true where first_name='D3'; select set_config('app.system','',false);
select t.res('KNB000003',x,'PASS') from unnest(array['HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP','CROSSMATCH']) x; select t.sign('KNB000003');
select t.is((select status||' '||blood_type_mismatch from bms.blood_bags where bag_id='KNB000003'),'IN_TESTING true','blood type mismatch holds the bag');
select t.act('KBBF_ADMIN',:adm);
update bms.blood_bags set mismatch_confirmed_by=:adm where bag_id='KNB000003'; select bms.finalise_bag('KNB000003');
select t.is((select status||' '||blood_type from bms.blood_bags where bag_id='KNB000003'),'IN_INVENTORY O+','supervisor confirmation releases it');
-- recall: override a PASS on a published unit
select set_config('app.audit_action','OVERRIDE',false),set_config('app.justification','Analyser fault confirmed by QA review',false);
insert into bms.lab_test_results(bag_id,test_type,result,technician_id,supersedes_id,version,override_justification,signed_off,signed_off_at,signed_off_by)
 select bag_id,test_type,'FAIL',:adm,result_id,2,'Analyser fault confirmed by QA review',true,now(),:adm from bms.lab_test_results where bag_id='KNB000001' and test_type='HEP_B';
select set_config('app.audit_action','',false),set_config('app.justification','',false);
select t.is((select b.status||' '||i.status from bms.blood_bags b join bms.blood_inventory i using(bag_id) where bag_id='KNB000001'),'REJECTED WITHDRAWN','override recalls a published unit');
select t.is((select count(*)::text from bms.lab_test_results where bag_id='KNB000001' and test_type='HEP_B'),'2','original result preserved');
-- tubes travel, the bag stays
reset role; create function t.tube(s text) returns void language sql as $$ update bms.blood_bags set sample_status=s, lab_centre_id=case when s in ('SENT','AT_LAB') then (select centre_id from bms.centres where centre_type='RBTC' limit 1) end where bag_id='KNB000004' $$; set role bms_staff;
select t.fails($$select t.tube('SENT')$$,'KB002','tubes cannot leave once a bag is out of storage');
reset role; select set_config('app.system','on',false); alter table bms.blood_bags disable trigger user; update bms.blood_bags set status='IN_SRBTC_STORAGE' where bag_id='KNB000004'; alter table bms.blood_bags enable trigger user; select set_config('app.system','',false); set role bms_staff;
select t.fails($$update bms.blood_bags set status='IN_TESTING' where bag_id='KNB000004'$$,'KB002','no testing before a tube is received');
select t.tube('SENT'); select t.fails($$update bms.blood_bags set status='IN_TESTING' where bag_id='KNB000004'$$,'KB002','no testing while the tube is on the road');
select t.tube('AT_LAB'); update bms.blood_bags set status='IN_TESTING' where bag_id='KNB000004'; select t.is((select status::text from bms.blood_bags where bag_id='KNB000004'),'IN_TESTING','a received tube opens testing, the bag does not move');
select t.fails($$delete from bms.sample_deliveries$$,'42501','sample deliveries cannot be deleted');
-- audit and grants
select t.is((select string_agg(after_value->>'status','>' order by logged_at,ctid) from bms.audit_log where entity_type='blood_bags' and entity_id='KNB000002' and action in('INSERT','STATUS_CHANGE')),
 'COLLECTED>IN_TRANSIT>RECEIVED_SRBTC>IN_SRBTC_STORAGE>IN_TRANSIT_TO_RBTC>RECEIVED_RBTC>IN_TESTING>REJECTED>DISCARDED','full custody chain rebuilt from the audit log');
select t.is((select (count(*)>0)::text from bms.audit_log where action='OVERRIDE' and justification is not null),'true','override audited with its justification');
reset role; select t.fails('update bms.audit_log set user_role=''x''','KB001','audit log is append-only even for the owner');
select t.fails('delete from bms.audit_log','KB001','audit log cannot be deleted from');
select t.fails('delete from bms.donors','KB001','donors cannot be hard-deleted');
select t.fails($$insert into bms.notification_templates values('donor.rejected','SMS','en',9,null,'Your HIV test failed')$$,'23514','donor template cannot name a disease');
set role bms_knbts; select t.fails('update bms.blood_bags set notes=''x''','42501','KNBTS cannot write'); select t.fails('select * from bms.donors','42501','KNBTS cannot read donors');
select count(*) >= 0 ok from knbts_api.inventory_summary \g /dev/null
set role bms_donor; select t.fails('select * from bms.lab_test_results','42501','donor routes cannot read lab results');
reset role; update bms.donors set user_id=null; insert into bms.users(user_id,role,full_name) values ('a0000000-0000-0000-0000-000000000009','DONOR','D2');
update bms.donors set user_id='a0000000-0000-0000-0000-000000000009' where first_name='D2'; select t.act('DONOR','a0000000-0000-0000-0000-000000000009');
set role bms_donor; select t.is((select string_agg(donor_status,',') from donor_api.my_donations),'UNABLE_TO_BE_PROCESSED','donor sees only own donation, neutral wording');
set role bms_staff; select t.fails('update bms.audit_log set user_role=''x''','42501','API role has no audit UPDATE');
select t.act('NURSE','a0000000-0000-0000-0000-000000000005'); select t.is((select count(*)::text from bms.blood_bags),'0','unassigned nurse sees no bags');
select t.act('RBTC',:lab,:cr); select t.is((select count(*)::text from bms.blood_bags),'4','RBTC sees bags in its custody');
select t.act('SRBTC',:sub,:cs); select t.is((select count(*)::text from bms.blood_bags),'4','SRBTC keeps history of bags it stored');
select t.act('SRBTC',:sub,'c0000000-0000-0000-0000-0000000000ff'); select t.is((select count(*)::text from bms.blood_bags),'0','another centre sees none of them');
reset role;
\echo ALL SCHEMA CHECKS PASSED
