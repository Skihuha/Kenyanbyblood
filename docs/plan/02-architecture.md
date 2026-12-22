# 02 Architecture

## Shape
```
 Phone / tablet / desktop                         Render (one region)                 Supabase (eu-west-1)
┌──────────────────────────┐   HTTPS, one     ┌──────────────────────────┐        ┌───────────────────────────┐
│ React app (installable)  │   origin         │ web: Fastify             │  TLS   │ Postgres 17               │
│  public · donor · nurse  ├─────────────────▶│  serves app + /api/v1    ├───────▶│  bms (private schema)     │
│  srbtc · rbtc · admin    │◀── live events ──│  permission check        │        │  donor_api, knbts_api     │
│  knbts · ps              │                  │  command handlers        │        │  triggers, audit, RLS     │
│ Encrypted offline queue  │                  ├──────────────────────────┤        ├───────────────────────────┤
└──────────────────────────┘                  │ worker: same code        ├───────▶│ Auth (server-side only)   │
                                              │  messages, jobs, exports │        │ Storage (private files)   │
      KNBTS systems ── read-only API key ────▶│                          │        └───────────────────────────┘
                                              └────────┬─────────────────┘
                                                       └──▶ SMS provider · Email provider
```

## Choices and why
| Area | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere, strict mode, Node 22 | One language; validation rules shared by form, API and offline queue |
| Front end | React + Vite, React Router, TanStack Query, Tailwind, shadcn/ui, Red Hat Display | Tailwind and shadcn are what the KBBF website uses, so its look transfers directly. A client app rather than Next.js, because nurses must work with no server in reach. |
| Offline | Service worker (Workbox) and IndexedDB (Dexie) | Works on Android and iOS browsers without an app store |
| API | Fastify, Zod schemas, generated OpenAPI | Small, fast, and the KNBTS contract writes itself |
| Database access | `postgres` driver with typed SQL (Kysely) | Transactions and context are explicit. No ORM hides what is written. |
| Jobs | Postgres queue (`FOR UPDATE SKIP LOCKED`) in a worker | No extra service. A message is queued in the same transaction as the event that caused it, so neither is lost. |
| Live updates | Server-sent events fed by `LISTEN/NOTIFY`, falling back to polling every 30 s | Meets the 60-second rule. Events carry only IDs; the screen refetches through the permission check. |
| Charts, maps, scanning | Recharts · MapLibre with OpenStreetMap-based tiles · native barcode API with a ZXing fallback | No per-view fees. Tile provider is chosen in Phase 4. |
| Tests | Vitest, real Postgres, Playwright, axe, k6 | |

Pin exact versions with the lockfile at install time.

**Rejected:** browser talking straight to Supabase (rules would live in the client and SR-5 could not log refusals); microservices (seven roles, one database, a small team); native apps (two more codebases before the first drive).

## Repository
```
apps/web/src/{app,features/{public,auth,donor,nurse,srbtc,rbtc,admin,knbts,ps},components/ui,components/brand,offline,i18n}
apps/server/src/{http,commands,queries,auth,jobs,notifications,db}   entrypoints: web.ts, worker.ts
packages/shared/src/{schemas,permissions.ts,statuses.ts,rules/{eligibility,screening,expiry}.ts,errors.ts}
supabase/{migrations,tests,seed.sql}
e2e/   docs/plan/   render.yaml   .github/workflows/ci.yml
```

## How one write happens
1. The screen validates with the shared schema and creates an idempotency key.
2. `POST /api/v1/...`. The server resolves the session, then checks the permission.
3. The server stores the key in `commands`. A repeated key returns the first answer without repeating the work. The same key with a different body is refused.
4. One transaction: set `app.user_id`, `app.role`, `app.centre_id`, `app.session_id`, `app.ip` with `SET LOCAL`; run the business rules; write; queue messages; notify listeners.
5. Triggers check the state machine and write the audit entry. If anything fails, everything rolls back.
6. Known database codes (`KB001` to `KB016`) become plain-language errors.

