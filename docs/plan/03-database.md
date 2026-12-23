# 03 Database

The migrations in `db/migrations` are the source of truth; `schema.sql` here is the original draft. They run on PostgreSQL 17 and pass the checks in `db/tests` as the restricted roles.

```bash
npm run test:db
```

> **23 December 2026:** migrations 0005 and 0006 add `user_identities` (Google), the phlebotomist role, sub-counties, team joining, health answers per visit, the donor card message and `knbts_api.statistics`. The full list of tables is in [tables.md](tables.md).

## Layout
| Schema | Holds | Who can reach it |
|---|---|---|
| `bms` | All tables, rules, audit | `bms_staff` (API). Not exposed by Supabase's automatic API. |
| `donor_api` | Donor profile and donation views, donor write functions | `bms_donor` |
| `knbts_api` | National totals only, no people | `bms_knbts`, `bms_staff` |
| `public` | Empty. Supabase's automatic API is switched off. | nobody |

One login switches to the right role at the start of each transaction.

**Donor writes.** `bms_donor` has no table rights. It calls a short list of `SECURITY DEFINER` functions in `donor_api`: `register`, `submit_questionnaire`, `update_contact`, `pre_register`, `withdraw`, `save_event`, `join_waitlist`. Each acts only on the signed-in donor. Phase 2 writes and tests them.

## Tables
| Group | Tables |
|---|---|
| People and places | `users`, `donors`, `centres`, `fridge_units`, `app_sessions`, `login_attempts`, `one_time_codes` |
| Drives | `drive_events`, `drive_event_nurses`, `drive_slots`, `drive_waitlist`, `saved_events`, `donor_queue_entries`, `fitness_checks` |
| Custody | `blood_bags`, `bag_transitions`, `bag_id_counters`, `drive_handovers`, `drive_handover_bags`, `srbtc_storage`, `transfer_requests`, `srbtc_transfers`, `srbtc_transfer_bags`, `rbtc_receipts`, `discrepancies` |
| Lab and stock | `test_catalogue`, `lab_test_results`, `blood_inventory` |
| System | `audit_log`, `commands`, `notifications`, `notification_templates`, `settings`, `job_runs` |

## Life of a bag
```
COLLECTED ─▶ IN_TRANSIT ─┬▶ RECEIVED_SRBTC ─▶ IN_SRBTC_STORAGE ─▶ IN_TRANSIT_TO_RBTC ─┐
                         └────────────────────────────▶ RECEIVED_RBTC ◀──────────────┘
                                                             │
                                                        IN_TESTING ─┬▶ CLEARED ─▶ IN_INVENTORY
                                                                    └▶ REJECTED ─▶ DISCARDED
Any receipt ─▶ QUARANTINED ─▶ back to RECEIVED_* (admin) or DISCARDED
Expired before clearance ─▶ DISCARDED (system)     Lost in transit ─▶ DISCARDED (admin)
IN_INVENTORY ─▶ REJECTED (system, only after a result override; the stock unit becomes WITHDRAWN)
```
Allowed moves and the roles that may make them are rows in `bag_transitions`. Application roles cannot edit that table.

## What the database itself guarantees
| Rule | Mechanism |
|---|---|
| A bag needs all mandatory tests signed PASS to clear; no person can set it | `finalise_bag`, transition roles |
| Lab-confirmed blood type before clearing; mismatch waits for a supervisor | `finalise_bag`, `discrepancies` |
| Only the technician who entered a result signs it; an override needs admin and 20+ characters | `tg_lab_guard`, checks |
| An inconclusive result cannot be signed | check |
| The person who collected a bag cannot test it | `tg_lab_guard` |
| Open discrepancy holds the whole consignment | `tg_bag_guard` |
| No bag without a cleared donor at an active drive, on the drive's date in Nairobi | `tg_bag_guard` |
| Expiry is always collection date + 35 days | `tg_bag_guard` |
| Unique bag ID | primary key |
| One queue entry per donor per drive | unique key |
| No clearance with critical haemoglobin, weight or out-of-range vitals | check on `fitness_checks` |
| Signed, received and final records are locked | guard triggers |
| Audit entry for every insert and update, append-only | `tg_audit`, `tg_forbid`, grants |
| No hard deletes | `tg_forbid` |
| Donor templates cannot contain a disease or test name | check, English and Swahili |
| Nurses see only their drives; centres only bags they hold or stored | row-level security |

Row-level security in `schema.sql` covers bags and queue entries. Phase 2 extends it to fitness checks, handovers, storage, transfers, receipts and lab results using the same two rules, and hides `donors` contact and identity columns from every role but admin through column grants and a `staff_donor_card` view.

## Known limits to design around
- `set_config` context is trusted. Only the API holds the connection string, and it always uses `SET LOCAL` inside a transaction so nothing leaks through the pooler.
- Audit snapshots contain health data. Only admin reads them, through an audited query.
- `blood_bags.status_updated_by` shows the System user for automatic moves; the technician is on the sign-off entry.

## Scheduled jobs (worker, Africa/Nairobi)
Each run records a key in `job_runs`, so a restart never repeats it.

| Job | When | Does |
|---|---|---|
| `send-notifications` | continuous | Sends queued messages. Three retries at about 1, 4 and 10 minutes, then alerts admin |
| `release-screening` | every minute | Returns a donor to the queue after 10 idle minutes, same position |
| `expire-bags` | hourly | Discards expired bags not yet cleared, marks expired inventory, alerts |
| `near-expiry-digest` | 07:00 | Bags within 3 days of expiry, to centres and admin |
| `unsigned-results` | hourly | Results unsigned for 24 h → admin |
| `disposal-overdue` | hourly | Rejected bags not disposed after 48 h → admin |
| `drive-reminders` | every 15 minutes | Reminder 24 h before the donor's slot |
| `close-no-shows` | on drive completion | Pending entries become NO_SHOW |
| `eligible-again` | 09:00 | Tells opted-in donors they can give again |
| `knbts-sync` | every 15 minutes | Off until D10. Unsynced units stay visible to admin |
| `audit-partitions` | weekly | Creates partitions three months ahead |
| `audit-seal` | 00:30 | Hash of yesterday's audit rows to locked storage, so tampering shows |
| `backup` | 02:00 | Encrypted dump, checksum, 90-day retention |
| `purge` | 03:00 | Command responses after 30 days, codes after 7, ended sessions after 1 year |

## Seed data
Fake only: 6 regional centres (Nairobi, Mombasa, Kisumu, Nakuru, Embu, Eldoret), 5 sub-regional (Nairobi, Kilifi, Homa Bay, Naivasha, Nyeri), fridges, one user per role, 60 donors, 4 drives in different states, and bags in **every** status, so each screen can be built and reviewed. KBBF supplies the full list of 46 sub-regional centres with address, coordinates and hours before launch; an import page takes it as CSV.
