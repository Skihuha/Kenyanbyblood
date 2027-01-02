# 08 Build phases

**State on 22 December 2026.** `[x]` is built and covered by a passing test. `[~]` is partly done and says what is missing. `[ ]` is not done. KBBF asked for the whole build in one go, so phases overlap and the staging demos have not happened. Evidence: `npm run check`, `test:db`, `test:api` and `e2e`, all run on PostgreSQL 17 on a development machine, not yet on Render.

Work top to bottom. A phase ends when every **Done when** line is true and shown. Each phase ends deployed to staging with a short demo for KBBF.

Every phase also requires: `npm run check` green · new routes in the permission test · axe clean · screens checked at 390, 768 and 1440 px · English and Swahili on donor screens · six states on each screen.

## Phase 0 · Accounts and answers (KBBF, starts now)
- [ ] Make the repository private
- [ ] Revoke the shared Supabase token; rotate the legacy JWT secret
- [ ] Confirm who owns the Supabase organisation and Render account; add a second owner to each
- [ ] Look at the Render service: what is deployed, why it does not answer, which region
- [~] Answer D1; send D2 to D4 to the medical advisor, D7 and D8 to the lawyer **Missing:** the medical advisor's and lawyer's answers
- [ ] Apply for the SMS sender name
- [ ] Collect: logo SVG, original photos with consent, centre list, staff list, planning rates

**Done when** the repository is private, secrets are rotated, and D1 is answered.

## Phase 1 · Foundation and look
- [x] Monorepo, strict TypeScript, lint, Vitest, Playwright, CI, secret scan, `render.yaml`, `.env.example`
- [x] Fastify serving the React app, `/healthz`, `/readyz`, security headers, request IDs
- [~] Design tokens, fonts, photos, all buttons and patterns from 06; component gallery at `/_design` (not in production) **Missing:** no `/_design` gallery page; the real screens are the reference
- [x] Home page (A1) with sample data; donor card, nurse screening, lab results and admin overview as static designs
- [x] i18n with a test that both languages have the same keys

**Done when** staging answers; KBBF has approved the look beside the website; home passes Lighthouse 90+ for performance and accessibility on throttled 3G; no unreadable text pair remains.

## Phase 2 · Database
- [x] Split `schema.sql` into migrations; run `schema.test.sql` on **Postgres 17** in CI
- [~] Remaining row-level security, column protection, `donor_api` functions, login roles **Missing:** one login role that switches per transaction, instead of three logins (see 01)
- [ ] Switch off Supabase's automatic API
- [x] Typed queries, request context helper, error code mapping, seed

**Done when** all checks pass on 17 as the restricted roles; a test tries every bag status pair (144) and only the listed ones succeed; each role's visible rows are tested; migrations run on an empty and on a seeded database; a request without context can read nothing.

## Phase 3 · Sign-in, roles, messaging base
- [x] Sessions, lockout, authenticator, recovery codes, invitations, resets, phone codes, password re-check
- [x] Permission map and the every-route-every-role test
- [x] Portal layouts, role stripe, timeout warning, profile and device pages
- [x] Message queue and worker with a capture adapter; bell; live stream with polling fallback
- [ ] Apply the Supabase settings in 05

**Done when** each role signs in, lands correctly and is refused elsewhere; five failures lock for 15 minutes; idle limits tested with a fake clock; a KNBTS write returns 403 and is logged; a message is sent within 60 s of its event; stopping the worker mid-send neither loses nor doubles a message.

## Phase 4 · Donor
- [x] A2 to A5, B1 to B7, PDFs, booking with slots and waitlist, eligibility rules
- [x] Account claim for walk-ins; consent records; data export

**Done when** a new donor registers, books and shows a card on a phone in both languages; every WF-1 edge case has a test; 200 people booking the last 20 places yields exactly 20; the forbidden-word scan covers all donor output.

## Phase 5 · Admin: drives and people
- [x] F2, F5, F6; centre import; staff invitations; first version of F1 and F9

**Done when** an admin sets up a centre, invites a nurse, publishes a drive and sees it on the public site within 60 s; cancel and reschedule tell booked donors.

