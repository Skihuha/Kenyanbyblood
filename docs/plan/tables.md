# Every table in the database

Schema `bms`, 41 tables. People never touch it directly: the app reads through the views at the end, and each role sees only its own rows.

| Group | Table | Holds |
|---|---|---|
| **People** | `users` | Every account and its role |
| | `donors` | Donor details; ID numbers are encrypted |
| | `user_credentials` | Password hashes |
| | `user_identities` | Connected Google accounts *(new)* |
| | `app_sessions` | Who is signed in, on which device |
| | `one_time_codes` | Codes by SMS or email, and invitations |
| | `login_attempts` | Sign-in attempts, for locking |
| **Blood drives** | `drive_events` | Each drive: place, sub-county, target, destination |
| | `drive_event_nurses` | The team: nurses and phlebotomists, and when they joined |
| | `drive_slots` | Arrival times and places |
| | `drive_waitlist` | People waiting for a place |
| | `saved_events` | Drives a donor saved |
| | `donor_queue_entries` | Each visit: pre-registered or at the drive, health answers, queue number |
| | `fitness_checks` | What the nurse measured and decided |
| **Blood** | `blood_bags` | Every bag: donor, phlebotomist, volume, type, where it is |
| | `bag_transitions` | The only steps a bag may take |
| | `bag_id_counters` | Bag numbering |
| | `drive_handovers` | Deliveries from a drive to a centre |
| | `drive_handover_bags` | The bags in each delivery |
| **Centres** | `centres` | SRBTC and RBTC centres |
| | `fridge_units` | Their fridges |
| | `srbtc_storage` | Which bag is in which fridge |
| | `sample_deliveries` | Sample tubes from an SRBTC to an RBTC |
| | `sample_delivery_bags` | Each bag whose tubes are in the box: good, unfit or missing |
| | `donor_reactions` | Donors who felt unwell after giving |
| | `campaigns` | Messages to many donors: who was chosen, by whom, how many |
| | `srbtc_transfers` | Whole bags sent in the past. No longer used |
| | `srbtc_transfer_bags` | The bags in each |
| | `transfer_requests` | Blood a laboratory asked for. No longer used |
| | `rbtc_receipts` | Bags received by a laboratory |
| **Laboratory** | `test_catalogue` | The six tests |
| | `lab_test_results` | Results and signatures |
| | `blood_inventory` | Safe stock |
| **Control** | `discrepancies` | Missing, extra or damaged bags |
| | `data_requests` | Donors asking about their data |
| | `settings` | Screening rules, site details, WhatsApp link |
| | `notifications` | Every message, including donor cards |
| | `notification_templates` | The wording of messages |
| | `audit_log` | Who did what and when; cannot be changed |
| | `audit_seals` | Proof that the audit log was not altered |
| | `access_refusals` | Attempts to open something not allowed |
| | `api_keys` | Keys for KNBTS systems |
| | `commands` | Stops one press being saved twice |
| | `job_runs` | Automatic jobs |

`kbbf_meta.migrations` records which database changes have run. `kbbf_history.fresh_starts` appears after starting fresh.

The record of drives held before this system is in `past_drives`: one row for each drive, uploaded by KBBF, with its place, host, units and cost. `knbts_api.drive_record` gives it to the dashboards and leaves the cost out for everyone but KBBF.

Views: `donor_api` (10, a donor's own data and public pages), `knbts_api` (10 and the `statistics` function, totals without names), and two in `bms` that show staff only the part of a donor or a bag they need.
