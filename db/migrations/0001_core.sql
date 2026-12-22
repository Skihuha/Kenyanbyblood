-- KBBF-BMS core schema. Verified by db/tests/core.test.sql on PostgreSQL 17.
-- Deviations from the Data Model are tagged CR-nn and explained in docs/plan/01-product-and-decisions.md.

create extension if not exists pgcrypto;
create schema if not exists bms;
create schema if not exists donor_api;   -- the only thing donor routes can read
create schema if not exists knbts_api;   -- the only thing KNBTS routes can read

-- ───────────── Types ─────────────
create type bms.user_role        as enum ('DONOR','NURSE','SRBTC','RBTC','KBBF_ADMIN','KNBTS','PS_OVERSIGHT','SYSTEM');
create type bms.abo_rh           as enum ('A+','A-','B+','B-','AB+','AB-','O+','O-');
create type bms.sex              as enum ('M','F','O');
create type bms.donor_status     as enum ('ACTIVE','INACTIVE','SUSPENDED');
create type bms.centre_type      as enum ('SRBTC','RBTC');
create type bms.event_status     as enum ('DRAFT','ACTIVE','COMPLETE','CANCELLED');
create type bms.queue_status     as enum ('PENDING','IN_SCREENING','CLEARED','DEFERRED','COLLECTED','NO_SHOW','WITHDRAWN'); -- CR-07
create type bms.screen_outcome   as enum ('CLEARED','DEFERRED');
create type bms.component        as enum ('WHOLE_BLOOD','RED_CELLS','PLASMA','PLATELETS');
create type bms.bag_status       as enum ('COLLECTED','IN_TRANSIT','RECEIVED_SRBTC','IN_SRBTC_STORAGE','IN_TRANSIT_TO_RBTC',
                                          'RECEIVED_RBTC','QUARANTINED','IN_TESTING','CLEARED','REJECTED','IN_INVENTORY','DISCARDED');
create type bms.receipt_source   as enum ('DRIVE','SRBTC');
create type bms.test_type        as enum ('HIV','HEP_B','HEP_C','SYPHILIS','BLOOD_GROUP','CROSSMATCH');
create type bms.test_result      as enum ('PASS','FAIL','INCONCLUSIVE');
create type bms.inventory_status as enum ('AVAILABLE','RESERVED','DISPATCHED','EXPIRED','WITHDRAWN');   -- CR-14
create type bms.audit_action     as enum ('INSERT','UPDATE','STATUS_CHANGE','SIGN_OFF','VOID','OVERRIDE');

-- ───────────── Request context: the API sets these with SET LOCAL in every transaction ─────────────
create function bms.ctx(k text) returns text language sql stable as
  $$ select nullif(current_setting('app.'||k, true), '') $$;
create function bms.ctx_user() returns uuid language sql stable as
  $$ select case when bms.ctx('system')='on' or bms.ctx('user_id') is null
            then '00000000-0000-0000-0000-000000000001'::uuid else bms.ctx('user_id')::uuid end $$;
create function bms.ctx_role() returns text language sql stable as
  $$ select case when bms.ctx('system')='on' then 'SYSTEM' else coalesce(bms.ctx('role'),'NONE') end $$;
create function bms.today() returns date language sql stable as
  $$ select (now() at time zone 'Africa/Nairobi')::date $$;

-- 8 Crockford base32 chars = 1.1e12 values. "Last 8 of a UUID4" (Data Model) is hex, only 4.3e9,
-- and would be expected to collide ~2,900 times at 5M donors. CR-01
create function bms.new_donor_ref() returns text language plpgsql volatile as $$
declare a text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; b bytea := gen_random_bytes(8); r text := '';
begin for i in 0..7 loop r := r || substr(a, (get_byte(b,i) % 32)+1, 1); end loop; return 'don_'||r; end $$;

