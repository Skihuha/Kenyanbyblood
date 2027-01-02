# 11 · From the drive to safe stock: centres and laboratory release

> **Status, 2 January 2027: approved and built, phases 25 to 29.** KBBF answered: only the tubes go to the RBTC and the SRBTC keeps the bags (Q1, design B); bag and tubes carry the same number and nobody enters a tube (Q2). The decisions are D36 to D42 in [01](01-product-and-decisions.md), and the finished steps are described in [docs/guide](../guide/README.md). Where this plan says otherwise, they win. Three things here were **not** built, because KBBF asked for less work at the drive or because a clinician must decide: scanning each tube, removing crossmatch (Q3), and a second blood group reading (Q4).

**Status:** plan for KBBF to approve, 2 January 2027. Nothing here is built unless it says "built".
**Asked for:** carry the bag on from the phlebotomist to the SRBTC and RBTC, stop asking for blood type before the laboratory, and bring over the best of the earlier demo without changing much.

## 1. The short version
1. **Most of the chain is already built.** Handover, receipt, storage, sending to the laboratory, six tests, sign-off, stock and disposal all exist. This release corrects and completes them.
2. **Blood type comes only from the laboratory (D36).** It is asked in two places today and must go from both. Four other features quietly depend on it and must change in the same release.
3. **The biggest gap is the sample tube.** The system follows bags only, but the laboratory tests tubes. A mixed-up tube gives a safe result to the wrong bag, and today nothing would notice.
4. **One answer decides the design:** do bags travel to the RBTC, or do they wait at the SRBTC while only the tubes travel? We built the first. What we found about Kenya describes the second. See Q1.
5. **From the demo:** take the message composer next, then the drive comparison. Hospital orders come after safe stock is proven.

## 2. What happens to a bag, and what we have
| # | Step | Who | Recorded today | Missing |
|---|---|---|---|---|
| 1 | Bag linked to a cleared donor | Phlebotomist | Bag number, volume, time, scanned or typed | **Sample tubes**; needle start and end times |
| 2 | Drive closed, bags handed over | Phlebotomist or nurse | Which bags, where to, by whom | Tubes; cool-box temperature on leaving |
| 3 | Received and counted in | SRBTC (or RBTC) | Every bag scanned; missing, extra, swapped and damaged bags caught | Tubes; temperature on arrival |
| 4 | Stored | SRBTC | Fridge, slot, temperature once | Clear "not yet tested" separation from safe blood |
| 5 | Sent for testing | SRBTC | Bags, laboratory, expected arrival | A tubes-only delivery, if Q1 says so |
| 6 | Received at the laboratory | RBTC | As step 3 | Checking the tubes: label, volume, condition |
| 7 | Tested | RBTC | Six results, method, who did it, repeats | Testing in batches; equipment and kit lot; second reading of blood group |
| 8 | Signed, and the system decides | RBTC, then the database | Signatures; cleared or rejected | Nothing. This stays exactly as it is. |
| 9 | Labelled and in stock | RBTC | Stock record with type and expiry | A printed final label, scanned back against the bag |
| 10 | Rejected bags destroyed | RBTC | Confirmed by scan, alert after 48 hours | The tubes too |

### The numbers that must add up
Each drive gets one reconciliation page, for the centre, the laboratory and KBBF:

> **Collected** = at the drive + on the way + at the SRBTC + at the laboratory + quarantined + in stock + rejected, awaiting disposal + discarded (including lost and expired)

If the two sides differ, the page is red and names the bags. Tubes get the same sum.

| Measure | Why | Basis |
|---|---|---|
| Collection to receipt | Time outside a proper fridge | Measured; limit from the medical advisor |
| Receipt to result | The longest wait | One study protocol reports 3 to 14 days from sending samples [3] |
| Days left when cleared | What hospitals can really use | 35-day life less the wait. A 3 to 14 day wait alone leaves 21 to 32 days. |
| Cleared, rejected, expired, lost, as a share of collected | Waste, and where it happens | Counted |
| Temperature on leaving and arriving | Cold chain | WHO: 2 to 10°C in transport, 2 to 6°C in storage [4] |

## 3. Blood type leaves the drive (D36)
| Where | Today | Change |
|---|---|---|
| Nurse, screening | "Onsite blood type, if tested" | Removed |
| Nurse, donor profile | "Unknown, confirm onsite" | Shows a type only if a laboratory confirmed it on an earlier donation; otherwise "Found by the laboratory" |
| Phlebotomist, collection | Step 3, "Blood type" | Step removed; also from "edit bag" and "my records" |
| Saving a nurse's onsite type on the donor | `bms.set_onsite_type` | No longer called |
| Donor card, app, PDF, email | Can show an unconfirmed type | Confirmed type only; otherwise "Not yet known" |
| Statistics | "By the type found at the drive" | Laboratory-confirmed types, with the number still untyped |

