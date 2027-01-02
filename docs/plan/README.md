# KBBF Blood Management System: build plan

**Status:** built and tested as a test system, 22 December 2026. Not yet approved for real donors: see the launch blockers below and the open lines in [08](08-build-phases.md).
**Built from:** PRD and permissions v1.0, Data Model v1.0, Workflow Specification v1.0, the role flowcharts, the organisation chart, and a study of iamkenyanbyblood.org.

## What we are building
One web application with seven doors. Donors register, book a drive, and follow their donation. Nurses screen and collect, even without signal. Sub-regional centres keep the blood, send its sample tubes and label what passes. Regional labs test and sign off. KBBF runs it all. KNBTS and the Permanent Secretary see the national picture. Every bag can be traced from donor to result, and nobody can skip a step.

## Read in this order
| File | Answers |
|---|---|
| [01 Product and decisions](01-product-and-decisions.md) | Who uses it, what is in scope, where the source documents disagree and what we chose |
| [02 Architecture](02-architecture.md) | How the pieces fit, scale and recover |
| [03 Database](03-database.md) | Tables, state machines, jobs. Real SQL in [db/migrations](../../db/migrations), proven by [core.test.sql](../../db/tests/core.test.sql) |
| [04 API](04-api.md) | Every endpoint, its permission and its errors |
| [05 Security](05-security.md) | Logins, sessions, roles, privacy, threats |
| [06 Design system](06-design-system.md) | The website's colours, type, buttons and sections, turned into components |
| [07 Screens and flows](07-screens-and-flows.md) | Every screen, every button, and what each button does |
| [08 Build phases](08-build-phases.md) | The order of work and what "done" means |
| [09 Traceability](09-traceability.md) | Every PRD requirement mapped to a screen, a phase and a test |
| [11 Centres and laboratory release](11-centres-and-lab-release.md) | The analysis behind phases 25 to 30, from the drive to safe stock |
| [Guide](../guide/README.md) | How the finished system works: whole system, each feature, each user |

## The five ideas that hold it together
1. **The database protects the patient.** A bag cannot reach inventory without six signed passes, even if the application has a bug. This is already working SQL, not an intention.
2. **People command, the system decides.** No screen has a "mark as cleared" button for a bag. Signing the last result triggers the decision.
3. **Offline is normal.** Nurse and storage work is saved on the device first and synced safely, exactly once.
4. **Each audience has its own door to the data.** Donor pages connect through a database role that cannot read lab results at all. National systems connect through one that cannot write.
5. **It looks like Kenyan By Blood.** Same typeface, red, green and black, pill buttons and real drive photography.

## Decisions KBBF must make
Defaults are chosen so work can start. Items marked **launch blocker** must be settled before real donors use the system.

| # | Decision | Default used until answered | Needed by |
|---|---|---|---|
| D1 | Who creates drives, and what does the Permanent Secretary do? | **Answered:** KBBF and KNBTS create drives; the Permanent Secretary only views | Done |
| D2 | May a nurse clear a donor below the haemoglobin or weight threshold? | **Answered:** follow published rules, so no. Below 12.5 (F), 13.0 (M, O) or 50 kg is blocked. | Medical advisor's signature, **launch blocker** |
| D3 | How long between donations? The website still says 56 days. | **Answered:** published rule, 3 months (M), 4 months (F, O) | Medical advisor's signature, **launch blocker**; correct the website |
| D4 | Is a crossmatch meaningful before a patient exists? It normally compares donor blood with a specific recipient. | Required, as specified. One setting removes it. | Phase 8, **launch blocker** (medical advisor) |
| D5 | Approved wording for the "unable to use your donation" message, and the KBBF health line number (OQ-3) | Message is held, not sent; admin is alerted | **launch blocker** |
| D6 | SMS provider (OQ-1). Sender name approval takes time, so apply early. | Africa's Talking, behind a swappable adapter | Phase 10, **launch blocker** |
| D7 | Donors aged 16 and 17 usually have no national ID. Which document, and is guardian consent needed? | They need a passport and are told to contact KBBF otherwise | **launch blocker** (legal) |
| D8 | Health data will sit in Ireland (Supabase) and in Render's region. | **Answered for testing:** yes. Consent is collected. | Legal review, **launch blocker** |
| D9 | Do clinical staff also need a second login factor (OQ-5)? | Optional for clinical staff, mandatory for Admin, KNBTS and the Permanent Secretary | Phase 3 |
| D10 | Does KNBTS want a portal, an API, or both (OQ-4)? | Portal and read-only API; push sync switched off | Phase 9 |

OQ-2 is resolved: the system accepts KNBTS barcodes as printed and can also issue KBBF numbers. OQ-6 is handled by keeping test results at least 10 years, like the audit log, until KNBTS states otherwise.

## State of the accounts on 22 December 2026
| Item | Finding | Action |
|---|---|---|
| Supabase | Healthy, empty, Postgres 17, `eu-west-1` (Ireland). Region cannot be changed after creation. | Settle D8 before storing data |
| Supabase backups | None exist, point-in-time recovery is off | Needs a paid plan; see 02 |
| Supabase ownership | The project belongs to an organisation created through Vercel, so plan changes probably happen in Vercel billing | KBBF confirms who owns and pays |
| Supabase login settings | Public sign-up on, 6-character passwords, no CAPTCHA, no leaked-password check | Not used: the app has its own sign-in. Switch public sign-up and the automatic data API off. |
| Render | `kenyanbyblood.onrender.com` accepts connections but never answered in repeated tries of up to 90 seconds | Check the service in the dashboard; Phase 1 replaces it |
| GitHub | Public while building, at KBBF's choice | Make it private when building ends |
| Access token | A Supabase management token was shared in chat, and a read of project settings returned the project's legacy signing secret | Revoke the token and rotate the signing secret |
