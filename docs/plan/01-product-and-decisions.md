# 01 Product, scope and decisions

## Users and their one job
| Role | Code | One job | Device | Login |
|---|---|---|---|---|
| Donor | `DONOR` | Book a drive and see that my blood mattered | Own phone | Phone + password, SMS code to verify and reset |
| Nurse / phlebotomist | `NURSE` | Screen, collect and hand over, 20 to 50 donors a day | Phone or tablet, poor signal | Email + password |
| Sub-regional agent | `SRBTC` | Receive, store, dispatch | Phone or desktop | Email + password |
| Regional lab agent | `RBTC` | Receive, test, sign off | Desktop, phone for scanning | Email + password |
| KBBF administrator | `KBBF_ADMIN` | Run drives, solve problems | Desktop | Google, or email + password + a code by email |
| KNBTS management | `KNBTS` | See national stock and performance, and run its own drives | Desktop | Google, or email + password + a code by email |
| Permanent Secretary | `PS_OVERSIGHT` | See everything that is going on, on one dashboard. Views only. | Desktop, tablet | Google, or email + password + a code by email |

One account has exactly one role. This satisfies SR-4 (nobody is both nurse and lab) by construction. A second rule stops a nurse who later moves to a lab from testing a bag they collected.

## Scope
**In:** everything in PRD Table 9 "In scope", plus the donor flows (card, find a centre, history, events), plus a view-only dashboard for the Permanent Secretary (D1).
**Out, and not to be hinted at in the interface:** hospital dispatch, patients, SRBTC to SRBTC transfers, M-Pesa, platelets and plasma, forecasting, gamification, automatic regulatory submission, ongoing fridge temperature logs.
**USSD** is mentioned in PRD 2.1 but has no requirement or flow. It is out of the MVP; the API is shaped so it can be added.

## Priority when things conflict
Patient safety, then donor privacy, then the PRD goal order (G1 traceability down to G7), then the Workflow Specification, then the Data Model, then the flowcharts.

## Change register
The Data Model requires a formal change request for any deviation. Each item below is one, awaiting signature from the KBBF Technology Lead and Compliance Officer. All are in `schema.sql`.

| CR | Problem in the documents | Decision |
|---|---|---|
| CR-01 | Donor ID is given three formats: UUID, `donor_{uuid}`, `don_[8 chars]`. The stated method (last 8 characters of a UUID) is hexadecimal and would be expected to produce about 2,900 clashes at 5 million donors. | UUID key plus a printed `donor_ref` such as `don_A3F7K2P1`, drawn from 1.1 trillion values and unique. Other entities use plain UUID keys; prefixes (`evt_`, `hov_`) are added by the API for display. |
| CR-02 | National ID stored in clear text | Stored encrypted, plus a keyed hash for duplicate checks |
| CR-03 | Arrays of IDs (`bag_ids`, `assigned_nurse_ids`) cannot carry foreign keys in Postgres, though the model demands enforced integrity | Join tables. The API still returns the arrays. |
| CR-04 | Questionnaire is NOT NULL but may be completed later | Default value with `completed: false`; booking is blocked until true |
| CR-05 | Booking creates a queue entry with "arrived at now", so people who have not come would appear in the live queue | `arrived_at` and `queue_number` are filled at check-in. Nurses see "Expected" and "Waiting" separately. |
| CR-06 | Flowchart 2 has time slots and a waitlist; the workflow says capacity never blocks | Slots have capacity. When a slot is full, offer other slots, the waitlist, or walking in. The drive itself never blocks. |
| CR-07 | No state for a donor who never comes or cancels, and no path back from an abandoned screening or a reversed clearance, though WF-2 requires both | Added `NO_SHOW`, `WITHDRAWN`, and transitions `IN_SCREENING→PENDING`, `CLEARED→DEFERRED` |
| CR-08 | Database limits (BP 90 to 180, weight 45+, Hb required) would refuse to store the very readings that justify a deferral | Any plausible reading can be stored. Safe ranges are enforced only when the outcome is CLEARED. |
| CR-09 | Volume must be 300 to 500 ml, but WF-3 accepts others after confirmation. Publishing such a bag would then fail. | Wider limit, mandatory confirmation, visible low-volume flag through to inventory |
| CR-10 | The bag state table omits moves the workflow needs: quarantine at receipt, release, lost in transit, expiry | Added to `bag_transitions`. Released bags return to "received" (WF-6), not straight to testing. The condition flag travels with the bag. |
| CR-11 | Storage temperature limited to 1 to 6 °C, but WF-5 allows storing with a warning | 2 to 6 normal, amber outside, refused below 0 or above 10 |
| CR-12 | Transfer requests, discrepancies, notifications, sessions, centres and users are used but never defined | Tables added |
| CR-13 | A delivery where nothing arrives cannot be recorded (count must exceed 0) | Zero allowed. Bag **identities** are compared as well as counts, so a swapped bag is caught. |
| CR-14 | Overriding a result after the unit is published has no effect on inventory | The unit is withdrawn and the bag rejected at once, with an alert |
| CR-15 | A donor whose blood failed screening could book again next month | An internal medical hold. The donor sees only "please contact KBBF"; the nurse sees "refer to the KBBF medical team". Admin also gets a list of that donor's other bags. |
| CR-16 | Withdrawn on 22 December 2026: the Permanent Secretary only views, so nothing needs storing | None |