## Phase 6 · Nurse, online then offline
- [~] C1 to C6 online; then offline pack, encrypted queue, sync, conflicts; scanning by camera and Bluetooth; install guide **Missing:** a printed install guide; a try on a real low-cost Android, an iPhone and a Bluetooth scanner

**Done when** a donor goes from check-in to saved bag in under 3 minutes; every WF-2 and WF-3 edge case has a test; the **airplane test** passes: 10 donors processed offline, browser closed and reopened, then synced once with nothing lost or doubled; two offline phones using one bag number produce one conflict for admin; scan answer under 500 ms; tried on a real low-cost Android and an iPhone.

## Phase 7 · Handover and sub-regional centre
- [x] C7, C8, D1 to D6, F3 discrepancies

**Done when** handover takes under 3 minutes; a missing, extra and swapped bag (same count) are each caught and alert admin within 2 minutes; held bags cannot be stored; all three resolutions work and are audited; the no-paper chain is complete for one full drive.

## Phase 8 · Laboratory
- [x] E1 to E8, overrides (F10), type mismatch, quarantine release, disposal

**Done when** all 729 combinations of six results with three outcomes give the right bag status; no route or role can clear a bag otherwise; wrong signer, inconclusive, expiry during testing and override recall are tested end to end; a rejected donor sees only the approved neutral words.

## Phase 9 · Stock, oversight, reports
- [~] F1 complete with map and type wall, F4, F7, F8, G, H, KNBTS API and keys **Missing:** KNBTS push sync stays off (D10)

**Done when** a cleared bag appears in stock everywhere within 60 s; any bag traces from donor to result on one page; national totals equal a hand count of the seed; KNBTS keys cannot write; exports contain no personal data.

## Phase 10 · Real messages and jobs
- [~] SMS and email adapters, delivery receipts, retries, caps; every job in 03 **Missing:** provider accounts, delivery receipts, a test of each job by moving the clock, and a try on Safaricom, Airtel and Telkom

**Done when** messages arrive on Safaricom, Airtel and Telkom phones; failures retry three times and then alert; each job is tested by moving the clock; the rejection message cannot be sent before its approval.

## Phase 11 · Hardening
- [~] Load, security, accessibility and recovery work; independent penetration test; monitoring; runbooks (drive day, outage, breach, restore, lost device) **Missing:** 500 users passed locally (slowest page 57 ms at 95%). Not done: 5M-donor query plans, nightly backup and restore drill, penetration test, monitoring, runbooks

**Done when** 500 simultaneous users stay under 2 s; the 5M-donor queries use their indexes; a restore is completed within 4 hours losing under 1 hour; no high finding is open; `/security-review` is clean.

## Phase 12 · Pilot and launch
- [ ] Two-hour training per role with a practice environment; one pilot drive with paper alongside; compare every bag; fix; second drive digital only; launch review

**Launch gate:** D2 to D8 signed · legal items in 05 closed · backups proven · paper and digital agree on every bag · KBBF, medical advisor and KNBTS sign off.

## Phases 13 to 18 · Blood mobilisation release
Requirements and design: [10-mobilisation-release.md](10-mobilisation-release.md). Evidence is the automated run named on each line.

- [x] **13 Database.** Phlebotomist, drive teams, Google identities, sub-counties, answers per visit, statistics. `npm run test:db`
- [x] **14 Server.** Every new route with its permission; Google sign-in; email code; card email; starting fresh. `npm run test:api`
- [x] **15 Donor.** Calendar home, pre-register, register at the drive, Mkenya Damu card. `e2e/journey.spec.ts` parts 2, 3, 8
- [x] **16 Drive team and centres.** Team on the drive, join, answers reviewed, phlebotomist, own records, bags adding up at the centre. `e2e/journey.spec.ts` parts 1, 4, 5, 6
- [x] **17 Statistics.** `e2e/pages.spec.ts` opens them for all three roles at phone and desktop size with accessibility checks
- [~] **18 Real use.** **Missing:** the steps in [go-live.md](../go-live.md), which need KBBF's own accounts, and the launch gate of phase 12

