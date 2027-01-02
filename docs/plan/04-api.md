# 04 API

Base `/api/v1`. JSON. Session cookie for people, API key for KNBTS systems. The routes in `apps/server/src/routes` are the reference; a generated OpenAPI page is not built yet.

## Conventions
- Every write needs `Idempotency-Key` (UUID). Paging is by cursor. Times are ISO 8601 UTC.
- Prefer verbs that match the work (`/bags/{id}/confirm-disposal`) over generic updates.
- Errors: `{ "code": "BAG_DUPLICATE", "message": "This bag ID has already been recorded.", "action": "Check the label and try again, or use a new bag.", "fields": {}, "requestId": "..." }`. `message` and `action` are translated.

| HTTP | Use |
|---|---|
| 401 | Not signed in, or the session timed out |
| 403 | Not allowed. Always logged; under KNBTS also alerted |
| 404 | Missing, or exists but is outside your scope |
| 409 | State conflict: wrong status, held, duplicate, locked |
| 422 | Input fails a rule |
| 429 | Too many attempts |

Database codes: `KB001` locked → 409 · `KB002` wrong state → 409 · `KB003` held by discrepancy → 409 · `KB004` wrong signer → 403 · `KB005` collector testing own bag → 403 · `KB010` under 16 → 422 · `KB011` donor not cleared → 409 · `KB012` drive closed → 409 · `KB013` collection time → 422 · `KB014` expired → 409 · `KB015` no nurse → 422 · `KB016` bags exist → 409.

## Permissions
`packages/shared/permissions.ts` transcribes PRD Tables C to H. Each route names one key. A route without a key fails the build. A generated test calls **every route as every role** and as a visitor, and compares with the matrix.

## Public and sign-in
| Route | Does |
|---|---|
| `GET /public/events` · `/public/events/{id}` | Active upcoming drives: date, county, types needed, slots left |
| `GET /public/centres?lat&lng` or `?county` | Centres by distance. Location is used and not stored. |
| `GET /public/impact` | Totals for the home page, cached 10 minutes |
| `POST /auth/register/start` · `/verify` · `/complete` | Phone code, then the donor record |
| `POST /auth/login` · `/email-code` · `/logout` · `/heartbeat` | Session handling |
| `POST /auth/password/forgot` · `/reset` | Same answer whether or not the account exists |
| `POST /auth/invite/accept` · `GET /auth/google` and `/auth/google/callback` · `/auth/claim` | Staff onboarding; walk-in donor claims an account |
| `GET /me` | Who I am, permissions, language, unread count |

## Donor (`DONOR`, own data only, through `bms_donor`)
| Route | Notes |
|---|---|
| `GET/PATCH /donor/profile` | Contact, county, language, preferences. Phone change needs a new code. |
| `PUT /donor/questionnaire` | New version each time |
| `GET /donor/card` · `/card.pdf` | QR contains only the donor reference |
| `GET /donor/donations` · `.pdf` · `/donations/{n}/certificate.pdf` | Neutral status words, next eligible date |
| `POST /donor/bookings` · `DELETE /donor/bookings/{id}` | Returns a warning if deferred; a hold returns "please contact KBBF" |
| `POST /donor/waitlist` · `PUT /donor/saved-events/{id}` | |
| `GET /donor/data-export` · `POST /donor/data-requests` | Data protection rights |

## Nurse (`NURSE`, assigned drives only)
| Route | Notes |
|---|---|
| `GET /nurse/events` · `/nurse/events/{id}/dashboard` · `/offline-pack` | |
| `POST /events/{id}/link` | Sends one person the registration link, by text or email |
| `POST /events/{id}/reactions` | A donor felt unwell: what happened, what was done |
| `POST /events/{id}/check-ins` | By reference, ID or booking. Assigns the queue number. |
| `POST /events/{id}/walk-ins` | Existing donor, or short registration |
| `POST /queue/{id}/start` · `/release` · `/questionnaire` | Start needs `acknowledgeDeferral` with a note when one is active |
| `POST /queue/{id}/outcome` | Readings and decision together, one transaction |
| `POST /queue/{id}/reverse-clearance` | Same session, before collection |
| `GET /bags/{id}/availability` | Under 500 ms |
| `POST /events/{id}/bags` · `PATCH /bags/{id}` | Edit only before the drive closes |
| `GET /events/{id}/summary` · `POST /events/{id}/close` | Confirms the counts the nurse saw; refused if they changed |
| `POST /events/{id}/handovers` | Bag list, destination, optional "deposited" note |

