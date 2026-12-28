-- Blood mobilisation: the drive team, registering at the drive, bags at their destination, totals for the dashboards.
\set QUIET on
\set adm '''a0000000-0000-0000-0000-000000000001'''
\set nur '''a0000000-0000-0000-0000-000000000002'''
\set phl '''a0000000-0000-0000-0000-000000000006'''
\set sub '''a0000000-0000-0000-0000-000000000003'''
\set cs '''c0000000-0000-0000-0000-000000000001'''
\set cr '''c0000000-0000-0000-0000-000000000002'''
\set ev '''e0000000-0000-0000-0000-000000000077'''
reset role; select t.act('KBBF_ADMIN',:adm);
insert into bms.drive_events(event_id,event_name,event_date,venue_name,venue_address,county,sub_county,nearest_centre_type,nearest_centre_id) values
 (:ev,'Today drive',bms.today(),'Hall','x','Kilifi','Malindi','SRBTC',:cs),('e0000000-0000-0000-0000-000000000078','Next week',bms.today()+7,'Hall','x','Kilifi','Malindi','SRBTC',:cs);
insert into bms.drive_event_nurses(event_id,nurse_id) select e,n from unnest(array[:ev,'e0000000-0000-0000-0000-000000000078']::uuid[]) e, unnest(array[:nur,:phl]::uuid[]) n;
update bms.drive_events set status='ACTIVE' where event_id in (:ev,'e0000000-0000-0000-0000-000000000078');
insert into bms.users(user_id,role,full_name) select ('a0000000-0000-0000-0000-0000000007'||n)::uuid,'DONOR','M'||n from generate_series(10,12) n;
insert into bms.donors(donor_id,user_id,id_type,national_id_hash,national_id_enc,first_name,last_name,date_of_birth,sex,phone_number,county,sub_county,questionnaire_json)
 select ('d0000000-0000-0000-0000-0000000007'||n)::uuid,('a0000000-0000-0000-0000-0000000007'||n)::uuid,'NATIONAL_ID',('\x07'||n)::bytea,'\x00','M'||n,'X','1995-01-01','M','+2547100007'||n,'Kilifi','Malindi','{"completed":true,"answers":{"medication":"yes"}}' from generate_series(10,12) n;

set role bms_donor; select t.act('DONOR','a0000000-0000-0000-0000-000000000710');
select t.fails(format('select donor_api.arrive(%L,null,''{}'')',:ev),'KB023','registering at a drive needs the health answers');
select t.fails('select donor_api.arrive(''e0000000-0000-0000-0000-000000000078'',''{}'',''{}'')','KB025','nobody can arrive at a drive before its day');
select donor_api.pre_register(:ev,null,'{"medication":"no"}','{}');
select t.is((select (arrived_at is null)::text from donor_api.my_bookings where event_id=:ev),'true','pre-registered, not yet at the drive');
select donor_api.arrive(:ev,null,'{}'); select donor_api.arrive(:ev,null,'{}');
select t.is((select queue_number||'/'||ahead from donor_api.my_bookings where event_id=:ev),'1/0','arriving twice keeps one queue number');
select t.act('DONOR','a0000000-0000-0000-0000-000000000711'); select donor_api.arrive(:ev,'{"medication":"no"}','{}');
select t.is((select queue_number||'/'||ahead from donor_api.my_bookings where event_id=:ev),'2/1','the next donor sees how many are ahead');

set role bms_staff; select t.act('PHLEBOTOMIST',:phl);
select t.is(t.n('bms.donors'),'0','a phlebotomist cannot read identity columns');
select t.is((select count(*)::text from bms.staff_donor_card where questionnaire_json is not null or medical_hold is not null or deferral_until is not null),'0','a phlebotomist never sees health answers');
select t.is(t.n('bms.lab_test_results'),'0','a phlebotomist cannot read lab results');
select t.is((select count(*)::text from bms.donor_queue_entries where event_id=:ev),'2','a phlebotomist sees the queue of their own drive');
select t.act('PHLEBOTOMIST','a0000000-0000-0000-0000-000000000099'); select t.is(t.n('bms.donor_queue_entries')||t.n('bms.blood_bags'),'00','a phlebotomist on no drive sees none');

select t.act('NURSE',:nur); update bms.donor_queue_entries set screening_status='IN_SCREENING',nurse_id=:nur where event_id=:ev;
insert into bms.fitness_checks(queue_entry_id,nurse_id,haemoglobin_g_dl,blood_pressure_sys,blood_pressure_dia,pulse_bpm,weight_kg,questionnaire_ok,overall_outcome) select queue_entry_id,:nur,14,120,80,70,60,true,'CLEARED' from bms.donor_queue_entries where event_id=:ev;
update bms.donor_queue_entries set screening_status='CLEARED',cleared_at=now() where event_id=:ev;
select t.act('PHLEBOTOMIST',:phl);
insert into bms.blood_bags(bag_id,donor_id,queue_entry_id,event_id,nurse_id,volume_ml,collection_time,expiry_date) select 'KNBM0000'||queue_number,donor_id,queue_entry_id,event_id,:phl,450,now(),'2099-01-01' from bms.donor_queue_entries where event_id=:ev;
select t.act('SRBTC',:sub,:cs); select t.is((select count(*)::text from bms.blood_bags where event_id=:ev and status='COLLECTED'),'2','the destination sees bags the moment they are recorded');
select t.act('SRBTC',:sub,:cr); select t.is((select count(*)::text from bms.blood_bags where event_id=:ev),'0','another centre does not');
reset role; select t.act('KBBF_ADMIN',:adm); update bms.drive_events set nearest_centre_id=:cr, nearest_centre_type='RBTC' where event_id=:ev;
select t.is((select count(*)::text from bms.blood_bags where event_id=:ev and custody_centre_id=:cr),'2','changing the destination moves the count');

-- totals
set role bms_knbts; select t.act('PS_OVERSIGHT','a0000000-0000-0000-0000-000000000098');
select t.is((select (s#>>'{totals,units}')::int>=2 and jsonb_array_length(s->'daily')=30 and jsonb_array_length(s->'months')=24 from knbts_api.statistics(bms.today()-29,bms.today()) s)::text,'true','the Permanent Secretary reads totals');
select t.is((select count(*)::text from jsonb_array_elements(knbts_api.statistics(bms.today()-29,bms.today())->'sub_counties') x where (x->>'n')::int<5),'0','small groups are hidden from oversight');
select t.is((select (knbts_api.statistics(bms.today()-29,bms.today())::text ~ 'KNBM|D2|donor_id|M10')::text),'false','totals carry no person and no bag');
set role bms_staff; select t.act('KBBF_ADMIN',:adm);
select t.is((select x->>'n' from jsonb_array_elements(knbts_api.statistics(bms.today()-29,bms.today())->'sub_counties') x where x->>'k'='Malindi'),'2','KBBF reads exact numbers');

-- the record of past drives: money stays with KBBF, and nothing is deleted
insert into bms.past_drives(source_ref,event_name,event_date,county,units,cost_kes) values ('T-1','Invented','2024-02-12','Kiambu',10,777);
select t.is((select (knbts_api.drive_record(false)->'drives'->0->>'cost')),'777','KBBF reads what a drive cost');
set role bms_knbts; select t.act('PS_OVERSIGHT','a0000000-0000-0000-0000-000000000098');
select t.is((select (knbts_api.drive_record(false)::text ~ '777|cost')::text),'false','oversight never reads money'); select t.is((select jsonb_array_length(knbts_api.drive_record(false)->'drives')::text),'1','oversight reads the drives');
reset role;
