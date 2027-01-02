import { z } from 'zod';
import { BLOOD_TYPES, PHOTOS, ROLES } from './domain.js';
import { COUNTIES } from './counties.js';
import { PARTNER_TYPES } from './record.js';
import { inCounty } from './subcounties.js';
import { BAG_ID, EDUCATION, EMPLOYMENT, LAST_DONATED, QUESTIONS, cleanBagId, cleanPhone } from './rules.js';

const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().startsWith(d));
const zTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const zUuid = z.guid();
export const zBlood = z.enum(BLOOD_TYPES);
const zCounty = z.enum(COUNTIES);
export const zPhone = z.string().transform((s, ctx) => cleanPhone(s) ?? (ctx.addIssue({ code: 'custom', message: 'phone' }), z.NEVER));
export const zBag = z.string().transform(cleanBagId).pipe(z.string().regex(BAG_ID));
export const zReason = z.string().trim().min(20).max(500);
const zEmail = z.email().max(254).transform((e) => e.toLowerCase());
const zAnswer = z.enum(['yes', 'no', 'in_person', 'declined']);
const keys = <T extends object>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]), short = z.string().trim().max(100).optional();
/** The visit form. Every part may be missing here; the route checks that it is complete for this donor and this day (`formLeft`). */
export const zAnswers = z.object({ ...(Object.fromEntries(QUESTIONS.map((q) => [q, zAnswer.optional()])) as Record<(typeof QUESTIONS)[number], z.ZodOptional<typeof zAnswer>>), vaccination_note: z.string().trim().max(200).optional(), illness_note: z.string().trim().max(200).optional(),
  about: z.object({ last_donated: keys(LAST_DONATED).optional(), times: z.number().int().min(0).max(500).optional(), education: keys(EDUCATION).optional(), employment: keys(EMPLOYMENT).optional(), kin_name: short, kin_phone: short, kin_relation: short, kin_home: short }).optional(),
  agreed: z.object({ donate: z.literal(true), testing: z.literal(true), transfusion: z.literal(true), research: z.boolean(), photos: z.boolean() }).optional() });
const zId = z.object({ id_type: z.enum(['NATIONAL_ID', 'PASSPORT']), id_number: z.string().trim().toUpperCase() })
  .refine((v) => (v.id_type === 'NATIONAL_ID' ? /^\d{6,9}$/ : /^[A-Z0-9]{5,15}$/).test(v.id_number), { path: ['id_number'], message: 'id_number' });
const person = { first_name: text(100), last_name: text(100), date_of_birth: zDate, sex: z.enum(['M', 'F', 'O']), county: zCounty, sub_county: text(100).optional() };
/** A sub-county must be one of the county's own, so the totals by area can be trusted. */
const areaOk = (v: { county?: string; sub_county?: string }) => !v.sub_county || !v.county || inCounty(v.county, v.sub_county);

/** Who gets a message and which approved wording. A result or a clearance is not on the list and cannot be asked for. */
const campaign = { kind: z.enum(['donor.campaign_drive', 'donor.campaign_need']), channel: z.enum(['SMS', 'EMAIL']), event_id: zUuid.nullable().default(null),
  filters: z.object({ county: z.string().max(50).optional(), sub_county: z.string().max(100).optional(), attended: zUuid.optional(), blood_type: zBlood.optional(), quiet_months: z.number().int().min(1).max(60).optional() }).default({}) };
