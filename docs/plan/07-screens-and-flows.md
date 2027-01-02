# 07 Screens and flows

Format: **Button** → what happens → what the person sees. If a button is not listed here, it does not exist. Phase tests press every one.

## Everywhere
- **Header:** logo → home of my portal · language EN/SW (donor) · bell → messages · name → Profile, Security, Sign out.
- **Status bar:** "Offline mode. Data will sync when connection returns" (amber) → "Syncing 3 of 7" → "All saved" (3 s).
- **Six states** for each screen: loading outline, empty with a next step, error with Retry, offline, no permission, success.
- **Forms:** check on leaving a field, message under the field, focus the first error, warn before leaving with changes. Enter submits; double press cannot submit twice.
- **Confirmations** name the thing: "Close Kilifi drive with 42 bags?" with buttons "Close drive" and "Keep open", never "OK".
- **After sign-in** each role lands on its own home. A link opened while signed out returns there after sign-in.

---
## A. Public site
**A1 Home `/`** Alert strip · deep red hero with the moving map of Kenya, sign-up, sign-in and "What brings you here?" · next drives with the calendar · KBBF so far, in pictures · what your account does · footer (D28, D30).
- **Donate now** (header, green) → A2 if there is a drive to book, else register
- **Become a donor** → B1 · **Find a drive** → A2 · **Find a centre** → A4 · **I have an account** → sign in
- Event card → A3 · **×** on the strip → hidden for that alert only

**A2 Events `/events`** Photo cards, list or map. Filters: date, county, blood type needed, near me.
- **Near me** → asks for location; if refused, opens county choice · **Clear filters** · Card → A3
- Empty: "No drives in Kisumu yet" + **Show all counties** + **Tell me when there is one**

**A3 Event `/events/{id}`** Diagonal hero, date, venue, map, types urgently needed, slots left, what to bring, what to expect.
- **Pre-register** → signed in: B4; signed out: sign in or register, then back here with the event kept
- **I'm interested** → saved to My events, button becomes "Saved" · **Add to calendar** → file · **Directions** → maps app · **Share**

**A4 Find a centre `/centres`** Asks for location only when **Use my location** is pressed. **Choose county** always available. Results: name, type, distance, open now, phone.
- **Directions** · **Call** · Card → detail

**A5** About, FAQ, Privacy, Terms, Contact. Links to the main website for blog and gallery.

---
## B. Donor
**B1 Register `/register`** (WF-1) One question group per step, progress drop fills. Draft kept on the device, encrypted, for 24 hours.
1. **Language**: English / Kiswahili
2. **Phone** → **Send code** → 6 digits, fills itself → **Resend** after 60 s, at most 5 a day
3. **You**: names, date of birth, sex, ID type and number, email (optional), county, sub-county
4. **Health**: tiles Yes / No / Prefer to say in person. Six topics from WF-1. A reassuring line: "Your answers are private. A nurse will go through them with you."
5. **Consent** and password
6. **Review**, each section with **Edit** → **Create my account**
- Under 16: "You must be at least 16 years old to donate blood in Kenya."
- ID already used: "A donor account with this ID already exists. Please log in or contact KBBF support." + **Log in** + **Contact support**. Phone already used: the same pattern, and admin is alerted.
- **Skip health questions for now** → account made; booking stays blocked until done
- Offline: the form works; "We will send this when you are back online"
- Success, full screen: name, donor reference, **See my card**, **Book a drive**

**B2 Home `/me`** Greeting on a photo · eligibility ring ("You can donate from 14 March" or "You can donate now") · next booking · journey of the last donation · quick cards: Card, History, Find a centre, Events.