## Other contradictions settled
- **Blood type mismatch.** WF-7 says alert and continue; the Data Model says wait for a supervisor. We wait.
- **When a failed test rejects the bag.** After all six results are signed (WF-7). Until then the bag is flagged and cannot move, so nothing is at risk, and the reason lists every failure.
- **Offline conflicts.** The PRD says the newest wins; the workflow says an admin decides and nothing is overwritten. The workflow wins.
- **Donor name in the lab.** WF-6 shows it; the permission matrix and SR-3 do not allow it. The lab sees only the donor reference. Messages to donors are automatic, so the name is not needed.
- **Nurse registering walk-ins.** The matrix forbids it; WF-2 requires it. Allowed only through the walk-in form, at the nurse's own active drive. The short form also asks sex (needed for the haemoglobin rule) and county.
- **Nurse access after closing a drive.** Login requires an ACTIVE drive, but handover happens after it becomes COMPLETE. Access continues while any of its bags still await handover.
- **Deferral reason** is visible to admin and the nurse who wrote it. Other nurses see only the date.
- **Changing the destination after a drive closes.** Allowed for admin only, while bags are still at the venue, and audited.
- **Name of the national service.** The documents say KNBTS; the website and Ministry material say Kenya Blood Transfusion and Transplant Service. The display name is one setting.

## Clinical settings
Held in `bms.settings`, editable by admin with a written justification, audited, and shown with the date the medical advisor approved them.

`hb_min_f 12.5` · `hb_min_m 13.0` · `hb_min_other 13.0` · `hb_absolute_min 7.0` · `weight_min 50` · `weight_absolute_min 45` · `bp_sys 90–180` · `bp_dia 60–110` · `pulse 40–120` · `clearance_policy STRICT` · `donation_interval_months M3 F4 O4` · `age_min 16` · `age_max 65 (first-time warning only)` · `expiry_days 35` · `near_expiry_days 3`

The absolute minimums, the age of 16 and the 35 days are also fixed in the database, so a settings mistake cannot remove them.

## Answers from KBBF, 22 December 2026
| # | Answer |
|---|---|
| D1 | KBBF and KNBTS both create drives. KNBTS manages only the drives its own team created. The Permanent Secretary views a dashboard and changes nothing. |
| D2, D3 | Use published medical rules. The values and sources are below. |
| D8 | Ireland is acceptable for the test system. It stays open for real donors. |
| Repository | Stays public while building, then KBBF makes it private. |

