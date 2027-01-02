# 09 Traceability

The planned `FR-x.y` tags on tests are not in place: tests are named by what they prove. Tagging each one is open work before launch.

| Requirement | Screen | Phase |
|---|---|---|
| FR-1.1 register · FR-1.2 donor ID and card | B1, B3, C3 | 4, 6 |
| FR-1.3 pre-register | B4 | 4 |
| FR-1.4 profile to nurse · 1.5 readings · 1.6 clear or defer · 1.7 reason and wait | C4, C5 | 6 |
| FR-1.8 history and summaries | B6 | 4, complete in 8 |
| FR-1.9 preferred location | B7 | 4 |
| FR-1.10 M-Pesa | out of scope | |
| FR-2.1 create drive | F2 | 5 |
| FR-2.2 assigned drives only · 2.3 live queue | C1, C2 | 6 |
| FR-2.4 close · 2.5 nearest centre | C7, C8 | 7 |
| FR-2.6 live map | F1 | 9 |
| FR-3.1 bag details · 3.2 unique · 3.3 onsite tests · 3.4 link to drive | C6 | 6 |
| FR-3.5 summary · 3.6 digital handover | C7, C8 | 7 |
| FR-4.1 notify · 4.2 scan receipt · 4.3 mismatch | D1, D2, F3 | 7 |
| FR-4.4 storage · 4.5 stock update · 4.6 monitor | D3, D4 | 7 |
| FR-4.7 select by type · 4.8 log transfer | D5. Replaced by D37: tubes are sent, by bag number, and there is no type before the result | 26 |
| FR-5.1 notify · 5.2 receipt check · 5.3 assign | E1 to E3 | 8 |
| FR-5.4 six results · 5.5 clear or reject · 5.7 next bag | E4 to E6 | 8 |
| FR-5.6 notify donor on rejection | message, B6 | 8, live in 10 |
| FR-5.8 stock · 5.9 chain · 5.10 publish | E8, F4, G1 | 8, 9 |
| FR-6.1 registered · 6.2 booked · 6.3 cleared · 6.4 deferred | messages | 4, 6, live in 10 |
| FR-6.5 discrepancy alert | F3 | 7 |
| FR-6.6 neutral rejection · 6.7 cleared | messages | 8, live in 10 |
| NFR performance, 500 users | | 1, 6, 11 |
| NFR availability, offline, backup, recovery | | 6, 11 |
| NFR security: MFA, RBAC, sessions, lockout | | 3 |
| NFR audit, 10 years, chain, locked results | F4, F9 | 2, 8 |
| NFR 5.5-inch use, Swahili, plain errors, WCAG AA | all | every phase |
| NFR scale | | 2, 11 |
| NFR REST API for KNBTS · SMS networks | G | 9, 10 |
| NFR HL7 FHIR ("should support for future") | not built; inventory and result names are kept mappable | after MVP |
| SR-1 · SR-2 · SR-3 · SR-4 · SR-5 | | 7 · 8 · 3 · 2 · 3 and 9 |

## Workflow coverage
WF-1 → Phase 4 · WF-2, WF-3 → 6 · WF-4, WF-5 → 7 · WF-6, WF-7 → 8 · Appendix A.1 → 6 · A.2 → 7 · A.3 → 3 · A.4 → 3 and 10 · A.5 → 8. Each edge-case bullet becomes one named test. The main edge cases are tested; a one-to-one list against the workflow document is open work before launch.

## Flowchart coverage
Donor flows 1 to 7 → A2 to A4, B1 to B6, C3 to C6. Nurse NF1 to NF4 → C. SRBTC SF1 to SF3 → D. RBTC RF1 to RF3 → E. KNBTS KF1 to KF5 → G. The Permanent Secretary's viewing flows → H; approvals and directives were withdrawn (D1).
