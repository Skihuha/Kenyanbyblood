-- D36: a blood type comes only from a laboratory. Nobody at a drive is asked for one any more.
-- Readings written down before today stay in the record (fitness_checks.onsite_blood_type, blood_bags.blood_type) but nothing reads them.
drop function bms.set_onsite_type(uuid, bms.abo_rh);

-- A type that no laboratory has confirmed is not shown to anyone.
create or replace view bms.staff_donor_card with (security_barrier) as
  select d.donor_id, d.donor_ref, d.first_name, d.last_name, d.sex, case when d.blood_type_confirmed then d.blood_type end as blood_type, d.blood_type_confirmed,
         extract(year from age(bms.today(), d.date_of_birth))::int as age,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.questionnaire_json end as questionnaire_json,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.questionnaire_flags end as questionnaire_flags,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.deferral_until end as deferral_until,
         case when bms.ctx_role()<>'PHLEBOTOMIST' then d.medical_hold end as medical_hold, d.status,
         (select count(*)::int from bms.blood_bags b where b.donor_id=d.donor_id) as donations,
         (select max((b.collection_time at time zone 'Africa/Nairobi')::date) from bms.blood_bags b where b.donor_id=d.donor_id) as last_donation
  from bms.donors d where bms.ctx_role() in ('NURSE','PHLEBOTOMIST','KBBF_ADMIN','SYSTEM');
create or replace view donor_api.my_profile with (security_barrier) as
  select donor_id, donor_ref, first_name, last_name, date_of_birth, sex, case when blood_type_confirmed then blood_type end as blood_type, blood_type_confirmed, phone_number, email,
         county, sub_county, preferred_county, language, questionnaire_json, (questionnaire_json->>'completed')::boolean questionnaire_completed,
         consents, status, deferral_until, created_at
  from bms.donors where donor_id = donor_api.me();

-- The laboratory's type is compared only with a type an earlier laboratory test confirmed for this donor.
-- A reading taken at a drive can no longer hold a bag back, and can never be the reason one is released.
create or replace function bms.finalise_bag(p_bag varchar) returns void language plpgsql as $$
declare bag bms.blood_bags; need int; done int; fails text; bt bms.abo_rh; known bms.abo_rh; prev text := coalesce(bms.ctx('system'),'');
begin
  select * into bag from bms.blood_bags where bag_id=p_bag for update;
  if bag.status not in ('IN_TESTING','IN_INVENTORY') then return; end if;
  select count(*) into need from bms.test_catalogue where mandatory;
  select count(*), string_agg(r.test_type::text, ', ' order by r.test_type) filter (where r.result='FAIL')
    into done, fails from bms.lab_test_results r join bms.test_catalogue c using(test_type)
    where r.bag_id=p_bag and r.is_current and r.signed_off and c.mandatory;
  if done < need then return; end if;
  perform set_config('app.system','on',true);
  if fails is not null then
    update bms.blood_bags set status='REJECTED', rejection_reason=fails where bag_id=p_bag;
    update bms.blood_inventory set status='WITHDRAWN', withdrawn_reason='Result override' where bag_id=p_bag;
    update bms.donors set medical_hold=true where donor_id=bag.donor_id;
  elsif bag.status='IN_TESTING' then
    select lab_blood_type into bt from bms.lab_test_results where bag_id=p_bag and test_type='BLOOD_GROUP' and is_current;
    select blood_type into known from bms.donors where donor_id=bag.donor_id and blood_type_confirmed;
    if bag.mismatch_confirmed_by is null and bt is distinct from coalesce(known,bt) then
      if not bag.blood_type_mismatch then
        update bms.blood_bags set blood_type_mismatch=true where bag_id=p_bag;
        insert into bms.discrepancies(kind,bag_id,payload) values ('BLOOD_TYPE',p_bag,jsonb_build_object('donor',known,'lab',bt));
      end if;
    else
      update bms.blood_bags set status='CLEARED', blood_type=bt where bag_id=p_bag;
      insert into bms.blood_inventory(bag_id,blood_type,component_type,volume_ml,rbtc_centre_id,expiry_date,published_by,critical_expiry)
        values (p_bag,bt,bag.component_type,bag.volume_ml,bag.custody_centre_id,bag.expiry_date,bms.ctx_user(), bag.expiry_date <= bms.today()+1);
      update bms.blood_bags set status='IN_INVENTORY' where bag_id=p_bag;
      update bms.donors set blood_type=bt, blood_type_confirmed=true where donor_id=bag.donor_id;
    end if;
  end if;
  perform set_config('app.system',prev,true);
end $$;