## Phase 19 · KBBF's own figures, and the pressure test
- [x] Past drives uploaded from KBBF's workbook, with a check before saving. `packages/shared/src/record.unit.test.ts`, `e2e/statistics.spec.ts`
- [x] Statistics on the left for KBBF, the national service and the Permanent Secretary: overview, places, institutions, days and months, rankings, donors, and costs for KBBF only. `e2e/statistics.spec.ts`, `e2e/pages.spec.ts`
- [x] Pressure test: 120 people at three drives, six nurses and six phlebotomists, everything pressed twice, bags lost and swapped, and every bag accounted for at the end. `apps/server/test/pressure.api.test.ts`

**Done when** the figures equal the workbook's own totals; no cost reaches another role; the pressure test passes with nothing lost or doubled.

## Phase 20 · One size system
- [x] Sizes, margins, buttons, menu and tables from KBBF's reference videos, set in one place, colours unchanged. `docs/plan/06-design-system.md`
- [x] Every page of every role checked at phone and laptop size. `e2e/pages.spec.ts`

**Done when** every page passes the size, contrast and overflow checks at 390 and 1440, and buttons, tabs, inputs and menu rows are at least 44 high for a finger.

## Phase 21 · KBBF's drives on every page
- [x] The record of past drives in the drive list, calendar and map, the Permanent Secretary's drives, centres, reports (screen, PDF, Excel) and Today, with no cost outside KBBF. `e2e/statistics.spec.ts`
- [x] The national service sees the true number of bookings, which came back as 0. `apps/server/test/journey.api.test.ts`

**Done when** every page that lists drives shows KBBF's own, and practice drives are marked.

## Phase 22 · Front door, forms and the national health form
- [x] A front page of the system's own, different from the website, with drives, calendar, sign-up, sign-in and staff entry (D28). `e2e/pages.spec.ts`
- [x] One layout for every donor and sign-in form: titled parts, thin lines, back on the left and the next step on the right. `apps/web/src/forms.tsx`
- [x] The national donor form, its agreements, and the questions about today asked on the day (D29). `packages/shared/src/rules.unit.test.ts`, `apps/server/test/mobilisation.api.test.ts`, `e2e/journey.spec.ts`

**Done when** a donor can go from the front page to the queue at 390 and 1440 in English and Swahili; an incomplete or unsigned form is refused by the server; no donor page names an illness.

## Phase 23 · Phones, the moving background and numbers as pictures
- [x] Every visitor and donor page holds at 320 wide (an iPhone set to larger text): name on one line, buttons of one width, no list cut off. `e2e/pages.spec.ts`
- [x] The moving map of Kenya, on the front page and behind sign-in (D30). `apps/web/src/lights.tsx`
- [x] The front page's numbers as pictures, and one footer for every visitor and donor page. `apps/web/src/tally.tsx`, `apps/web/src/shell.tsx`

**Done when** the page tests pass at 320, 390, 768 and 1440 with no accessibility faults, and the background stands still for less motion.

## Phase 24 · Mkenya, the 3D character
- [x] The full character in Blender: face, hair, clothes, skeleton, ten face shapes, six clips, the official logo (D31). `mkenya/blender/mkenya.blend`
- [x] Small web files, a full and a light one, and a component any page can use. `apps/web/src/mkenya`, `mkenya/docs/README.md`
- [x] A page to look at her, with her picture where 3D cannot run. `apps/web/src/pages/mkenya.tsx`, `e2e/mkenya.spec.ts`
- [x] Rebuilt to KBBF's art direction of 1 January 2027: coiled hair, real zip, seams and shoes, a true grip on the card, 13 face shapes, 7 clips, six studio pictures (D32). `mkenya/docs/difference-report.md`, `mkenya/docs/quality-report.md`, `mkenya/renders`
- [ ] Mkenya Diary itself. Waits for KBBF: where it lives, and the words she says.

**Done when** she loads, moves and changes clip at 320, 390 and 1440, holds still for less motion, and shows her picture without WebGL.