export const S = {
  login: z.object({ identifier: text(254), password: z.string().min(1).max(200) }),
  code: z.object({ code: text(20, 6) }),
  phone: z.object({ phone: zPhone }),
  phoneCode: z.object({ phone: zPhone, code: z.string().regex(/^\d{6}$/) }),
  /** With Google there is no phone code and no password: the number is typed here instead. */
  register: z.object({ ticket: z.string().optional(), google: z.boolean().default(false), phone: zPhone.optional(), ...person, id_type: z.enum(['NATIONAL_ID', 'PASSPORT']), id_number: z.string(), email: z.union([zEmail, z.literal('')]).optional(),
    language: z.enum(['en', 'sw']), answers: zAnswers.nullable(), password: z.string().min(1).max(200).optional(),
    consents: z.object({ processing: z.literal(true), abroad: z.literal(true), messages: z.boolean() }) })
    .refine(areaOk, { path: ['sub_county'] })
    .transform((v, ctx) => { const r = zId.safeParse(v); if (!r.success) { ctx.addIssue({ code: 'custom', path: ['id_number'], message: 'id_number' }); return z.NEVER; } return { ...v, id_number: r.data.id_number }; }),
  claim: z.object({ ticket: z.string(), date_of_birth: zDate, password: z.string().min(1).max(200) }),
  forgot: z.object({ identifier: text(254) }),
  reset: z.object({ identifier: text(254), code: text(10, 6), password: z.string().min(1).max(200) }),
  accept: z.object({ token: text(100), password: z.string().min(1).max(200) }),
  password: z.object({ password: z.string().min(1).max(200) }),
  changePassword: z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }),
  language: z.object({ language: z.enum(['en', 'sw']) }),
  empty: z.object({}).loose(),

  profile: z.object({ email: z.union([zEmail, z.literal('')]).optional(), county: zCounty.optional(), sub_county: z.string().max(100).optional(),
    preferred_county: z.union([zCounty, z.literal('')]).optional(), language: z.enum(['en', 'sw']).optional(), messages: z.boolean().optional() }).refine(areaOk, { path: ['sub_county'] }),
  answers: z.object({ answers: zAnswers }),
  book: z.object({ event_id: zUuid, slot_id: zUuid.nullable(), answers: zAnswers.nullable().default(null) }),
  arrive: z.object({ event_id: zUuid, answers: zAnswers.nullable().default(null) }),
  slot: z.object({ slot_id: zUuid }),
  onOff: z.object({ on: z.boolean() }),
  dataRequest: z.object({ kind: z.enum(['ERASURE', 'CORRECTION']), note: z.string().max(500).optional() }),

  checkIn: z.object({ queue_entry_id: zUuid, donor_ref: z.string().regex(/^don_[0-9A-Z]{8}$/).optional(), id_number: z.string().trim().toUpperCase().max(20).optional() })
    .refine((v) => v.donor_ref || v.id_number),
  walkIn: z.object({ queue_entry_id: zUuid, donor_id: zUuid, ...person, id_type: z.enum(['NATIONAL_ID', 'PASSPORT']), id_number: z.string(), phone: zPhone, language: z.enum(['en', 'sw']).default('en'),
    answers: zAnswers, consent_spoken: z.literal(true) })
    .refine(areaOk, { path: ['sub_county'] })
    .transform((v, ctx) => { const r = zId.safeParse(v); if (!r.success) { ctx.addIssue({ code: 'custom', path: ['id_number'], message: 'id_number' }); return z.NEVER; } return { ...v, id_number: r.data.id_number }; }),
  start: z.object({ acknowledge_note: z.string().trim().min(3).max(500).optional() }),
  outcome: z.object({
    outcome: z.enum(['CLEARED', 'DEFERRED']), questionnaire_ok: z.boolean(), hb: z.number().min(1).max(30).nullable(), hb_not_measured_reason: text(300).optional(),
    sys: z.number().int().min(40).max(300), dia: z.number().int().min(20).max(200), pulse: z.number().int().min(20).max(250), weight: z.number().min(20).max(350),
    reason: text(500).optional(), until: zDate.optional() })
    .refine((v) => (v.hb === null) === !!v.hb_not_measured_reason, { path: ['hb'] })
    .refine((v) => v.outcome === 'CLEARED' || (v.reason && v.until), { path: ['reason'] }),
  reverse: z.object({ reason: text(500, 3), until: zDate }),
  /** A phone that still holds older unsent work may send a blood type. It is dropped here: a type comes only from the laboratory (D36). */
  bag: z.object({ bag_id: zBag, queue_entry_id: zUuid, volume_ml: z.number().int().min(50).max(700), volume_confirmed: z.boolean().default(false), collection_time: z.iso.datetime(),
    entry_method: z.enum(['SCANNED', 'MANUAL']), notes: z.string().max(500).optional(),
    onsite_tests: z.array(z.object({ name: text(60), result: z.enum(['Non-reactive', 'Reactive', 'Not clear']) })).max(6).default([]) }),
  bagEdit: z.object({ volume_ml: z.number().int().min(50).max(700), volume_confirmed: z.boolean().default(false), notes: z.string().max(500).optional() }),
  /** With a handover number the bags go to the drive's destination in the same step. */
  close: z.object({ bags: z.number().int().min(0), handover_id: zUuid.optional(), deposited_note: z.string().max(500).optional() }),
  handover: z.object({ handover_id: zUuid, destination_id: zUuid, bag_ids: z.array(zBag).min(1).max(500), deposited_note: z.string().max(500).optional() }),

  receipt: z.object({ bag_ids: z.array(zBag).max(500), conditions: z.array(z.object({ bag_id: zBag, note: text(500, 3) })).default([]), report: z.boolean().default(false), note: z.string().max(500).optional() }),
  storage: z.object({ bag_ids: z.array(zBag).min(1).max(200), fridge_unit_id: text(50), storage_slot: z.string().max(20).optional(), temperature: z.number().min(-40).max(60), confirm_warning: z.boolean().default(false) }),
  /** Tubes are named by the number of their bag (D38), so a list of bag numbers is a list of tubes. */
  samples: z.object({ delivery_id: zUuid, rbtc_centre_id: zUuid, bag_ids: z.array(zBag).min(1).max(500), confirm_skip: z.boolean().default(false) }),
  sampleReceipt: z.object({ good: z.array(zBag).max(500), unfit: z.array(z.object({ bag_id: zBag, note: text(500, 3) })).max(500).default([]), missing: z.array(zBag).max(500).default([]), extra: z.array(zBag).max(50).default([]) }),
  driveLink: z.union([z.object({ phone: zPhone, language: z.enum(['en', 'sw']).default('en') }), z.object({ email: zEmail, language: z.enum(['en', 'sw']).default('en') })]),
  bagIds: z.object({ bag_ids: z.array(zBag).min(1).max(200) }),
  result: z.object({ test_type: z.enum(['HIV', 'HEP_B', 'HEP_C', 'SYPHILIS', 'BLOOD_GROUP', 'CROSSMATCH']), result: z.enum(['PASS', 'FAIL', 'INCONCLUSIVE']),
    result_value: z.string().max(100).optional(), lab_blood_type: zBlood.nullable().optional(), test_method: z.string().max(100).optional(), repeat_of_id: zUuid.optional() })
    .refine((v) => v.test_type !== 'BLOOD_GROUP' || v.result !== 'PASS' || v.lab_blood_type, { path: ['lab_blood_type'] }),
  resultBatch: z.object({ test_type: z.enum(['HIV', 'HEP_B', 'HEP_C', 'SYPHILIS', 'BLOOD_GROUP', 'CROSSMATCH']), test_method: z.string().max(100).optional(),
    rows: z.array(z.object({ bag_id: zBag, result: z.enum(['PASS', 'FAIL', 'INCONCLUSIVE']), lab_blood_type: zBlood.nullable().optional(), repeat_of_id: zUuid.optional() })).min(1).max(100) })
    .refine((v) => v.test_type !== 'BLOOD_GROUP' || v.rows.every((r) => r.result !== 'PASS' || r.lab_blood_type), { path: ['lab_blood_type'] }),
  label: z.object({ bag_id: zBag, blood_type: zBlood }),
  sign: z.object({ result_ids: z.array(zUuid).min(1).max(12) }),
  signMany: z.object({ bags: z.array(z.object({ bag_id: zBag, result_ids: z.array(zUuid).min(1).max(12) })).min(1).max(100) }),
  campaign: z.object(campaign),
  campaignSend: z.object({ ...campaign, campaign_id: zUuid, people: z.number().int().min(1) }),
  reaction: z.object({ reaction_id: zUuid, bag_id: zBag, what: text(500, 3), care: text(500, 3) }),
  note: z.object({ note: text(500, 3) }),

  drive: z.object({ event_name: text(200, 3), event_kind: z.enum(['DRIVE', 'CAMPAIGN', 'COMMUNITY']).default('DRIVE'), description: z.string().max(2000).optional(), image: z.enum(PHOTOS).default('community'),
    event_date: zDate, start_time: zTime, end_time: zTime, venue_name: text(200), venue_address: text(500), county: zCounty, sub_county: z.union([text(100), z.literal('')]).optional(),
    latitude: z.number().min(-5.5).max(5.6).nullable().optional(), longitude: z.number().min(33).max(42.5).nullable().optional(), centre_id: zUuid,
    blood_types_needed: z.array(zBlood).default([]), target_bag_count: z.number().int().min(1).max(5000).nullable().optional(),
    slot_minutes: z.number().int().min(10).max(240), slot_capacity: z.number().int().min(1).max(500), nurse_ids: z.array(zUuid).max(60).default([]), phlebotomist_ids: z.array(zUuid).max(60).default([]) })
    .refine(areaOk, { path: ['sub_county'] })
    .refine((v) => v.end_time > v.start_time, { path: ['end_time'] }),
  reschedule: z.object({ event_date: zDate, start_time: zTime, end_time: zTime, reason: text(300, 3) }).refine((v) => v.end_time > v.start_time, { path: ['end_time'] }),
  cancel: z.object({ reason: text(300, 3) }),
  nurses: z.object({ nurse_ids: z.array(zUuid).min(1).max(60), phlebotomist_ids: z.array(zUuid).min(1).max(60) }),
  destination: z.object({ centre_id: zUuid, justification: zReason }),

  justify: z.object({ justification: zReason }),
  resolve: z.object({ resolution: z.enum(['COUNT_CORRECTED', 'MARKED_LOST', 'RELEASED', 'DISCARDED', 'ACCEPTED', 'VOIDED']), justification: zReason, bag_id: zBag.optional() }),
  overrideResult: z.object({ mode: z.enum(['SIGN', 'REPLACE']), result: z.enum(['PASS', 'FAIL']).optional(), lab_blood_type: zBlood.nullable().optional(), justification: zReason }),
  overrideQueue: z.object({ until: zDate, justification: zReason }),
  donorStatus: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), justification: zReason }),
  releaseHold: z.object({ justification: zReason }),
  invite: z.object({ full_name: text(200, 2), email: zEmail, phone: z.union([zPhone, z.literal('')]).optional(), role: z.enum(ROLES).exclude(['DONOR']), centre_id: zUuid.nullable().optional() })
    .refine((v) => !['SRBTC', 'RBTC'].includes(v.role) || v.centre_id, { path: ['centre_id'] }),
  staffRole: z.object({ role: z.enum(ROLES).exclude(['DONOR']), centre_id: zUuid.nullable().optional() }).refine((v) => !['SRBTC', 'RBTC'].includes(v.role) || v.centre_id, { path: ['centre_id'] }),
  active: z.object({ is_active: z.boolean() }),
  centre: z.object({ centre_type: z.enum(['SRBTC', 'RBTC']), name: text(200, 3), county: zCounty, address: text(500), latitude: z.number().min(-5.5).max(5.6).nullable().optional(),
    longitude: z.number().min(33).max(42.5).nullable().optional(), phone: z.union([zPhone, z.literal('')]).optional(), hours: z.string().max(100).optional(), parent_rbtc_id: zUuid.nullable().optional(), is_active: z.boolean().default(true) }),
  fridge: z.object({ fridge_unit_id: text(50, 2), slots: z.number().int().min(1).max(5000).nullable().optional(), is_active: z.boolean().default(true) }),
  centresCsv: z.object({ csv: z.string().min(10).max(200_000) }),
  clinical: z.object({ hb_min_f: z.number().min(7).max(20), hb_min_m: z.number().min(7).max(20), hb_min_other: z.number().min(7).max(20), weight_min: z.number().min(45).max(100),
    bp_sys_min: z.number().min(90).max(180), bp_sys_max: z.number().min(90).max(180), bp_dia_min: z.number().min(60).max(110), bp_dia_max: z.number().min(60).max(110),
    pulse_min: z.number().min(40).max(120), pulse_max: z.number().min(40).max(120), interval_months_m: z.number().int().min(2).max(12), interval_months_f: z.number().int().min(2).max(12),
    interval_months_other: z.number().int().min(2).max(12), age_max_first: z.number().int().min(50).max(100), near_expiry_days: z.number().int().min(1).max(14), approved_by_medical_advisor: z.string().max(200).nullable() }),
  display: z.object({ national_service: text(100), health_line: text(30), support_phone: text(30), support_email: zEmail, alert_strip: z.string().max(140).nullable(),
    whatsapp_url: z.string().trim().max(200).regex(/^https:\/\/(www\.)?(whatsapp\.com|chat\.whatsapp\.com|wa\.me)\/\S+$/).nullable().default(null),
    baseline: z.object({ donors: z.number().int().min(0), drives: z.number().int().min(0), locations: z.number().int().min(0) }) }),
  record: z.object({ drives: z.array(z.object({ source_ref: text(40), event_name: text(300), event_date: zDate, venue: z.string().max(200).nullable(), team: z.string().max(120).nullable(), county: zCounty, sub_county: z.string().max(100).nullable(), partner: z.string().max(200).nullable(), partner_type: z.enum(PARTNER_TYPES), units: z.number().int().min(0).max(20000), cost_kes: z.number().int().min(0).max(100_000_000).nullable() }).refine((d) => !d.sub_county || areaOk({ county: d.county, sub_county: d.sub_county }), { path: ['sub_county'] })).max(1000).refine((l) => new Set(l.map((d) => d.source_ref)).size === l.length, 'repeated'), model: z.object({ fixed: z.number().int().positive(), per_unit: z.number().int().positive() }).nullable() }).refine((v) => v.drives.length > 0 || v.model),
  record_place: z.object({ county: zCounty, sub_county: z.string().max(100).nullable() }).refine((d) => !d.sub_county || areaOk({ county: d.county, sub_county: d.sub_county }), { path: ['sub_county'] }),
  statistics: z.object({ from: zDate, to: zDate, county: zCounty.optional() }).refine((v) => v.to >= v.from && Date.parse(v.to) - Date.parse(v.from) < 400 * 864e5, { path: ['to'] }),
  planning: z.object({ weekly_units: z.record(zBlood, z.number().min(0).max(100000)) }),
  template: z.object({ body: text(480, 10) }),
  mkenyaApprove: z.object({ lines: z.array(z.object({ id: text(40), en: text(240, 3), sheng: text(240, 3) })).min(1).max(200) }), mkenyaStop: z.object({ ids: z.array(text(40)).min(1).max(200) }),
  apiKey: z.object({ name: text(100, 3) }),
  closeRequest: z.object({ status: z.enum(['DONE', 'DECLINED']), response: text(500, 3) }),
} as const;
