# 10 · Blood mobilisation release

What KBBF asked for on 23 December 2026: master blood mobilisation first, make every donor feel included, stop treating the system as a test. This file is the plan for that. Phases 13 to 18 in `08-build-phases.md` track it.

## The journey
| Step | Who | What happens | What the system does by itself |
|---|---|---|---|
| 1 | KBBF (or KNBTS) | Creates a drive, says where the blood goes, adds nurses and phlebotomists, publishes | Tells the team; the drive appears on every donor's calendar |
| 2 | Nurse, phlebotomist | Press **Join this drive** | KBBF sees who has joined |
| 3a | Donor, days before | **Pre-register**: picks a drive and a time, answers the health questions | Sends the booking and a reminder |
| 3b | Donor, at the venue | **Register at the drive**: opens the link a nurse sends by text or email, or picks a drive running today, answers the health questions | Gives a queue number; the nurse sees them at once |
| 4 | Nurse | Reads the donor's answers, fills in the nurse's part (weight, blood pressure, pulse, haemoglobin), clears or defers | Moves a cleared donor to the phlebotomist's list |
| 5 | Phlebotomist | Scans the bag, records volume, time and type | Adds the bag to the count of the drive's destination, live; sends the donor card |
| 6 | Phlebotomist or nurse | Closes the drive | Hands every bag over to the destination named on the drive |
| 7 | Sub-regional or regional centre | Has watched the bags add up; counts them on arrival and confirms | Tells the drive team; a wrong count is held |

Receipt is still confirmed by a person. A bag that is "coming" is never shown as "received", because that check is what catches a lost or swapped bag.

## Requirements
| # | Requirement | Where |
|---|---|---|
| M1 | A drive calendar is the first thing a donor sees after signing in, with stats, WhatsApp, the movement, and the two ways to register | `/me` |
| M2 | Health questions are asked each time a donor pre-registers or registers at a drive, not at sign-up | `/events/:id/book`, `/at/:id` |
| M3 | Phlebotomist is its own role; nurses clear, phlebotomists collect | roles, `/phlebotomy` |
| M4 | Nurses keep a record of the people they served; phlebotomists keep a record of every unit and where it is now | `/nurse/records`, `/phlebotomy/records` |
| M5 | A Mkenya Damu donor card is emailed after donating and shown in the app | `/me/card`, `donor.card` message |
| M6 | Bags add up at the destination as they are recorded | "Coming to you" on centre home pages |
| M7 | Sign in with Google. The authenticator app is gone | `/login`, `/register` |
| M8 | National and KBBF dashboards read as statistics, in motion: heartbeat line, moving pies, line graphs, clock, map | `/admin/statistics`, `/national`, `/executive` |
| M9 | Practice data can be set aside and the real system started empty | `START_FRESH`, `docs/go-live.md` |

## Statistics on the dashboards
Asked for: blood type, county, sub-county, men and women, age, time of donation. Added: day of the week, first-time and returning donors, how donors came (booked, at the drive), the steps from registering to giving, reasons for rest, waiting time, drives against target, where the blood goes.

Every chart has the numbers behind it as a table, works with a keyboard, and stops moving for people who ask their device for less motion. KBBF sees exact numbers. For everyone else a group of one to four people in a small area reads "under 5".