-- ───────────── People and places ─────────────
create table bms.centres (
  centre_id uuid primary key default gen_random_uuid(),
  centre_type bms.centre_type not null,
  name varchar(200) not null unique,
  county varchar(50) not null, address text not null,
  latitude decimal(9,6), longitude decimal(9,6),
  phone varchar(15), opening_hours jsonb not null default '{}',
  parent_rbtc_id uuid references bms.centres,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table bms.users (
  user_id uuid primary key default gen_random_uuid(),
  role bms.user_role not null,                       -- exactly one role: SR-4 holds by construction
  full_name varchar(200) not null,
  email varchar(254) unique, phone_number varchar(15) unique,
  centre_id uuid references bms.centres,
  mfa_required boolean not null default false,
  is_active boolean not null default true, language char(2) not null default 'en' check (language in ('en','sw')),
  failed_login_count int not null default 0, locked_until timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (role not in ('SRBTC','RBTC') or centre_id is not null),
  check (role not in ('KBBF_ADMIN','KNBTS','PS_OVERSIGHT') or mfa_required)
);
insert into bms.users(user_id, role, full_name) values ('00000000-0000-0000-0000-000000000001','SYSTEM','System');

-- Kept apart from users so a password hash or authenticator secret can never enter an audit snapshot.
create table bms.user_credentials (
  user_id uuid primary key references bms.users, password_hash text, password_changed_at timestamptz,
  mfa_secret_enc bytea, mfa_enrolled_at timestamptz, mfa_last_step bigint, recovery_hashes bytea[] not null default '{}'
);
create table bms.app_sessions (
  session_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references bms.users,
  token_hash bytea not null unique, mfa_passed boolean not null default false,
  ip inet, user_agent text, device_type text,
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  absolute_expiry timestamptz not null, reauth_at timestamptz, ended_at timestamptz, end_reason text
);
create table bms.login_attempts (
  attempt_id bigint generated always as identity primary key,
  identifier_hash bytea not null, user_id uuid references bms.users,
  success boolean not null, reason text, ip inet, user_agent text, at timestamptz not null default now()
);
create index on bms.login_attempts(identifier_hash, at desc);

create table bms.one_time_codes (                    -- phone OTP, staff invitations, password resets
  code_id uuid primary key default gen_random_uuid(),
  purpose varchar(16) not null check (purpose in ('PHONE_VERIFY','INVITE','PASSWORD_RESET','CLAIM_ACCOUNT')),
  subject_hash bytea not null, code_hash bytea not null, attempts int not null default 0 check (attempts <= 5),
  expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
create index on bms.one_time_codes(subject_hash, purpose, created_at desc);

create table bms.fridge_units (
  fridge_unit_id varchar(50) not null, centre_id uuid not null references bms.centres,
  is_active boolean not null default true, slots int, primary key (centre_id, fridge_unit_id)
);

create table bms.donors (
  donor_id uuid primary key default gen_random_uuid(),
  donor_ref varchar(12) not null unique default bms.new_donor_ref() check (donor_ref ~ '^don_[0-9A-Z]{8}$'),
  user_id uuid unique references bms.users,          -- null until a walk-in claims the account
  id_type varchar(12) not null check (id_type in ('NATIONAL_ID','PASSPORT')),
  national_id_hash bytea not null unique,            -- HMAC-SHA256; dedup key. CR-02
  national_id_enc bytea not null,                    -- AES-256-GCM, key held by API only. CR-02
  first_name varchar(100) not null, last_name varchar(100) not null,
  date_of_birth date not null,
  sex bms.sex not null, blood_type bms.abo_rh,
  blood_type_confirmed boolean not null default false,
  phone_number varchar(15) not null unique check (phone_number ~ '^\+254[0-9]{9}$'),
  phone_verified_at timestamptz,
  email varchar(254) unique, email_unverified boolean not null default false,
  county varchar(50) not null, sub_county varchar(100), preferred_county varchar(50),
  language char(2) not null default 'en' check (language in ('en','sw')),
  questionnaire_json jsonb not null default '{"questionnaire_version":1,"completed":false}', -- CR-04
  questionnaire_flags text[] not null default '{}',
  consents jsonb not null default '{}',              -- processing, cross-border, notifications
  status bms.donor_status not null default 'ACTIVE',
  deferral_until date,
  medical_hold boolean not null default false,       -- CR-15; never shown to the donor
  created_at timestamptz not null default now(), created_by uuid not null default bms.ctx_user() references bms.users,
  updated_at timestamptz not null default now(), updated_by uuid not null default bms.ctx_user() references bms.users
);

-- ───────────── Drives ─────────────
create table bms.drive_events (
  event_id uuid primary key default gen_random_uuid(),
  event_kind varchar(12) not null default 'DRIVE' check (event_kind in ('DRIVE','CAMPAIGN','COMMUNITY')),
  event_name varchar(200) not null, description text, image_path text,
  event_date date not null, start_time time not null default '08:00', end_time time not null default '17:00',
  venue_name varchar(200) not null, venue_address text not null,
  venue_latitude decimal(9,6), venue_longitude decimal(9,6), county varchar(50) not null,
  nearest_centre_type bms.centre_type not null, nearest_centre_id uuid not null references bms.centres,
  blood_types_needed bms.abo_rh[] not null default '{}',
  target_bag_count int check (target_bag_count > 0),
  status bms.event_status not null default 'DRAFT',
  actual_bag_count int not null default 0, actual_donor_count int not null default 0,
  next_queue_number int not null default 1,
  collection_closed_at timestamptz, collection_closed_by uuid references bms.users,
  created_at timestamptz not null default now(), created_by uuid not null default bms.ctx_user() references bms.users,
  updated_at timestamptz not null default now(), check (end_time > start_time)
);
create table bms.drive_event_nurses (                -- replaces assigned_nurse_ids[]. CR-03
  event_id uuid not null references bms.drive_events, nurse_id uuid not null references bms.users,
  assigned_at timestamptz not null default now(), assigned_by uuid not null default bms.ctx_user() references bms.users,
  removed_at timestamptz, primary key (event_id, nurse_id)
);
create table bms.drive_slots (                       -- from donor Flow 2. CR-06
  slot_id uuid primary key default gen_random_uuid(), event_id uuid not null references bms.drive_events,
  starts_at timestamptz not null, ends_at timestamptz not null, capacity int not null check (capacity > 0),
  booked int not null default 0, closed boolean not null default false, unique (event_id, starts_at), check (ends_at > starts_at), check (booked between 0 and capacity)
);
create table bms.drive_waitlist (
  event_id uuid not null references bms.drive_events, donor_id uuid not null references bms.donors,
  joined_at timestamptz not null default now(), offered_at timestamptz, primary key (event_id, donor_id)
);
create table bms.saved_events (
  donor_id uuid not null references bms.donors, event_id uuid not null references bms.drive_events,
  saved_at timestamptz not null default now(), primary key (donor_id, event_id)
);

create table bms.donor_queue_entries (
  queue_entry_id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references bms.donors, event_id uuid not null references bms.drive_events,
  slot_id uuid references bms.drive_slots,
  source varchar(15) not null default 'PRE_REGISTERED' check (source in ('PRE_REGISTERED','WALK_IN')),
  queue_number int, arrived_at timestamptz,          -- both set at check-in. CR-05
  nurse_id uuid references bms.users, screening_started_at timestamptz,
  screening_status bms.queue_status not null default 'PENDING',
  deferral_reason varchar(500), deferral_until date,
  deferral_override_note varchar(500),
  cleared_at timestamptz, notified_at timestamptz, created_at timestamptz not null default now(),
  unique (event_id, donor_id), unique (event_id, queue_number),
  check ((queue_number is null) = (arrived_at is null)),
  check (screening_status in ('PENDING','NO_SHOW','WITHDRAWN') or arrived_at is not null),
  check (screening_status <> 'DEFERRED' or (deferral_reason is not null and deferral_until is not null))
);

-- The model's CHECKs (BP 90-180, weight >= 45...) would refuse to store the very readings that
-- justify a deferral. DB accepts any plausible reading; the clearance check carries the threshold. CR-08
create table bms.fitness_checks (
  check_id uuid primary key default gen_random_uuid(),
  queue_entry_id uuid not null unique references bms.donor_queue_entries on delete cascade,
  nurse_id uuid not null references bms.users,
  haemoglobin_g_dl decimal(4,1) check (haemoglobin_g_dl between 1 and 30), hb_not_measured_reason varchar(300),
  blood_pressure_sys int not null check (blood_pressure_sys between 40 and 300),
  blood_pressure_dia int not null check (blood_pressure_dia between 20 and 200),
  pulse_bpm int not null check (pulse_bpm between 20 and 250),
  weight_kg decimal(5,1) not null check (weight_kg between 20 and 350),
  onsite_blood_type bms.abo_rh, questionnaire_ok boolean not null,
  overall_outcome bms.screen_outcome not null, recorded_at timestamptz not null default now(),
  check ((haemoglobin_g_dl is null) = (hb_not_measured_reason is not null)),
  constraint cleared_requires_safe_readings check (overall_outcome = 'DEFERRED' or (
    haemoglobin_g_dl is not null and haemoglobin_g_dl >= 7.0 and weight_kg >= 45 and questionnaire_ok
    and blood_pressure_sys between 90 and 180 and blood_pressure_dia between 60 and 110 and pulse_bpm between 40 and 120))
);

-- ───────────── Bags and custody ─────────────
create table bms.drive_handovers (
  handover_id uuid primary key default gen_random_uuid(),
  event_id uuid not null references bms.drive_events, nurse_id uuid not null references bms.users,
  destination_type bms.centre_type not null, destination_id uuid not null references bms.centres,
  bag_count_logged int not null check (bag_count_logged > 0),
  handover_time timestamptz not null default now(), deposited_note text,
  supplements_id uuid references bms.drive_handovers,
  receipt_confirmed boolean not null default false, receipt_confirmed_at timestamptz,
  receipt_agent_id uuid references bms.users, bag_count_received int check (bag_count_received >= 0),
  discrepancy_flagged boolean not null default false, discrepancy_note text,
  created_at timestamptz not null default now(),
  check (not receipt_confirmed or (receipt_confirmed_at is not null and receipt_agent_id is not null and bag_count_received is not null)),
  check (not discrepancy_flagged or discrepancy_note is not null)
);

create table bms.blood_bags (
  bag_id varchar(30) primary key check (bag_id ~ '^[A-Z0-9=&-]{6,30}$'),
  donor_id uuid not null references bms.donors, queue_entry_id uuid not null references bms.donor_queue_entries,
  event_id uuid not null references bms.drive_events, nurse_id uuid not null references bms.users,
  blood_type bms.abo_rh,
  volume_ml int not null check (volume_ml between 50 and 700),          -- CR-09
  volume_confirmed boolean not null default false,
  low_volume boolean generated always as (volume_ml < 300) stored,
  collection_time timestamptz not null, component_type bms.component not null default 'WHOLE_BLOOD',
  expiry_date date not null,                                            -- set by trigger, never by a client
  status bms.bag_status not null default 'COLLECTED',
  status_updated_at timestamptz not null default now(), status_updated_by uuid not null default bms.ctx_user() references bms.users,
  handover_id uuid references bms.drive_handovers,
  custody_centre_id uuid references bms.centres,                        -- who holds it, or is about to. CR-10
  id_entry_method varchar(8) not null default 'SCANNED' check (id_entry_method in ('SCANNED','MANUAL')),
  onsite_tests jsonb not null default '[]',
  blood_type_mismatch boolean not null default false, mismatch_confirmed_by uuid references bms.users,
  condition_flag boolean not null default false, condition_note text, quarantine_resolution text,
  rejection_reason varchar(500), discard_reason varchar(500),
  discarded_at timestamptz, discarded_by uuid references bms.users,
  notes text, created_at timestamptz not null default now(),
  check (volume_ml between 300 and 500 or volume_confirmed),
  check (status not in ('CLEARED','IN_INVENTORY') or blood_type is not null),
  check (status <> 'REJECTED' or rejection_reason is not null),
  check (status <> 'DISCARDED' or (discarded_at is not null and discarded_by is not null))
);
create table bms.bag_id_counters (year int primary key, last_value int not null check (last_value <= 999999));

create table bms.drive_handover_bags (               -- replaces bag_ids[]. CR-03
  handover_id uuid not null references bms.drive_handovers, bag_id varchar(30) not null unique references bms.blood_bags,
  received boolean, primary key (handover_id, bag_id)
);
create table bms.srbtc_storage (
  storage_id uuid primary key default gen_random_uuid(),
  bag_id varchar(30) not null unique references bms.blood_bags, srbtc_centre_id uuid not null references bms.centres,
  fridge_unit_id varchar(50) not null, storage_slot varchar(20),
  temp_at_storage_c decimal(4,1) not null check (temp_at_storage_c between 0 and 10),   -- 2-6 ok, else amber. CR-11
  stored_at timestamptz not null default now(), stored_by uuid not null references bms.users,
  removed_at timestamptz, removed_by uuid references bms.users, created_at timestamptz not null default now(),
  foreign key (srbtc_centre_id, fridge_unit_id) references bms.fridge_units(centre_id, fridge_unit_id)
);
create table bms.transfer_requests (                 -- WF-5 step 4 needs it; absent from the model. CR-12
  request_id uuid primary key default gen_random_uuid(),
  rbtc_centre_id uuid not null references bms.centres, srbtc_centre_id uuid not null references bms.centres,
  lines jsonb not null, needed_by timestamptz, note text,
  status varchar(12) not null default 'OPEN' check (status in ('OPEN','PARTIAL','FULFILLED','CANCELLED')),
  requested_by uuid not null references bms.users, created_at timestamptz not null default now()
);
create table bms.srbtc_transfers (
  transfer_id uuid primary key default gen_random_uuid(), request_id uuid references bms.transfer_requests,
  srbtc_centre_id uuid not null references bms.centres, rbtc_centre_id uuid not null references bms.centres,
  bag_count_logged int not null check (bag_count_logged > 0), transfer_time timestamptz not null default now(),
  expected_arrival timestamptz, transfer_agent_id uuid not null references bms.users,
  receipt_confirmed boolean not null default false, receipt_confirmed_at timestamptz,
  rbtc_agent_id uuid references bms.users, bag_count_received int check (bag_count_received >= 0),
  discrepancy_flagged boolean not null default false, created_at timestamptz not null default now()
);
create table bms.srbtc_transfer_bags (
  transfer_id uuid not null references bms.srbtc_transfers, bag_id varchar(30) not null unique references bms.blood_bags,
  received boolean, primary key (transfer_id, bag_id)
);
create table bms.rbtc_receipts (
  receipt_id uuid primary key default gen_random_uuid(), source_type bms.receipt_source not null,
  handover_id uuid unique references bms.drive_handovers, transfer_id uuid unique references bms.srbtc_transfers,
  source_id uuid generated always as (coalesce(handover_id, transfer_id)) stored,        -- real FKs + contract field. CR-03
  rbtc_centre_id uuid not null references bms.centres, rbtc_agent_id uuid not null references bms.users,
  bag_count_expected int not null check (bag_count_expected > 0),
  bag_count_physical int not null check (bag_count_physical >= 0),                        -- 0 = total loss. CR-13
  discrepancy_flagged boolean not null default false, condition_ok boolean not null, condition_notes text,
  received_at timestamptz not null default now(), created_at timestamptz not null default now(),
  check ((source_type='DRIVE') = (handover_id is not null) and (source_type='SRBTC') = (transfer_id is not null)),
  check (condition_ok or condition_notes is not null)
);
create table bms.discrepancies (                     -- one work item per mismatch / unknown bag / offline conflict. CR-12
  discrepancy_id uuid primary key default gen_random_uuid(),
  kind varchar(20) not null check (kind in ('COUNT_MISMATCH','ID_MISMATCH','UNKNOWN_BAG','CONDITION','SYNC_CONFLICT','BLOOD_TYPE')),
  handover_id uuid references bms.drive_handovers, transfer_id uuid references bms.srbtc_transfers,
  bag_id varchar(30), missing_bag_ids text[] not null default '{}', unexpected_bag_ids text[] not null default '{}',
  payload jsonb not null default '{}', status varchar(14) not null default 'OPEN' check (status in ('OPEN','INVESTIGATING','RESOLVED')),
  resolution varchar(20) check (resolution in ('COUNT_CORRECTED','MARKED_LOST','RELEASED','DISCARDED','ACCEPTED','VOIDED')),
  justification text, raised_by uuid not null default bms.ctx_user() references bms.users, raised_at timestamptz not null default now(),
  resolved_by uuid references bms.users, resolved_at timestamptz,
  check (status <> 'RESOLVED' or (resolution is not null and length(justification) >= 20 and resolved_by is not null))
);

-- ───────────── Laboratory and inventory ─────────────
create table bms.test_catalogue (
  test_type bms.test_type primary key, full_name text not null, mandatory boolean not null default true, pass_means text not null
);
insert into bms.test_catalogue values
 ('HIV','HIV Antigen/Antibody (4th gen)',true,'Non-reactive'),('HEP_B','Hepatitis B Surface Antigen',true,'Non-reactive (HBsAg negative)'),
 ('HEP_C','Hepatitis C Antibody',true,'Non-reactive'),('SYPHILIS','Syphilis (RPR or TPHA)',true,'Non-reactive'),
 ('BLOOD_GROUP','ABO and Rhesus Blood Group',true,'Any definitive result'),('CROSSMATCH','Compatibility Crossmatch',true,'Compatible');

create table bms.lab_test_results (
  result_id uuid primary key default gen_random_uuid(), bag_id varchar(30) not null references bms.blood_bags,
  test_type bms.test_type not null references bms.test_catalogue, result bms.test_result not null,
  result_value varchar(100), lab_blood_type bms.abo_rh, test_method varchar(100),
  technician_id uuid not null references bms.users, recorded_at timestamptz not null default now(),
  signed_off boolean not null default false, signed_off_at timestamptz, signed_off_by uuid references bms.users,
  repeat_of_id uuid references bms.lab_test_results, supersedes_id uuid references bms.lab_test_results,
  version int not null default 1, is_current boolean not null default true, override_justification text,
  created_at timestamptz not null default now(),
  check (not signed_off or (result <> 'INCONCLUSIVE' and signed_off_at is not null and signed_off_by is not null)),
  check (not signed_off or signed_off_by = technician_id or length(override_justification) >= 20),
  check (supersedes_id is null or length(override_justification) >= 20),
  check (test_type <> 'BLOOD_GROUP' or result <> 'PASS' or lab_blood_type is not null)
);
create unique index one_current_result on bms.lab_test_results(bag_id, test_type) where is_current;

create table bms.blood_inventory (
  inventory_id uuid primary key default gen_random_uuid(), bag_id varchar(30) not null unique references bms.blood_bags,
  blood_type bms.abo_rh not null, component_type bms.component not null, volume_ml int not null,
  rbtc_centre_id uuid not null references bms.centres, expiry_date date not null,
  status bms.inventory_status not null default 'AVAILABLE', critical_expiry boolean not null default false,
  added_to_inventory_at timestamptz not null default now(), published_by uuid not null references bms.users,
  published_to_knbts boolean not null default false, knbts_sync_at timestamptz,
  withdrawn_reason text, disposed_at timestamptz, disposed_by uuid references bms.users,
  created_at timestamptz not null default now()
);

-- ───────────── Messaging, idempotency, jobs, governance ─────────────
create table bms.notification_templates (
  template_key varchar(60) not null, channel varchar(8) not null check (channel in ('SMS','EMAIL','IN_APP')),
  language char(2) not null, version int not null, subject text, body text not null,
  approved_by uuid references bms.users, approved_at timestamptz, is_active boolean not null default false,
  primary key (template_key, channel, language, version),
  -- a donor template can never name a disease or test, whoever edits it
  constraint no_clinical_terms check (template_key !~ '^donor\.' or body !~* '\y(hiv|aids|ukimwi|vvu|hep(atitis)?|homa ya ini|hbsag|hcv|syphilis|kaswende|reactive)\y')
);
create table bms.notifications (
  notification_id uuid primary key default gen_random_uuid(), dedupe_key text not null unique,
  recipient_user_id uuid references bms.users, recipient_donor_id uuid references bms.donors,
  channel varchar(8) not null check (channel in ('SMS','EMAIL','IN_APP')), template_key varchar(60) not null,
  params jsonb not null default '{}', link text,
  status varchar(10) not null default 'QUEUED' check (status in ('QUEUED','SENDING','SENT','DELIVERED','FAILED','HELD')),
  attempts int not null default 0, next_attempt_at timestamptz not null default now(),
  provider_id text, last_error text, sent_at timestamptz, read_at timestamptz,
  entity_type text, entity_id text, created_at timestamptz not null default now()
);
create index on bms.notifications(next_attempt_at) where status = 'QUEUED';
create index on bms.notifications(recipient_user_id, created_at desc) where channel = 'IN_APP';

create table bms.commands (                          -- makes every write safe to retry, online or offline
  idempotency_key uuid primary key, user_id uuid not null references bms.users, name text not null,
  request_hash bytea not null, client_time timestamptz, response_status int, response_body jsonb,
  created_at timestamptz not null default now()
);
create table bms.access_refusals (                   -- every 403, with who and where, never the body
  refusal_id bigint generated always as identity primary key, user_id uuid, role text, method text not null, route text not null, at timestamptz not null default now()
);
create table bms.job_runs (job text not null, run_key text not null, finished_at timestamptz not null default now(), primary key (job, run_key));
create table bms.settings (key text primary key, value jsonb not null, updated_by uuid references bms.users, updated_at timestamptz not null default now());

create table bms.data_requests (                     -- donor rights under the Data Protection Act
  request_id uuid primary key default gen_random_uuid(), donor_id uuid not null references bms.donors,
  kind varchar(12) not null check (kind in ('ERASURE','CORRECTION')), note varchar(500),
  status varchar(10) not null default 'OPEN' check (status in ('OPEN','DONE','DECLINED')), response varchar(500),
  created_at timestamptz not null default now(), handled_by uuid references bms.users, handled_at timestamptz
);
create table bms.api_keys (                          -- KNBTS systems, read-only
  key_id uuid primary key default gen_random_uuid(), name varchar(100) not null, key_hash bytea not null unique, hint varchar(12) not null,
  created_by uuid not null default bms.ctx_user() references bms.users, created_at timestamptz not null default now(),
  last_used_at timestamptz, revoked_at timestamptz
);

create table bms.audit_log (
  log_id uuid not null default gen_random_uuid(), entity_type varchar(50) not null, entity_id text not null,
  action bms.audit_action not null, user_id uuid not null, user_role varchar(50) not null,
  before_value jsonb, after_value jsonb not null, justification text,
  ip_address inet, session_id uuid, logged_at timestamptz not null default now(),
  primary key (log_id, logged_at)
) partition by range (logged_at);
create table bms.audit_log_default partition of bms.audit_log default;  -- a daily job adds real partitions ahead of time
create table bms.audit_seals (day date primary key, rows bigint not null, digest bytea not null, sealed_at timestamptz not null default now());

-- ───────────── Triggers: audit ─────────────
create function bms.tg_audit() returns trigger language plpgsql security definer set search_path = bms, pg_temp as $$
declare b jsonb; a jsonb := to_jsonb(new) - '{national_id_enc,national_id_hash,key_hash}'::text[]; act bms.audit_action; st text := tg_argv[1];
begin
  if tg_op='UPDATE' then
    b := to_jsonb(old) - '{national_id_enc,national_id_hash,key_hash}'::text[];
    if a = b then return null; end if;
    act := case when bms.ctx('audit_action') is not null then bms.ctx('audit_action')::bms.audit_action
                when (a->>'signed_off') is distinct from (b->>'signed_off') then 'SIGN_OFF'
                when st is not null and (a->>st) is distinct from (b->>st) then 'STATUS_CHANGE' else 'UPDATE' end;
  else act := case when bms.ctx('audit_action')='OVERRIDE' then 'OVERRIDE' else 'INSERT' end; end if;
  insert into bms.audit_log(entity_type,entity_id,action,user_id,user_role,before_value,after_value,justification,ip_address,session_id)
  values (tg_table_name, coalesce(a->>tg_argv[0], ''), act, bms.ctx_user(), bms.ctx_role(), b, a,
          bms.ctx('justification'), bms.ctx('ip')::inet, bms.ctx('session_id')::uuid);
  return null;
end $$;
do $$ declare r record; begin
  for r in select * from (values
    ('centres','centre_id',null),('users','user_id',null),('fridge_units','fridge_unit_id',null),('donors','donor_id','status'),
    ('drive_events','event_id','status'),('drive_event_nurses','event_id',null),('drive_slots','slot_id',null),
    ('donor_queue_entries','queue_entry_id','screening_status'),('fitness_checks','check_id',null),
    ('blood_bags','bag_id','status'),('drive_handovers','handover_id',null),('drive_handover_bags','bag_id',null),
    ('srbtc_storage','storage_id',null),('transfer_requests','request_id','status'),('srbtc_transfers','transfer_id',null),
    ('srbtc_transfer_bags','bag_id',null),('rbtc_receipts','receipt_id',null),('discrepancies','discrepancy_id','status'),
    ('lab_test_results','result_id',null),('blood_inventory','inventory_id','status'),('notification_templates','template_key',null),
    ('settings','key',null),('data_requests','request_id','status'),('api_keys','key_id',null)) v(t,pk,st) loop
    execute format('create trigger zz_audit after insert or update on bms.%I for each row execute function bms.tg_audit(%L%s)',
      r.t, r.pk, case when r.st is null then '' else ','||quote_literal(r.st) end);
  end loop; end $$;

create function bms.tg_forbid() returns trigger language plpgsql as $$
begin raise exception '% on % is not permitted', tg_op, tg_table_name using errcode='KB001'; end $$;
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='bms' and tablename not in
    ('audit_log_default','app_sessions','commands','saved_events','drive_waitlist','job_runs','one_time_codes') loop
    execute format('create trigger aa_no_delete before delete on bms.%I for each row execute function bms.tg_forbid()', t);
  end loop; end $$;
create trigger aa_append_only before update on bms.audit_log for each row execute function bms.tg_forbid();
create trigger aa_append_only before update on bms.fitness_checks for each row execute function bms.tg_forbid();

create function bms.tg_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); if tg_table_name='donors' then new.updated_by := bms.ctx_user(); end if; return new; end $$;
create trigger ab_touch before update on bms.donors for each row execute function bms.tg_touch();
create trigger ab_touch before update on bms.drive_events for each row execute function bms.tg_touch();
create trigger ab_touch before update on bms.users for each row execute function bms.tg_touch();
create trigger ab_touch before update on bms.centres for each row execute function bms.tg_touch();

create function bms.tg_donor_age() returns trigger language plpgsql as $$
begin if new.date_of_birth > (bms.today() - interval '16 years') then
  raise exception 'Donor must be at least 16' using errcode='KB010'; end if; return new; end $$;
create trigger ac_age before insert or update of date_of_birth on bms.donors for each row execute function bms.tg_donor_age();

-- ───────────── State machines, as data ─────────────
create table bms.bag_transitions (from_status bms.bag_status, to_status bms.bag_status, roles text[] not null, note text, primary key (from_status,to_status));
insert into bms.bag_transitions values
 ('COLLECTED','IN_TRANSIT','{NURSE,KBBF_ADMIN}','handover'),
 ('IN_TRANSIT','RECEIVED_SRBTC','{SRBTC,KBBF_ADMIN}','receipt'),
 ('IN_TRANSIT','RECEIVED_RBTC','{RBTC,KBBF_ADMIN}','receipt'),
 ('RECEIVED_SRBTC','IN_SRBTC_STORAGE','{SRBTC,KBBF_ADMIN}','storage'),
 ('IN_SRBTC_STORAGE','IN_TRANSIT_TO_RBTC','{SRBTC,KBBF_ADMIN}','transfer'),
 ('IN_TRANSIT_TO_RBTC','RECEIVED_RBTC','{RBTC,KBBF_ADMIN}','receipt'),
 ('RECEIVED_RBTC','IN_TESTING','{RBTC,KBBF_ADMIN}','assign'),
 ('RECEIVED_RBTC','QUARANTINED','{RBTC,KBBF_ADMIN}','condition'),
 ('QUARANTINED','RECEIVED_RBTC','{KBBF_ADMIN}','WF-6 step 2 release'),
 ('QUARANTINED','DISCARDED','{RBTC,KBBF_ADMIN}','disposal'),
 ('IN_TESTING','CLEARED','{SYSTEM}','all signed PASS'),('IN_TESTING','REJECTED','{SYSTEM}','any signed FAIL'),
 ('CLEARED','IN_INVENTORY','{SYSTEM}','auto'),('REJECTED','DISCARDED','{RBTC,KBBF_ADMIN}','disposal'),
 -- CR-10: required by WF-5/WF-6/A.2, missing from Table 20
 ('IN_TRANSIT','QUARANTINED','{SRBTC,RBTC,KBBF_ADMIN}','condition at receipt'),
 ('IN_TRANSIT_TO_RBTC','QUARANTINED','{RBTC,KBBF_ADMIN}','condition at receipt'),
 ('QUARANTINED','RECEIVED_SRBTC','{KBBF_ADMIN}','release at SRBTC, flag travels with bag'),
 ('IN_TRANSIT','DISCARDED','{KBBF_ADMIN}','lost in transit'),('IN_TRANSIT_TO_RBTC','DISCARDED','{KBBF_ADMIN}','lost in transit'),
 ('COLLECTED','DISCARDED','{SYSTEM}','expired'),('RECEIVED_SRBTC','DISCARDED','{SYSTEM}','expired'),
 ('IN_SRBTC_STORAGE','DISCARDED','{SYSTEM}','expired'),('RECEIVED_RBTC','DISCARDED','{SYSTEM}','expired'),
 ('IN_TESTING','DISCARDED','{SYSTEM}','expired'),
 ('IN_INVENTORY','REJECTED','{SYSTEM}','CR-14 recall after a result override');

create function bms.tg_bag_guard() returns trigger language plpgsql as $$
declare hold int; locked text[] := array['status','status_updated_at','status_updated_by','discarded_at','discarded_by','discard_reason',
    'low_volume'];  -- generated columns are still null inside a BEFORE trigger
begin
  if tg_op='INSERT' then
    if new.status <> 'COLLECTED' then raise exception 'A bag must start as COLLECTED' using errcode='KB002'; end if;
    if (select screening_status from bms.donor_queue_entries where queue_entry_id=new.queue_entry_id
        and donor_id=new.donor_id and event_id=new.event_id) is distinct from 'CLEARED'
       then raise exception 'Donor is not cleared for this event' using errcode='KB011'; end if;
    if (select status from bms.drive_events where event_id=new.event_id) <> 'ACTIVE' and not (bms.ctx_role()='KBBF_ADMIN'
        and (select status from bms.drive_events where event_id=new.event_id) = 'COMPLETE')          -- WF-4: admin corrects a closed drive
       then raise exception 'Collection for this drive is closed' using errcode='KB012'; end if;
    if new.collection_time > now() + interval '5 minutes' or
       (new.collection_time at time zone 'Africa/Nairobi')::date <> (select event_date from bms.drive_events where event_id=new.event_id)
       then raise exception 'Collection time is outside the drive date' using errcode='KB013'; end if;
    new.expiry_date := (new.collection_time at time zone 'Africa/Nairobi')::date + 35;
    return new;
  end if;
  if new.bag_id<>old.bag_id or new.donor_id<>old.donor_id or new.event_id<>old.event_id or new.queue_entry_id<>old.queue_entry_id
     or new.expiry_date<>old.expiry_date then raise exception 'Bag identity is immutable' using errcode='KB001'; end if;
  if new.status <> old.status then
    if not exists (select 1 from bms.bag_transitions t where t.from_status=old.status and t.to_status=new.status and bms.ctx_role()=any(t.roles))
      then raise exception 'Bag % cannot go from % to % as %', old.bag_id, old.status, new.status, bms.ctx_role() using errcode='KB002'; end if;
    if new.status in ('RECEIVED_SRBTC','RECEIVED_RBTC','IN_TESTING') then
      select count(*) into hold from bms.discrepancies d where d.status<>'RESOLVED' and d.kind in ('COUNT_MISMATCH','ID_MISMATCH')
        and (d.handover_id=old.handover_id or d.transfer_id in (select transfer_id from bms.srbtc_transfer_bags where bag_id=old.bag_id));
      if hold > 0 then raise exception 'Bag % is held by an open discrepancy', old.bag_id using errcode='KB003'; end if;
    end if;
    if new.status='IN_TESTING' and old.expiry_date < bms.today() then raise exception 'Bag has expired' using errcode='KB014'; end if;
    new.status_updated_at := now(); new.status_updated_by := bms.ctx_user();
  end if;
  if old.status in ('CLEARED','REJECTED','DISCARDED') and (to_jsonb(new) - locked) <> (to_jsonb(old) - locked)
    then raise exception 'Bag % is locked', old.bag_id using errcode='KB001'; end if;
  if old.status <> 'COLLECTED' and (new.volume_ml<>old.volume_ml or new.collection_time<>old.collection_time or new.nurse_id<>old.nurse_id)
    then raise exception 'Collection details are locked after handover' using errcode='KB001'; end if;
  return new;
end $$;
create trigger ba_guard before insert or update on bms.blood_bags for each row execute function bms.tg_bag_guard();

create function bms.tg_bag_collected() returns trigger language plpgsql as $$
begin
  update bms.drive_events set actual_bag_count = actual_bag_count+1,
    actual_donor_count = actual_donor_count + (case when exists (select 1 from bms.blood_bags where event_id=new.event_id
      and donor_id=new.donor_id and bag_id<>new.bag_id) then 0 else 1 end) where event_id=new.event_id;
  update bms.donor_queue_entries set screening_status='COLLECTED' where queue_entry_id=new.queue_entry_id;
  return null;
end $$;
create trigger ca_collected after insert on bms.blood_bags for each row execute function bms.tg_bag_collected();

create function bms.tg_queue_guard() returns trigger language plpgsql as $$
begin
  if new.screening_status <> old.screening_status and (old.screening_status, new.screening_status) not in (
    ('PENDING','IN_SCREENING'),('IN_SCREENING','CLEARED'),('IN_SCREENING','DEFERRED'),('CLEARED','COLLECTED'),
    ('IN_SCREENING','PENDING'),('CLEARED','DEFERRED'),('PENDING','NO_SHOW'),('PENDING','WITHDRAWN'),('WITHDRAWN','PENDING'))
  then raise exception 'Queue entry cannot go from % to %', old.screening_status, new.screening_status using errcode='KB002'; end if;
  if new.screening_status='CLEARED' and old.screening_status<>'CLEARED' and not exists
     (select 1 from bms.fitness_checks where queue_entry_id=new.queue_entry_id and overall_outcome='CLEARED')
  then raise exception 'No passing fitness check' using errcode='KB011'; end if;
  return new;
end $$;
create trigger ba_guard before update on bms.donor_queue_entries for each row execute function bms.tg_queue_guard();

create function bms.tg_event_guard() returns trigger language plpgsql as $$
declare ok text[] := array['actual_bag_count','actual_donor_count','updated_at','nearest_centre_id','nearest_centre_type'];
begin
  if new.status <> old.status then
    if (old.status,new.status) not in (('DRAFT','ACTIVE'),('DRAFT','CANCELLED'),('ACTIVE','COMPLETE'),('ACTIVE','CANCELLED'))
      then raise exception 'Drive cannot go from % to %', old.status, new.status using errcode='KB002'; end if;
    if new.status='ACTIVE' and new.event_kind='DRIVE' and not exists (select 1 from bms.drive_event_nurses where event_id=new.event_id and removed_at is null)
      then raise exception 'Assign at least one nurse first' using errcode='KB015'; end if;
    if new.status='CANCELLED' and old.actual_bag_count > 0
      then raise exception 'Bags exist; this drive cannot be cancelled' using errcode='KB016'; end if;
  elsif old.status in ('COMPLETE','CANCELLED') and (to_jsonb(new)-ok) <> (to_jsonb(old)-ok)
      then raise exception 'Drive is locked' using errcode='KB001'; end if;
  return new;
end $$;
create trigger ba_guard before update on bms.drive_events for each row execute function bms.tg_event_guard();

create function bms.tg_receipt_lock() returns trigger language plpgsql as $$
begin if old.receipt_confirmed then raise exception 'Record is locked after receipt' using errcode='KB001'; end if; return new; end $$;
create trigger ba_lock before update on bms.drive_handovers for each row execute function bms.tg_receipt_lock();
create trigger ba_lock before update on bms.srbtc_transfers for each row execute function bms.tg_receipt_lock();

-- ───────────── Laboratory rules ─────────────
create function bms.tg_lab_guard() returns trigger language plpgsql as $$
declare bag bms.blood_bags;
begin
  select * into bag from bms.blood_bags where bag_id=new.bag_id for update;
  if tg_op='INSERT' then
    if new.supersedes_id is null and bag.status <> 'IN_TESTING' then raise exception 'Bag is not in testing' using errcode='KB002'; end if;
    if new.supersedes_id is not null and bms.ctx_role() <> 'KBBF_ADMIN' then raise exception 'Supervisor override required' using errcode='KB004'; end if;
    if new.supersedes_id is not null and bag.status not in ('IN_TESTING','IN_INVENTORY') then raise exception 'Bag outcome is final' using errcode='KB001'; end if;
    if bag.expiry_date < bms.today() then raise exception 'Bag has expired' using errcode='KB014'; end if;
    if new.technician_id = bag.nurse_id then raise exception 'Collector cannot test the same bag' using errcode='KB005'; end if;
    update bms.lab_test_results set is_current=false where bag_id=new.bag_id and test_type=new.test_type and is_current
      and (result='INCONCLUSIVE' and result_id=new.repeat_of_id or result_id=new.supersedes_id);
  else
    if old.signed_off and (to_jsonb(new)-'is_current') <> (to_jsonb(old)-'is_current')
      then raise exception 'Signed result is locked' using errcode='KB001'; end if;
    if new.signed_off and not old.signed_off and new.signed_off_by <> new.technician_id and bms.ctx_role() <> 'KBBF_ADMIN'
      then raise exception 'Only the technician who entered this result may sign it off' using errcode='KB004'; end if;
  end if;
  return new;
end $$;
create trigger ba_guard before insert or update on bms.lab_test_results for each row execute function bms.tg_lab_guard();

create function bms.finalise_bag(p_bag varchar) returns void language plpgsql as $$
declare bag bms.blood_bags; need int; done int; fails text; bt bms.abo_rh; donor_bt bms.abo_rh; prev text := coalesce(bms.ctx('system'),'');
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
    select blood_type into donor_bt from bms.donors where donor_id=bag.donor_id;
    if bag.mismatch_confirmed_by is null and (bt is distinct from coalesce(bag.blood_type,bt) or bt is distinct from coalesce(donor_bt,bt)) then
      if not bag.blood_type_mismatch then
        update bms.blood_bags set blood_type_mismatch=true where bag_id=p_bag;
        insert into bms.discrepancies(kind,bag_id,payload) values ('BLOOD_TYPE',p_bag,jsonb_build_object('onsite',bag.blood_type,'donor',donor_bt,'lab',bt));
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
create function bms.tg_lab_finalise() returns trigger language plpgsql as $$
begin if new.signed_off and new.is_current then perform bms.finalise_bag(new.bag_id); end if; return null; end $$;
create trigger ca_finalise after insert or update of signed_off on bms.lab_test_results for each row execute function bms.tg_lab_finalise();

create function bms.next_bag_id() returns text language sql volatile as $$
  insert into bms.bag_id_counters values (extract(year from bms.today())::int, 1)
  on conflict (year) do update set last_value = bms.bag_id_counters.last_value+1
  returning 'KBB-'||year||'-'||lpad(last_value::text,6,'0') $$;

-- ───────────── Indexes (Data Model Table 21, plus custody and expiry lookups) ─────────────
create index on bms.blood_bags(donor_id,status); create index on bms.blood_bags(event_id,status);
create index on bms.blood_bags(blood_type,status); create index on bms.blood_bags(expiry_date);
create index on bms.blood_bags(custody_centre_id,status,expiry_date); create index on bms.blood_bags(handover_id);
create index on bms.donor_queue_entries(event_id,screening_status); create index on bms.donor_queue_entries(donor_id);
create index on bms.lab_test_results(bag_id,test_type); create index on bms.lab_test_results(bag_id,result,signed_off);
create index on bms.audit_log(entity_type,entity_id); create index on bms.audit_log(user_id,logged_at);
create index on bms.blood_inventory(blood_type,status,expiry_date);
create index on bms.drive_handovers(destination_id,receipt_confirmed); create index on bms.srbtc_transfers(rbtc_centre_id,receipt_confirmed);
create index on bms.drive_events(status,event_date); create index on bms.drive_event_nurses(nurse_id) where removed_at is null;
create index on bms.discrepancies(status,raised_at); create index on bms.app_sessions(user_id) where ended_at is null;

-- ───────────── Restricted read surfaces ─────────────
create view donor_api.my_profile with (security_barrier) as
  select donor_id, donor_ref, first_name, last_name, date_of_birth, sex, blood_type, blood_type_confirmed, phone_number, email,
         county, sub_county, preferred_county, language, (questionnaire_json->>'completed')::boolean questionnaire_completed,
         status, deferral_until, created_at
  from bms.donors where user_id = bms.ctx_user();
-- Donor wording only. Rejected and discarded look identical; quarantine is not revealed.
create view donor_api.my_donations with (security_barrier) as
  select b.collection_time, e.event_name, e.venue_name, b.volume_ml,
    case when b.status in ('CLEARED','IN_INVENTORY') then 'CLEARED_AND_IN_USE'
         when b.status in ('REJECTED','DISCARDED') then 'UNABLE_TO_BE_PROCESSED'
         when b.status in ('IN_TESTING','RECEIVED_RBTC') then 'IN_THE_LAB' else 'ON_ITS_WAY' end donor_status,
    case when b.status in ('CLEARED','IN_INVENTORY') then b.blood_type end blood_type
  from bms.blood_bags b join bms.donors d using(donor_id) join bms.drive_events e using(event_id) where d.user_id = bms.ctx_user();

create view knbts_api.inventory_summary as
  select i.blood_type, c.centre_id, c.name centre_name, c.county, i.status, count(*) units, sum(i.volume_ml) volume_ml,
         count(*) filter (where i.expiry_date <= bms.today()+3) expiring_within_3_days
  from bms.blood_inventory i join bms.centres c on c.centre_id=i.rbtc_centre_id group by 1,2,3,4,5;
create view knbts_api.drive_performance as
  select event_id, event_name, event_date, county, status, target_bag_count, actual_bag_count, actual_donor_count from bms.drive_events where event_kind='DRIVE' and status<>'DRAFT';
create view knbts_api.test_outcomes as
  select date_trunc('day', r.signed_off_at) as day, b.custody_centre_id centre_id, r.test_type, r.result, count(*) n
  from bms.lab_test_results r join bms.blood_bags b using(bag_id) where r.signed_off and r.is_current group by 1,2,3,4;

-- ───────────── Database roles (one connection string each) ─────────────
do $$ begin
  if not exists (select 1 from pg_roles where rolname='bms_staff') then create role bms_staff nologin; end if;
  if not exists (select 1 from pg_roles where rolname='bms_donor') then create role bms_donor nologin; end if;
  if not exists (select 1 from pg_roles where rolname='bms_knbts') then create role bms_knbts nologin; end if;
end $$;
revoke all on schema bms, donor_api, knbts_api from public;
grant usage on schema bms to bms_staff, bms_donor, bms_knbts;      -- for ctx helpers; table grants decide the rest
grant usage on schema donor_api to bms_donor; grant usage on schema knbts_api to bms_knbts, bms_staff;
grant select, insert, update on all tables in schema bms to bms_staff;
grant delete on bms.app_sessions, bms.commands, bms.one_time_codes, bms.saved_events, bms.drive_waitlist to bms_staff;
revoke insert, update, delete on bms.audit_log, bms.audit_log_default, bms.bag_transitions, bms.test_catalogue from bms_staff;
grant select on all tables in schema donor_api to bms_donor;
grant select on all tables in schema knbts_api to bms_knbts, bms_staff;

-- Row scope for staff: a second wall behind the API permission check
alter table bms.blood_bags enable row level security;
alter table bms.donor_queue_entries enable row level security;
create function bms.is_my_event(e uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.drive_event_nurses where event_id=e and nurse_id=bms.ctx_user() and removed_at is null) $$;
-- An SRBTC keeps sight of bags it stored: the matrix grants transfer history, and Postgres applies
-- USING to the new row too, so without this every dispatch (custody moves away) would be refused.
create function bms.was_stored_at(b varchar, c uuid) returns boolean language sql stable security definer set search_path=bms,pg_temp as
  $$ select exists (select 1 from bms.srbtc_storage where bag_id=b and srbtc_centre_id=c) $$;
create policy staff_scope on bms.blood_bags to bms_staff using (
  bms.ctx_role() in ('KBBF_ADMIN','SYSTEM') or (bms.ctx_role()='NURSE' and bms.is_my_event(event_id))
  or (bms.ctx_role() in ('SRBTC','RBTC') and (custody_centre_id = bms.ctx('centre_id')::uuid
      or bms.was_stored_at(bag_id, bms.ctx('centre_id')::uuid)))) with check (true);
create policy staff_scope on bms.donor_queue_entries to bms_staff using (
  bms.ctx_role() in ('KBBF_ADMIN','SYSTEM') or (bms.ctx_role()='NURSE' and bms.is_my_event(event_id))) with check (true);