**What depends on it, and would break if we only hid the boxes:**
- **Laboratory requests to an SRBTC** ask for "5 × O+". Centres hold untested blood, so this can never be answered. They become a number of units, oldest first.
- **Sending from the SRBTC** picks bags by type. It becomes first to expire, first sent.
- **The "you are skipping bags near expiry" warning** compares types, so it never fires for a bag without one. That is **already a fault today**, because the type is optional.
- **The type mismatch check** compares the laboratory with the drive. It must compare with the donor's earlier *laboratory-confirmed* type. A first-time donor then has nothing to compare with, so a second independent reading matters more (Q4).

**Kept:** "Types needed most" on a drive. It is an appeal to people who know their type, not a question to staff.

**How:** new migration only. Old onsite readings stay in the record and are no longer used or shown as the type. The server accepts and ignores a type sent by a phone that was offline during the change, so no bag is lost.

## 4. Sample tubes
Proposal, for the medical advisor to confirm:
- The phlebotomist scans the bag, then each tube. Tubes carry the **same donation number** as the bag. A different number stops the save.
- A tube is: taken → sent → received → in testing → kept or destroyed. It can also be unfit (unlabelled, leaking, too little), lost, or quarantined.
- The technician scans the tube to open its results. The system finds the bag, so nobody types a bag number at the bench.
- No usable tube means no results, and the bag cannot clear.
- The laboratory still sees no donor name.

### The two possible designs (Q1)
| | A. Bags travel (built) | B. Tubes travel, bags wait |
|---|---|---|
| SRBTC does | Store, then send bags on | Send tubes, keep bags in quarantine until the result |
| RBTC does | Tests, and holds all stock | Tests, and releases bags held elsewhere |
| Safe stock sits | At the RBTC | At the SRBTC and the RBTC |
| Good | Simple; the laboratory has both | Less cold transport; blood stays near local hospitals |
| Risk | Every bag travels, including those to be rejected | A released bag must be matched at a distance, so scan-back labelling is essential |
| Work | Add tubes to the same delivery | Also: a tube delivery, clearing a bag the laboratory does not hold, and stock at SRBTCs |

**Recommendation:** build tubes first, because both designs need them. Then confirm Q1 by following one real drive through one SRBTC and its RBTC. We expect B, because the national service's site says satellites send samples to regional centres [1].

## 5. Crossmatch (D4)
A crossmatch compares donor blood with one patient's blood. No patient exists when a bag is being cleared. Today it is one of six compulsory tests, and a failed one **rejects the bag and puts the donor on a medical hold**, as if their blood were unsafe.

**Recommendation:** five tests clear a bag; crossmatch moves to the hospital order. This is a clinical rule, so nothing changes until the medical advisor signs (Q3).

## 6. The earlier demo, feature by feature
| Demo screen | Verdict | What we do |
|---|---|---|
| Compose notification | **Take it** | Section 7 |
| Notification register | Built | Admin → Messages, with resend |
| Notification templates | Built | Keep our version: wording is previewed and approved. In the demo an edit goes live at once. |
| Participation and drive performance | **Take the idea** | Registered → attended → donated for each drive, by year and quarter, beside last year. Open on the last 12 months: on 2 January the demo shows only zeros. Every filter must change every number; the demo's sub-county does not. |
| Live inventory | Mostly built | Add one "where the blood is" row: at drives, on the way, in testing, in stock, rejected |
| "KNBTS Regulatory Sync Active" badge | **Leave out** | Our system has no such sync (D10). A screen must not claim one. |
| Bag traceability | Built | Admin → Trace; add tubes |
| Users, centres, audit log | Built | Give each administrator a named login and keep them few. A shared account makes the audit log meaningless. |
| Hospital orders | **Later** | Section 8 |
| Bedside transfusions | Later still | Needs hospitals, patients and their privacy rules |
| Haemovigilance register | **Split** | Donor reactions at the drive are useful now and are in section 4 of the national form. Patient reactions wait for hospitals. |

## 7. Message composer
**KBBF chooses who, chooses approved wording, previews, and sends by SMS, email or both.**
- **Who:** county, sub-county, last donation, drive attended, eligible now. Blood type only when laboratory-confirmed.
- **What:** invitation, thank you, or information, each from approved wording. Messages about a result or a clearance **can never be picked**. The demo lets "donor.cleared" be sent to any list, which could tell someone their blood is safe when it is not.
- **Consent:** only donors who agreed to messages about drives, checked again when sending. The demo's box that switches this off is not copied.
- **Never invited:** donors who are resting, suspended or on a medical hold. The sender sees only a total left out, never who or why.
- **Before sending:** number of people, number of texts, estimated cost, and a test to yourself. No button at zero people.
- **After:** sent, failed, and how many booked.
- Stays inside the daily SMS limit. Every SMS says how to stop.