## Sub-regional (`SRBTC`, own centre)
| Route | Notes |
|---|---|
| `GET /srbtc/inbound` · `/handovers/{id}` | |
| `POST /handovers/{id}/receipt` | Scanned IDs and per-bag condition. The server compares both count and identity. |
| `POST /bags/{id}/storage` or batch | Temperature rule |
| `GET /srbtc/storage` | Filters: type, fridge, days left |
| `POST /srbtc/samples` | The bags whose tubes are leaving, and for which laboratory. Skipping near-expiry bags needs confirmation |
| `POST /srbtc/bags/{bag}/label` · `/confirm-disposal` | The number and type read from the label must match. Disposal only of a rejected or expired bag |
| `GET /srbtc/drives` · `GET /admin/tally` | Every bag of each drive, in one place each |

## Regional lab (`RBTC`, own centre)
| Route | Notes |
|---|---|
| `GET /rbtc/inbound` · `POST /rbtc/receipts` | From a drive or a sub-regional centre |
| `POST /rbtc/samples/{id}/receipt` | Every tube marked good, unfit (with a reason) or missing. Good ones go to testing |
| `POST /rbtc/results/batch` | One test, many tubes. All are saved or none |
| `POST /rbtc/results/sign-off` | The signer's own results for many bags. Asks for the password again |
| `POST /rbtc/queue` · `GET /rbtc/queue` · `/rbtc/queue/next` | Soonest expiry first |
| `POST /bags/{id}/results` · `PATCH /results/{id}` | Edit only before sign-off, own results |
| `POST /results/{id}/repeat` | For inconclusive |
| `POST /bags/{id}/sign-off` | Signs own results listed by ID. Asks for the password again. |
| `POST /bags/{id}/quarantine` · `/confirm-disposal` | |

## Admin (`KBBF_ADMIN`)
| Area | Routes |
|---|---|
| Overview | `GET /admin/overview` · `/admin/map` · `/admin/alerts` |
| Drives | CRUD on drafts, `/activate` `/cancel` `/reschedule`, nurses, slots, `/destination` |
| Discrepancies | `GET /discrepancies`, `POST /{id}/investigate` `/resolve` |
| Bags | `GET /bags/{id}/trace` · `/quarantine/release` · `/confirm-blood-type` · supplementary handover |
| Overrides | `POST /results/{id}/override` · `/queue/{id}/override` (20+ character reason, password again) |
| People | Donors: find, view, suspend. Staff: invite, role, centre, deactivate, unlock, end sessions |
| Set-up | Centres, fridges, templates, clinical settings, KNBTS keys |
| Records | `GET /audit` · `/reports/*` · `POST /exports` · failed messages and `/resend` (within 7 days) |

## Oversight
| Route | Role |
|---|---|
| `GET /oversight/inventory` `/drives` `/tests` `/shortages` `/compliance` `/reports` | `KNBTS`, `PS_OVERSIGHT`, admin |
| `GET /knbts/v1/inventory?blood_type&centre&status` · `/drives` · `/test-outcomes` | KNBTS API key, `bms_knbts` connection |

Any non-GET by the Permanent Secretary or with a KNBTS key returns 403 and is logged. KNBTS staff may write only to drives their team created. Signing out and changing one's own password are the only exceptions. The final list of routes is the code: every route declares its permission and a test covers each one.

## Live events
`GET /api/v1/stream` sends `{topic, id}` for topics the role may see: `queue:{event}`, `inbound:{centre}`, `lab:{centre}`, `alerts`, `inventory`. It never carries names or results.

## Messages to many donors, and drive results
| Endpoint | Notes |
|---|---|
| `GET /admin/campaigns` | Approved kinds, drives to choose from, what was sent and how many booked |
| `POST /admin/campaigns/preview` · `/test` | Numbers and wording; a test to yourself |
| `POST /admin/campaigns` | Sends. `people` must equal what was previewed. Asks for the password again |
| `GET /oversight/drives?from&to&county&sub` | Registered, came, gave, beside a year earlier, and where the blood is |
