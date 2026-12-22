# KBBF Blood Management System: rules for Claude Code

This system decides whether a unit of blood is safe to give to a patient. Follow `docs/plan/` to the letter.

## How to work
1. Read `docs/plan/README.md`, then the current phase in `docs/plan/08-build-phases.md`.
2. Build one phase at a time, in order. Do not start a phase until every "Done when" line of the previous one is true, with evidence (test output or screenshot).
3. Tick tasks in `08-build-phases.md` in the same commit that completes them.
4. If the plan is wrong or silent, stop and ask. Never invent a clinical rule, threshold, donor message or permission. Record the answer in `01-product-and-decisions.md`.

## Never
- Never name a test or disease (HIV, hepatitis, syphilis...) in anything a donor can see: page, SMS, email, push, API response, error or URL.
- Never set a bag to CLEARED, REJECTED or IN_INVENTORY from application code. Only `bms.finalise_bag` does that.
- Never update or delete audit rows, hard-delete a record, or edit a signed record in place.
- Never change a migration that has run on a shared database. Add a new file.
- Never enforce a permission only in the browser. Every route declares its permission; the matrix test must cover it.
- Never commit secrets. The repo is public unless told otherwise: no keys, tokens, connection strings, or real donor data, including in tests, screenshots and seeds.
- Never put health data or identity numbers in logs, URLs, analytics or error trackers.
- Never ship a button that does nothing. If the action is not built, the button is not rendered.
- Never weaken, skip or delete a test to make it pass.

## Always
- Writes go through a command handler: validate (Zod), check permission, one transaction with request context, idempotency key.
- Dates that matter to people (drive date, expiry, "today") are computed in Africa/Nairobi. Storage is UTC.
- Donor, public and sign-in text goes through `t()` and needs Swahili in `apps/web/src/lib/sw.ts`; a test checks it. Staff screens are in English.
- Each screen handles loading, empty, error, offline, no-permission and success.
- Errors say what happened and what to do next, in plain words.

## Commands
Tests need Postgres 17: `docker run -d --name kbbf-pg -e POSTGRES_PASSWORD=dev -p 5433:5432 postgres:17`
`npm run dev` · `npm run check` (types, lint, unit) · `npm run test:db` · `npm run test:api` · `npm run e2e -- --trace off` · `npm run build`