## Phases 25 to 30 · From the drive to safe stock
Plan and questions: [11-centres-and-lab-release.md](11-centres-and-lab-release.md). KBBF said yes on 2 January 2027 and answered Q1 and Q2 (D37 to D42). How each part works: [docs/guide](../guide/README.md).

- [x] **25** Blood type only from the laboratory (D36). *A drive screen has no blood type; a phone with the old screen can still sync and its type is ignored; a wrong drive reading no longer stops a bag. `core.test.sql` bags 1 and 3, `journey.api.test.ts` "takes a blood type from the laboratory only".*
- [x] **26** Tubes travel, bags stay, and the drive adds up (D37 to D39). *A missing, unfit or unknown tube is caught; no bag enters testing without a received tube (the database refuses it); one full drive adds up in `journey.api.test.ts` "custody" and in `e2e/journey.spec.ts`.*
- [x] **27** Centre and laboratory completed: one sheet for many tubes, one signature for many bags, labels, disposal at the centre. *A wrong label and a label on a failed bag are refused; a second result is refused; only the database clears a bag. Same tests.*
- [x] **28** Message composer (D40). *`campaigns.api.test.ts`: consent, rest, hold and suspension respected, checked again at sending; result wording cannot be chosen; a double press sends once.*
- [x] **29** Drive results, where the blood is, donors who felt unwell (D42). *Same file: figures equal a hand count and every filter changes every number.*
- [ ] **30** Hospital orders, only if KBBF brings hospitals into scope (Q7)

**Still open, none of it stops testing:** the real RBTC procedure (D41) · crossmatch (Q3) · a second blood group reading (Q4) · a second approval for large sends (Q5) · rapid tests at the drive (Q6) · a fluent reader for the new Swahili.

## Phase 32 · Staff dashboard redesign (first numbered 25)
- [x] One set of colours, surfaces and movement for every staff page; glass header and menu; a floating bar at the bottom of a phone (D34). `apps/web/src/styles.css`, `apps/web/src/shell.tsx`
- [x] Stock by blood type, a calendar of every day, years side by side, and a map that opens a county. `apps/web/src/supply.tsx`, `apps/web/src/heatmap.tsx`, `apps/web/src/visuals.tsx`
- [x] Today, Supply and all Statistics pages laid out again on the same data. `e2e/dashboard.spec.ts`, `apps/web/src/lib/drives.unit.test.ts`

**Done when** every staff page passes the page tests at 390, 768 and 1440; each chart can be read by mouse, touch and keyboard and as a table or list; figures equal the server's; and nothing moves for anyone who asks for less motion.

## Phase 31 · Mkenya shows people around (D35)
- [x] Her words in Sheng and English, as suggestions, with a page where a KBBF administrator corrects and approves them. `packages/shared/src/mkenya.ts`, `apps/server/test/mkenya.api.test.ts`
- [x] Tours through the real screens for visitors, donors, nurses, phlebotomists, SRBTC, RBTC, KNBTS and the Permanent Secretary. `apps/web/src/guide/tours.ts`, `e2e/guide.spec.ts`
- [x] Ask Mkenya on public and donor pages, small moments, and the day of giving blood in 3D. `apps/web/src/guide`
- [x] Small moving pictures of her, filmed from the 3D model, so that she moves on any device. `mkenya/loops`
- [ ] KBBF reads and approves her words: a Sheng speaker for the Sheng, the medical advisor for lines marked "About the body".
- [ ] A trial with 5 to 10 people before everyone meets her: could they find each place alone afterwards?
- [ ] Mkenya Diary: waits for true stories, given with permission.

**Done when** every stop of every tour is found and in view at 390 and 1440; a tour sends nothing; nothing unapproved is shown; administrators have no tour; hidden stays hidden.

A new or changed screen: add or correct its step in `tours.ts` and its line in `mkenya.ts`. The tour test fails when a place has gone.

## If time runs short
Drop first: map animation, drop journey, waitlist, eligible-again message, commendations, KNBTS push sync. Never drop: audit, discrepancies, offline sync, sign-off rules, donor privacy tests, backups.