### Where the medical values come from
| Rule | Value | Source |
|---|---|---|
| Haemoglobin | 12.5 g/dL women, 13.0 men (13.0 when sex is recorded as other) | [WHO donor selection guidelines](https://www.ncbi.nlm.nih.gov/books/NBK138219/) |
| Weight | 50 kg | [WHO, who can give blood](https://www.who.int/campaigns/world-blood-donor-day/2018/who-can-give-blood), [Kenyan guidance](https://stacks.cdc.gov/view/cdc/13727/cdc_13727_DS1.pdf) |
| Time between donations | 3 months men, 4 months women (4 when other) | [WHO](https://www.ncbi.nlm.nih.gov/books/NBK138219/), [The Standard, Kenya](https://www.standardmedia.co.ke/health/health-science/article/2001499297/what-you-need-to-know-before-you-donate-blood) |
| Suggested deferral | infection 14 days, tattoo or piercing 6 months, minor dental 24 hours, major dental 1 month, major surgery 12 months | [WHO](https://www.ncbi.nlm.nih.gov/books/NBK138208/) |

These are published rules, not a doctor's approval. The administrator sees a warning until a medical advisor's approval is recorded in Set-up. **Real donors must wait for it.**

## Changes made while building
| Planned | Built | Why |
|---|---|---|
| Supabase Auth | The server keeps its own password hashes (scrypt) in `bms.user_credentials` | Closes the "known gap": there is no second public login door to guess passwords at |
| Four database addresses | One `DATABASE_URL`; each transaction drops to `bms_staff`, `bms_donor` or `bms_knbts` before touching data | One secret instead of four, same walls between roles |
| Kysely, shadcn/ui, Recharts, MapLibre | Typed SQL with `postgres`; own components, charts and Kenya county map | Smaller app, exact website look, no map tiles to pay for. Directions open Google Maps. |
| Uploading drive photos and condition photos | Drive photos come from a library; conditions are written | No file storage to secure yet |
| Separate worker service | Runs inside the web service unless `INLINE_WORKER=0` | One service is enough for testing |
| Swahili everywhere | Donor, public and sign-in pages. Staff screens are in English. | The rule covers donor screens. The Swahili is a draft and needs a fluent reviewer. |
| Travel question names malaria | Says "illness from mosquito bites" | No donor page may name a disease |

## Requests from KBBF, 23 December 2026
| # | Decision |
|---|---|
| D11 | **Phlebotomist is a separate role.** The nurse checks and clears; only a phlebotomist (or an administrator correcting a record) records a bag. A phlebotomist sees who is cleared, never the health answers. Nurses and phlebotomists can both close a drive. A drive needs at least one of each before it is published, because without both nobody could give blood there. |
| D12 | **The authenticator app is removed.** Google sign-in is the main way in for staff and donors who have it. With a password, administrators, KNBTS and the Permanent Secretary also type a code sent to their email, as soon as an email provider is connected. Until then those three roles are protected by the password alone, which is weaker than before. On a practice system the invented `.test` accounts have no inbox, so they keep signing in with a password alone; the real system has no such exception. |
| D13 | **Health questions belong to a drive.** They are asked each time and the answers are kept with that visit. |
| D14 | **Registering at the drive** works on the day of the drive only. The donor joins the queue from their own phone; a nurse can take out someone who is not there. |
| D15 | **Destination.** A bag belongs to the centre named on the drive from the moment it is recorded. Closing the drive hands the bags over. The centre still counts them in. |
| D16 | **Donor card by email** after each donation, as KBBF asked. The English wording is active; the Swahili waits for a reviewer. |
| D17 | "1.63 lives" in the request is read as "1 to 3 lives": the site keeps its own published words, up to 3 people for each donation. |
| D18 | A donor who signs up with Google does not also need a phone code. Their number is marked unverified and the nurse sees their ID on the day. |
| D19 | **Phone numbers when no SMS service is connected.** On a real system without an SMS account, a number is taken as typed and marked unchecked, so that people can register now. The nurse checks the ID on the day. A record made by a nurse can never be claimed this way: that always needs a code. |
| D20 | **One repository with the original website (27 December 2026).** The system lives in `system/` of the website's repository. The website stays on Vercel at its own address and none of its pages change; the system stays on Render at an address of its own. With `MAIN_SITE` set, Home, About us and Contact in the system open the website. The website gets one **Register / Sign in** button only after the real system has started. |
| D21 | **The record of past drives (28 December 2026).** KBBF uploads its own drive workbook in the app, sees what was found, and then saves it. The same drive is updated, never added twice. The workbook lists drives, not donors, so nothing about age, sex or blood type is made up from it. Real drives and costs are never put in this repository. |
| D22 | **Money is for KBBF only.** The national service and the Permanent Secretary see every drive and unit, never a cost. KBBF confirmed this on 28 December 2026. |
| D23 | **Practice drives stay out of the record.** On the real system a finished drive joins the statistics by itself. On the practice system it does not, so invented drives never mix with KBBF's real figures. |
| D24 | **The rest period now stops a clearance.** The pressure test found that a nurse could clear someone who gave blood the same day at another drive. The published 3 and 4 months above were shown to donors but not checked at screening. They now block "Clear to donate", as every other limit does under the strict policy. If blood was already taken, the bag is still recorded and KBBF is told. *The medical advisor should confirm this with the other values.* |
| D25 | **Sizes and alignment follow two reference videos KBBF sent on 29 December 2026; colours stay KBBF's own.** The full table is in [06](06-design-system.md#size-system-kbbfs-request-29-december-2026). Screens used by touch keep large buttons. |
| D26 | **The system lives at `www.iamkenyanbyblood.org/bms`.** It runs on KBBF's own Render account; the website passes `/bms` to it and is otherwise unchanged. One setting, `PUBLIC_URL`, moves every page, file, link, QR code and the Google address. A practice system tells search engines not to list it. |
| D27 | **Real drives show everywhere, practice data stays (29 December 2026).** KBBF asked to keep the practice data and to fill every page with what its workbook holds, and nothing it does not hold. KBBF's own drives now appear in Drives, Centres, Reports and Today as well as Statistics. On the practice system the invented drives are marked **Practice** and are never added to KBBF's totals. |
| D28 | **The system has its own front door and does not look like the website (29 December 2026).** The website tells KBBF's story; `/bms` answers "what can I do here": sign up, sign in, the calendar of drives, "I am at a drive now", centres and staff sign-in. It is white with the system's own name, and links back to the website. Only About us and Contact still open the website, which replaces that part of D20. Website links should point to `/bms/login` and `/bms/register`. |
| D29 | **The health form is the national one** (MOH/KBTTS/BS/BDS/FRM/BDS 001, version 08, June 2025), which KBBF sent on 29 December 2026: 13 questions, the extra details in section 1 and the five separate agreements in section 3. Only "when did you last give blood" and the first three agreements are required; research and photos are a free choice. Differences from the paper, made here and to be confirmed by the medical advisor: (a) question 12 and the testing agreement name illnesses on paper, and ours describe them, because no donor page may name one; (b) the two questions about today are asked at the drive, not when booking ahead; (c) question 4 is also asked when sex is recorded as other; (d) a donor may still choose to answer in person; (e) someone who gave blood in the last 3 months, or 6 months unless male, is pointed out to the nurse. No answer defers anyone by itself. Answers on the old form stay readable. |
| D30 | **The front page has a moving background and shows its numbers as pictures (29 December 2026).** KBBF asked for motion instead of plain white. The background is Kenya in dots, with light spreading from the counties that have a drive coming up, so the motion says something true. It is small and faint on a phone, pale behind sign-in, and absent from longer forms, where it would distract. It stops when it is out of view, and for anyone whose device asks for less motion. Numbers are counted in pictures: one drop is 100 people, one square is one drive, one pin is one place. Every visitor and donor page ends with the same dark footer. |
| D31 | **Mkenya, the 3D character, is made in Blender from KBBF's picture and shown at `/mkenya` for review (29 December 2026).** She is the face of Mkenya Diary. She keeps the look of the picture; the logo is KBBF's own artwork on a white patch, because its red fingers and brown words would vanish on a red jacket. No page links to her, and the foundation's website is unchanged, until KBBF says where Mkenya Diary will live. She gives no health advice: any words she says about giving blood need KBBF's approval first. |
| D32 | **Where the written ratios and KBBF's picture disagree, Mkenya follows the picture (1 January 2027).** KBBF asked for the approved character to be reproduced, not redesigned. The logo and card keep their size from the picture, and the logo keeps a closely cut white patch so it can be read on red. Only her right elbow differs, because in three dimensions her arm would otherwise pass through the card. |
| D33 | **The practice system on free Render is kept awake by a job in our own database (2 January 2027).** KBBF asked that it never sleeps. Supabase visits `/healthz` every 5 minutes (`db/keep-awake.sql`). It carries no donor data and adds no new service or cost. A paid plan replaces it before real donors. |
| D34 | **The staff dashboard is redesigned to KBBF's brief of 2 January 2027.** KBBF asked for a calmer, more modern look with glass surfaces, moving charts, a calendar of every day, an interactive map, and phone screens like two pictures it sent. This replaces four rules of D25 and [06](06-design-system.md): the black staff header, panels that meet along lines, cards without shadow, and "nothing moves when pointed at". Sizes, large touch targets and the role stripe stay. Nothing was added to what is collected or who may see it, and no figure is made up: a day outside the record is striped, not shown as nothing. The system stops at stock, so it cannot show units handed to hospitals. The pages for donors and visitors keep their look. |
| D35 | **Mkenya shows people around (2 January 2027; replaces "no page links to her" in D31).** She is a guide like a big sister, for visitors, donors and every kind of staff except KBBF's administrators. Her tours walk through the real screens and point at each place. She only walks and points: a tour never presses, sends or changes anything. She also answers set questions on public and donor pages, speaks at a few good moments, and tells the day of giving blood in 3D. **Every word she says is approved by a KBBF administrator** under Set-up, Mkenya; until then nobody hears it, and changed words need approval again. She speaks **Sheng** or plain English, by choice: Sheng first for the public, English first for staff. She never opens by herself, makes no sound, can be hidden, and is absent from health questions, results, sign-in, privacy and terms, and from a drive while staff are working. She gives no advice about a person's own health. What a person has seen stays on their own device. Nothing is measured yet. The plan for centres and laboratories, still on its own branch, also uses the numbers D34 and 25 to 30; it takes new ones when it joins. |
| D36 | **Blood type comes only from the laboratory (2 January 2027).** KBBF: it cannot be known at the drive, so neither the nurse nor the phlebotomist is asked for it. This replaces the onsite type in WF-2, WF-3 and screens C4 to C6. Built in phase 25. The system never compares a laboratory result with an old drive reading; it compares only with an earlier laboratory result of the same donor. |
| D37 | **Only the sample tubes go to the RBTC. The SRBTC keeps the bags (2 January 2027).** KBBF's answer to Q1. A bag goes from storage at the SRBTC straight to testing when its tube is received, and stays in the same fridge. When it passes, it is stock at the SRBTC, which labels it. When it does not, the SRBTC disposes of it and is told only that the bag must not be used. New permissions: `srbtc.samples`, `srbtc.label`, `srbtc.dispose`, `rbtc.label`. Drives that bring blood straight to an RBTC still do. Sending whole bags from an SRBTC, and the RBTC's request for blood by type, are removed. |
| D38 | **A bag and its tubes carry the same number, and nobody enters the tube (2 January 2027).** KBBF: the people who use this system must not be given more to do. The phlebotomist enters the bag as before. The tube is known by the bag. No step asks for a tube to be scanned. |
| D39 | **Nobody has to scan anything to register at a drive (2 January 2027).** KBBF: send a text or an email. A nurse or KBBF types a phone number or an email and the person receives the link (`nurse.link`). The poster shows the web address in place of a code. The number is erased from the message after sending and is not added to any list. At most 3 links for one person and drive. The donor card keeps its code as an option; the nurse can always type. |
| D40 | **KBBF can write to many donors (2 January 2027).** From the demo, with our rules: only approved campaign wording, only donors who agreed, never a resting, suspended or held donor, and only a total of those left out. Administrators may send (`admin.messages`) and sign in again to do so. **Open (Q5):** whether a second person must approve a large send, and above what number. |
| D41 | **The laboratory steps are provisional (2 January 2027).** KBBF has no written RBTC procedure yet and asked for one that shows the whole path. It is in [the laboratory guide](../guide/features/05-laboratory.md). The clinical rules did not change: six signed passes, crossmatch included, and one blood group reading, until the medical advisor answers Q3 and Q4. |
| D42 | **A donor who feels unwell after giving is written down at the drive (2 January 2027).** What happened and what was done, in the team's own words (`nurse.reaction`). KBBF is told and calls the donor. There is no severity scale, because that is for the medical advisor. |
| Still open, medical | The leaflet with that form differs from the settings here, and nothing was changed: haemoglobin above 12.5 for everyone (here 13.0 for men), under 18 with a parent's consent (here from 16, and consent is not asked), and "up to 4 lives" (here 3, as on the website). Section 4, for staff, also has temperature, needle times, donor and donation type, and adverse reactions, which this system does not record yet. |
| Still open | D8 allowed storage in Ireland for the test system. Real donor data there needs KBBF's legal confirmation. |