**B3 My card `/me/card`** **Download PDF** · **Share** (phone's share sheet; image without the QR, so a stranger cannot copy it) · **Show at the drive** → full-screen bright QR, works offline.

**B4 Book `/events/{id}/book`** Pre-filled summary → slot tiles with places left → review → **Confirm booking**.
- Slot fills while choosing: "That time has just been taken" and fresh slots · All full: **Join waitlist**, **See other drives**, **Walk in anyway**
- Deferred: the WF-1 warning with the date, then **Book anyway** · Already booked: "You are already registered for this drive" + **View booking**
- On hold: "Please contact KBBF before booking" + **Call KBBF**
- Success → **Add to calendar**, **See my card**

**B5 My events** Upcoming, Saved, Past. **Change time** · **Cancel booking** (confirms; frees the slot; offers it to the waitlist).

**B6 History `/me/history`** Total, volume, next eligible date, journey per donation. Filters: date, centre. Status words: On its way · In the lab · Cleared and in use · Unable to be processed (with the KBBF line for a confidential talk).
- **Download record** · **Certificate** for each donation given, whatever its outcome, so its absence reveals nothing

**B7 Profile and settings** Contact, language, preferred county, messages, health answers, password, devices → **Sign out everywhere**, **Download my data**, **Ask to delete my data**.

---
## C. Nurse (thumb-first, 56 px targets, one task per screen)
**C1 Start** No drive: "You have no active drive assignments. Contact KBBF administration." + **Call KBBF** + **Sign out**. Several: choose. One: opens it. **Prepare for offline** shows size and time saved.

**C2 Drive dashboard** Event, clock, bag target ring. Counters: Expected, Waiting, Screening, Cleared, Deferred, Collected; tap to filter. Large next donor card.
- **Call next** → takes the lowest number; if a colleague took them, moves on · Row → C4 · **Scan card** · **Add walk-in** → C3 · **Close collection** → C7
- Finished or cancelled drive: summary only, no action buttons except **Prepare handover** when due

**C3 Check-in / walk-in** Type the donor number or ID. The camera is there for a donor card, but never needed.
- Found → **Add to queue** · Already queued: "This donor is already in the queue." + **Show** · Not found: "Donor ID not found. Please register this donor manually." + **Register new donor** → names, ID, phone, birth date, sex, county, health questions read aloud, consent spoken and confirmed

**C4 Donor profile** Name, type only if a laboratory confirmed it, past donations, last date, flags in amber.
- Deferral: red banner "DEFERRAL ACTIVE. Eligible from [date]" + note + **I have reviewed this** before going on
- **Start screening** → C5 · **Back to queue** → releases · 10 idle minutes also releases, with a warning at 8

**C5 Screening** Two tabs, answers and readings. Answers: **No changes** or edit; "Declined to answer" allowed. Readings use a large number pad with green or red results and the limit shown beside each.
- **Hb not measured** → reason, alerts admin, removes the option to clear
- **Clear to donate** (green) → disabled with the reason listed ("Hb 11.9 is below 12.5"). Below 7.0: "Clearance blocked: Hb is critically low. Please defer this donor and advise them to seek medical attention."
- **Defer** → reason, date (7, 30, 90 days, or choose) → **Confirm deferral**
- Cleared → C6 or **Next donor** · **Undo clearance** until collection starts

**C6 Collection** **Scan bag** (locks the number) or **Type instead** (recorded as typed). Volume (450 preset), time. Under "Add a note or an onsite test (optional)": onsite tests marked "Preliminary, not lab-confirmed".
- Duplicate: "This bag ID has already been recorded. Please check the bag label and try again or use a new bag."
- Volume outside 300 to 500: **I have checked, it is correct** · A reactive onsite test: "Record as normal. Do not tell the donor. The lab will confirm."
- **Save collection record** → bag number large → **Record next collection** · **Back to queue** · On return after closing: "You have an unsaved collection record. Resume?" + **Resume** / **Discard**

**C7 Close** Summary: bags, volume, cleared, deferred, all numbers. Lists cleared donors without a bag and unsynced work; closing waits for sync. **Add a missing bag** · **Confirm and close drive**. Zero bags needs a second yes.

**C8 Handover** Destination filled in, bags ticked, count large. **Untick** to split · **Refresh destination** · **Deposited at centre** + note · **Confirm handover** → "42 bags are on their way to Kilifi" + status until received.

---
## D. Sub-regional centre
**D1 Home** Inbound, received not stored, in storage by type, expiring soon, requests. Each card opens its list.
**D2 Receive** Scan each bag; list turns green; counter "38 of 42".
- **Flag condition** on a bag → reason → quarantined · Unknown bag: "This bag is not on this handover. Set it aside. KBBF has been told."
- **Confirm receipt** → match: received. No match: shows which are missing or extra → **Count again** or **Report difference** + note → held; "KBBF has been alerted. Do not store these bags."
**D3 Store** Choose one or many → fridge → slot → temperature → **Save storage**. Amber outside 2 to 6: "Temperature 7.1°C is outside the recommended storage range. Please verify the fridge unit is operating correctly." + **Store anyway**. Below 0 or above 10: refused, choose another fridge. Missing fridge → **Ask KBBF to add one**.
**D4 Storage** Fridge view or table; filter type, fridge, days left; near expiry in amber. Row → custody timeline.
**D5 Send samples** Every stored bag without a result is already ticked, and the usual laboratory is chosen. **Send samples** → "Are the tubes in the box?" → **Yes, send them**. Leaving out a bag close to expiry asks again.
**D5b Ready to use** Bags that passed: **Print labels** → stick → **Confirm** by entering the number and type on the label. **D5c Disposal** Enter the number → **Confirm disposal**.
**D6 History** Deliveries in, samples out, and "Does every drive add up?"

---
## E. Regional lab
**E1 Home** Inbound, waiting for testing, in testing, awaiting sign-off, to dispose, expiring.
**E2 Receive samples** The list of bags whose tubes are in the box. **All here, start testing**, or mark a tube **Not here** or **Cannot be used** (with a reason). Bags straight from a drive are received as in D2.
**E2b Enter results** One test and kit, then Pass, Fail or Not clear for each tube → **Save**. **E2c Sign** Every result in sight → password → **Sign**.
**E3 Assign** Select received bags → **Send to testing**. Held and quarantined bags are listed with the reason and cannot be ticked.
**E4 Queue** Soonest expiry first. **Test next bag** → E5.
**E5 Results** Bag number, donor reference (no name), collection date. Six cards: Pass, Fail, Inconclusive; value; kit. Blood group asks for the type.
- **Save result** each · **Edit** until signed · Inconclusive: "Repeat required" + **Record repeat** · Any fail: "One or more tests have failed. Sign off all results to finalise status."
- **Equipment fault** → bag stays, admin told · **Next bag**
**E6 Sign-off** All results on one page → password → **Sign off results**. Others' results show "Only the technician who entered this result may sign it off. Contact a supervisor for an override."
- Cleared: added to stock · Rejected: next step **Go to disposal** · Type mismatch: waiting for supervisor
**E7 Disposal** Rejected bags with hours waiting → scan → **Confirm disposal**.
**E8 Stock** This lab's units by type and expiry.

---
## F. KBBF admin
**F1 Overview** Blood map · type wall · today's drives with live progress · alerts by urgency · chain summary. Every number opens its list.
**F2 Drives** Calendar, list, map. **Create drive** → details, venue pin, nurses, destination (nearest suggested), slots, types needed, photo → **Save draft** · **Publish** (lists what is missing). On a drive: **Edit**, **Assign nurses**, **Reschedule** and **Cancel** (tell booked donors; cancel refused once bags exist), **Change destination**, **View live**.
**F3 Discrepancies** Oldest first with a clock. Both lists side by side, people and times, call buttons. **Start investigation** · **Correct the count** · **Mark as lost** · **Release** · **Discard**; each needs 20+ characters and a password. Also unknown bags, sync conflicts (two versions side by side), type mismatches.
**F4 Trace** Search or scan any bag → full chain. **Print** · **Export**.
**F5 People** Donors: search by reference, phone or ID; **Reveal ID** (logged); **Suspend**; medical follow-up list. Staff: **Invite**, **Change role**, **Deactivate**, **Unlock**, **Reset second factor**, **End sessions**.
**F6 Set-up** Centres, fridges, import, templates (preview both languages, needs approval), clinical settings, alert strip, KNBTS keys.
**F7 Messages** Failed and held → **Resend** within 7 days.
**F8 Reports** Drives, stock, tests, donors, overrides, compliance. Period, region, type, centre → **Run** → **PDF**, **Excel**.
**F9 Audit** Filter by record, person, action, date; before and after highlighted. **Export** (logged).
**F10 Overrides** Reached from a record. Shows the original, the change and the consequence ("This unit will be withdrawn from stock") → reason → password → **Apply override**.

---
## G. KNBTS
**G1 National view** map, type wall, days of stock. **G2 Drives.** **G3 Test outcomes** by lab and period, totals only. **G4 Reports and overrides report.** **Create drive**, and on drives its own team created the same buttons as F2. Everything else is filter, open, **Download**.

## H. Permanent Secretary (views only)
**H1 Dashboard** Safe units now, types running short, days of stock, map, where the blood is, collected each month, next drives, centres that need help. **H2 Drives.** **H3 Centres.** **H4 Reports** → **Download PDF** · **Download Excel**.

"Days of stock left" is available units divided by a planning rate per type and region that admin sets, since the system has no hospital demand data. The screen says so.

---
## Messages
| Key | When | To |
|---|---|---|
| `donor.registered` `donor.booked` `donor.reminder` | At once, at once, 24 h before | Donor |
| `donor.cleared_to_donate` `donor.deferred` | Nurse decision | Donor |
| `donor.unit_cleared` `donor.unit_unusable` | Lab outcome; the second held until D5 | Donor |
| `donor.drive_changed` `donor.eligible_again` | Reschedule or cancel; if opted in | Donor |
| `staff.inbound` `staff.request` `staff.near_expiry` | Handover, transfer, request, daily | Centre |
| `admin.discrepancy` `admin.quarantine` `admin.unknown_bag` `admin.sync_conflict` `admin.type_mismatch` | Within 2 minutes | Admin, and the sender |
| `admin.drive_closed` `admin.hb_device` `admin.temperature` `admin.shortfall` `admin.unsigned` `admin.disposal_overdue` `admin.message_failed` `admin.locked_account` `admin.override` | Per workflow | Admin |

English wording comes from the Workflow Specification word for word. Swahili is drafted, then approved by a fluent KBBF reviewer before it can be activated. Critical admin alerts also go by SMS.

## Mkenya, the guide (D35)
| Where | What she does |
|---|---|
| First screen of a donor or staff member | One offer above the work: "Show me around" or "Not now". Made once. |
| Front page | One line, "First time?", and the visitor tour |
| Any tour | The page goes dark except the place she is talking about. Next, Back, Stop, Sheng or English. It can be carried on later, or opened at one place. |
| Public and donor pages | Her face in the corner opens Ask Mkenya: up to four questions for that page, a link to the right place, Talk to KBBF, Hide Mkenya |
| Staff | Her face in the top bar, only on pages with nothing half written. Nurses and phlebotomists: never inside a drive. |
| How it works | The day in five steps, in 3D after a press |
| Booked, queue number, gave blood, next date, empty lists | One line |
| Admin, Set-up, Mkenya | Read, correct, approve, take back. No tour for administrators. |
