# KBBF Blood Management System

Follows every unit of blood in Kenya's donation drives, from the donor's booking to the laboratory's result. **It is a test system until the launch blockers in [the plan](docs/plan/README.md) are signed off.**

| Who | What they do here |
|---|---|
| Donors | Register, book, carry a card, follow their donations (English and Swahili) |
| Nurses | Check in, screen, collect and hand over, with or without signal |
| Sub-regional centres | Receive and keep the blood, send sample tubes, label, dispose |
| Regional laboratories | Receive, test, sign. The database, not a person, releases a bag. |
| KBBF | Drives, problems, people, reports, audit |
| KNBTS | National view, and its own drives |
| Permanent Secretary | A view-only dashboard |

## Run it
Needs Node 22 and Docker.
```bash
docker run -d --name kbbf-pg -e POSTGRES_PASSWORD=dev -p 5433:5432 postgres:17
```
```bash
npm ci
```
```bash
npm run build && node --import tsx scripts/e2e-server.ts
```
Open http://localhost:8090. Accounts are `admin`, `knbts`, `ps`, `nurse1`, `sub.kilifi`, `lab.nairobi` at `@demo.kbbf.test`; the donor is `0700 100 000`. The local password is in `scripts/e2e-server.ts`. Everyone in it is invented.

## Check it
`npm run check` · `npm run test:db` · `npm run test:api` · `npm run e2e -- --trace off`

## Put a test system on Render
1. Supabase: turn off public sign-up and the automatic data API. Copy the **Session pooler** address (Project, Connect).
2. Render: **New, Blueprint**, choose this repository. It reads `render.yaml` and asks for `DATABASE_URL` and `SEED_PASSWORD` (your own, 12 or more characters). Render makes the other keys. The free plan sleeps after 15 quiet minutes; run `db/keep-awake.sql` once in Supabase to keep it awake (change the address in it to yours). Move to a paid plan before a live drive.
3. Open the address. The database fills itself with invented people. Sign in as `admin@demo.kbbf.test` with your `SEED_PASSWORD`.

For real donors, use a new empty database, set `TEST_SYSTEM=0`, leave `SEED_PASSWORD` empty, and set `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_PASSWORD`. See [.env.example](.env.example).