## Offline
| Works offline | Needs a connection |
|---|---|
| Nurse: queue, check-in, walk-in, screening, collection, handover. SRBTC: receipt, storage. Donor: fill the registration form, view a saved card. | Lab sign-off, discrepancy decisions, all admin, reports |

- "Prepare this drive for offline" downloads the event, slots and expected donors: name, reference, blood type, flags, deferral date. No ID numbers or phone numbers.
- Each action is an encrypted command with a device-generated UUID, a client time and its dependencies (walk-in → screening → bag → handover).
- The encryption key cannot be exported from the browser and is destroyed at logout. Logout is refused while unsynced work exists, unless an admin code is given. This protects a lost, locked device; it does not protect one that is unlocked and signed in.
- Sync runs oldest first, stops a chain at its first failure, and continues other chains.
- Outcomes: **accepted**; **already done** (retry); **needs a fix** (nurse sees what and why); **conflict** (both versions kept in `discrepancies`, admin alerted).
- An offline walk-in lookup matches the donor reference by QR. A national ID typed offline is resolved on sync.
- The record counts as handed over only after sync. The screen shows "Saved on this device" until then, never "Sent".
- If the 30 minutes lapse while offline, the nurse signs in again before sync. Nothing queued is lost.
- iOS may clear stored data for sites that are not installed. Nurses install the app to the home screen, and the app requests persistent storage and warns if refused.

## Environments
| | Database | Web | Data |
|---|---|---|---|
| Local | Supabase CLI or plain Postgres 17 | localhost | Fake seed |
| Staging | A second Supabase project | Second Render service | Fake seed, messages captured not sent |
| Production | The existing project | The existing Render service | Real |

Production is never used for testing. CI runs on every push: types, lint, unit, database, API, browser, build, dependency audit, secret scan. Merge to `main` deploys staging. Production is a manual approval. Migrations run before the new code starts and must work with the version still running (add first, remove a release later).

## Scale
| Target | How it is met | Proof |
|---|---|---|
| 500 users at once | Stateless web instances behind Render; transaction-mode pooling for queries, one session-mode connection per instance for `LISTEN` | k6 test, Phase 11 |
| 400 drives a year, 5M donors, 10M bags | Mandatory indexes, keyset paging (never offset), monthly audit partitions | Load a synthetic 5M-donor set in staging and check query plans |
| Scan answer under 500 ms | Primary-key lookup; the web region is as near the database as Render offers | Measured in e2e and production |
| Pages under 2 s on 3G | Route-level splitting, first load under 200 KB compressed per portal, responsive AVIF/WebP images, cached shell | Lighthouse on throttled 3G in CI |

Database and web server should be close together. Supabase is in Ireland. Check the Render service's region; if it is not in Europe, create a new service in Frankfurt.

## Hosting needs
A free Render service sleeps after 15 minutes and takes about a minute to wake, and background workers have no free plan. Neither suits a live drive. Use a paid web instance (two in drive season) and a paid worker.

## Backup and recovery
Targets: lose at most 1 hour, recover within 4 hours, keep daily backups 90 days.

| Layer | Setting |
|---|---|
| Point-in-time recovery | Supabase paid plan plus the add-on: worst case two minutes lost, listed at $100 a month per 7 days kept |
| Daily backup for 90 days | Paid plans keep only 7 days (Pro) or 14 (Team), so the worker runs an encrypted `pg_dump` nightly to a bucket with a different provider |
| Restore drill | Full restore to staging before launch and every quarter, timed, result recorded |
| Audit log | Kept 10 years. Partitions older than two years are copied to locked storage, verified by checksum, and stay queryable |

## Watching it
Structured logs with a request ID and no personal data. Uptime check on `/healthz` (process) and `/readyz` (database, worker heartbeat). Alerts for: worker silent 2 minutes, message older than 60 s still queued, any 5xx burst, any refused write under a KNBTS login, backup missed, sync failures.
