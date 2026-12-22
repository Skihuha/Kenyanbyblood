-- Starting settings and message wording. English donor wording is from the Workflow Specification, word for word.
select set_config('app.system','on',true);
insert into bms.settings(key,value) values
 ('clinical','{"hb_min_f":12.5,"hb_min_m":13.0,"hb_min_other":13.0,"weight_min":50,"bp_sys_min":90,"bp_sys_max":180,"bp_dia_min":60,"bp_dia_max":110,"pulse_min":40,"pulse_max":120,"interval_months_m":3,"interval_months_f":4,"interval_months_other":4,"age_max_first":65,"near_expiry_days":3,"approved_by_medical_advisor":null}'),
 ('display','{"national_service":"KNBTS","health_line":"+254 797 005 402","support_phone":"+254 797 005 402","support_email":"info@iamkenyanbyblood.org","alert_strip":null,"baseline":{"donors":5300,"drives":45,"locations":15}}'),
 ('planning','{"weekly_units":{"A+":20,"A-":2,"B+":18,"B-":2,"AB+":4,"AB-":1,"O+":40,"O-":3}}'),
 ('messages','{"daily_sms_cap":2000}');

insert into bms.notification_templates(template_key,channel,language,version,subject,body,is_active) values
 ('donor.registered','SMS','en',1,null,'Welcome {first_name}! Your KBBF donor number is {donor_ref}. See your donor card: {link}. Book a blood drive near you and help save lives.',true),
 ('donor.booked','SMS','en',1,null,'{first_name}, you are booked for {event_name} on {date} {time} at {venue}. Please bring your national ID.',true),
 ('donor.reminder','SMS','en',1,null,'Reminder: {event_name} is tomorrow, {date} {time} at {venue}. Eat well, drink water and bring your national ID. Thank you, {first_name}.',true),
 ('donor.cleared_to_donate','SMS','en',1,null,'You have been cleared to donate today. Thank you, {first_name}!',true),
 ('donor.deferred','SMS','en',1,null,'Thank you for attending today, {first_name}. Our nurse has recommended you take a short rest before your next donation. Your earliest eligible date is {date}.',true),
 ('donor.unit_cleared','SMS','en',1,null,'Great news, {first_name}! Your blood donation from {event_name} on {date} has been cleared and added to Kenya''s blood supply. Thank you for saving lives.',true),
 ('donor.unit_unusable','SMS','en',1,null,'Dear {first_name}, thank you for your donation at {event_name}. Our laboratory has identified that your donation is unable to be used at this time. Please contact us at {health_line} for confidential support and guidance.',false),
 ('donor.drive_changed','SMS','en',1,null,'{first_name}, {event_name} has changed: {change}. See your booking: {link}. Questions? Call {support_phone}.',true),
 ('donor.place_free','SMS','en',1,null,'{first_name}, a place has opened at {event_name} on {date}. Book soon: {link}',true),
 ('donor.eligible_again','SMS','en',1,null,'{first_name}, you can donate blood again from today. Find a drive near you: {link}',true),
 ('donor.registered','SMS','sw',1,null,'Karibu {first_name}! Nambari yako ya mchangiaji wa KBBF ni {donor_ref}. Tazama kadi yako: {link}. Weka nafasi ya kuchangia damu karibu nawe na usaidie kuokoa maisha.',false),
 ('donor.booked','SMS','sw',1,null,'{first_name}, umeweka nafasi katika {event_name} tarehe {date} {time}, {venue}. Tafadhali beba kitambulisho chako.',false),
 ('donor.reminder','SMS','sw',1,null,'Kumbusho: {event_name} ni kesho, {date} {time}, {venue}. Kula vizuri, kunywa maji na ubebe kitambulisho. Asante, {first_name}.',false),
 ('donor.cleared_to_donate','SMS','sw',1,null,'Umeruhusiwa kuchangia damu leo. Asante, {first_name}!',false),
 ('donor.deferred','SMS','sw',1,null,'Asante kwa kuja leo, {first_name}. Muuguzi wetu amependekeza upumzike kwa muda kabla ya kuchangia tena. Unaweza kuchangia kuanzia {date}.',false),
 ('donor.unit_cleared','SMS','sw',1,null,'Habari njema, {first_name}! Damu uliyochangia katika {event_name} tarehe {date} imeidhinishwa na kuongezwa kwenye hazina ya damu ya Kenya. Asante kwa kuokoa maisha.',false),
 ('donor.unit_unusable','SMS','sw',1,null,'Mpendwa {first_name}, asante kwa kuchangia damu katika {event_name}. Maabara yetu imebaini kuwa damu yako haiwezi kutumika kwa sasa. Tafadhali wasiliana nasi kwa {health_line} kwa msaada na ushauri wa siri.',false),
 ('donor.drive_changed','SMS','sw',1,null,'{first_name}, {event_name} imebadilika: {change}. Tazama nafasi yako: {link}. Maswali? Piga {support_phone}.',false),
 ('donor.place_free','SMS','sw',1,null,'{first_name}, nafasi imepatikana katika {event_name} tarehe {date}. Weka nafasi mapema: {link}',false),
 ('donor.eligible_again','SMS','sw',1,null,'{first_name}, unaweza kuchangia damu tena kuanzia leo. Tafuta kampeni karibu nawe: {link}',false);
select set_config('app.system','',true);