**Waits for:** the SMS provider and sender name (D6), and a fluent reviewer for the Swahili. Until then it can be tested without sending.

## 8. Hospital orders
The approved scope says hospitals are out (01, Scope), so this needs a formal yes (Q7). If yes, the smallest useful version is:

hospital asks (type, units, urgency) → centre reserves, first to expire first → crossmatch → release → hospital confirms receipt.

It waits for the phases below, because an order is only as good as the stock behind it. Hospitals would use a patient reference, never a name.

## 9. Order of work
| Phase | Contents | Needs first | Done when |
|---|---|---|---|
| **25 Blood type** | Section 3, all of it | Nothing | No nurse or phlebotomist screen, or saved record, takes a type; a centre can send untyped bags; the near-expiry warning fires for them; a repeat donor whose laboratory type changes is held; a phone with old unsent work syncs without loss |
| **26 Tubes and delivery** | Section 4 tubes, temperatures, reconciliation page | Q1, Q2 | A swapped, missing or unfit tube is caught; a bag without a tested tube cannot clear; one full drive adds up to zero difference |
| **27 Centre and laboratory** | Design A or B, batch results, second group reading, final label, D4 | Q1, Q3, Q4 | Every combination of results still gives the right bag status; only the database clears a bag; a wrong label is refused |
| **28 Messages** | Section 7 | Q5, D6 | Nobody without consent, resting or on hold is messaged; no result wording can be chosen; a double press sends once |
| **29 Dashboards** | Drive comparison, "where the blood is", donor reactions | Q6 | Figures equal a hand count |
| **30 Hospitals** | Section 8 | Q7, and 25 to 27 live | Planned separately |

Phase 28 depends on none of 25 to 27 and can move earlier.

## 10. Questions
| # | Question | Who | Our suggestion |
|---|---|---|---|
| **Q1** ✔ | Do bags go to the RBTC, or only tubes? The same everywhere? | SRBTC and RBTC managers | **Answered: tubes only** |
| **Q2** ✔ | How many tubes, which kinds, how labelled, kept how long? | RBTC manager | **Answered: the same number as the bag.** Kinds, and how long tubes are kept, wait for the written procedure |
| **Q3** | Remove crossmatch from clearing a bag? (D4) | Medical advisor | Yes |
| **Q4** | Must two people, or two methods, agree on blood group? | Medical advisor | Yes, above all for first-time donors |
| **Q5** | Who may send messages to many donors? Does a second person approve? | KBBF | Administrators; a second approval above a number you choose |
| **Q6** | Remove "Onsite tests (optional)" from the phlebotomist too? It is in the PRD (FR-3.3), but rapid tests are reported as not permitted for transfusion screening in Kenya [3]. | KBBF, medical advisor | Yes. Donor reactions take its place. |
| **Q7** | Bring hospitals into scope? | KBBF | Yes, as phase 30 |
| **Q8** | Does any SRBTC or RBTC you use separate blood into red cells, plasma and platelets? This is out of scope now and would change stock, labels and expiry. | RBTC manager | Ask now, build later |

## 11. Sources, and how sure we are
The pages could not be opened from the build environment. These points come from **search summaries of them** and must be checked with the SRBTC and RBTC. No current Kenyan operating procedure was found. A copy from the RBTC would settle most questions.

1. [National blood service, About us](https://nbtskenya.or.ke/about-us/): satellites collect and send samples; regional centres test, group, store and distribute.
2. [Evaluation at RBTC Eldoret, 2022 to 2023](https://www.afenet-journal.net/content/article/7/24/full/): the regional centre does laboratory testing and prepares components.
3. [Walking blood bank study protocol, Kenya](https://pmc.ncbi.nlm.nih.gov/articles/PMC13365751/) and related papers on the Eldoret centre: results 3 to 14 days after samples are sent; rapid tests not permitted for transfusion screening.
4. [WHO blood cold chain manual](https://iris.who.int/server/api/core/bitstreams/1d6e2201-c68f-4158-8240-f91dd1da8db6/content): 2 to 6°C storage, 2 to 10°C transport.
5. [WHO on testing donations](https://www.who.int/teams/health-product-policy-and-standards/standards-and-specifications/blood-and-products-of-human-origin/quality-and-safety/donation-testing): infection screening before release, and ABO and RhD testing.

What the system does today was read from the code on 2 January 2027.
