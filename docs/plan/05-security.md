# 05 Security and privacy

## Sign-in
The browser never talks to Supabase. The server checks credentials with Supabase Auth, then issues its own session. No Supabase key or token reaches the browser.

| | Donor | Nurse, SRBTC, RBTC | Admin, KNBTS, PS |
|---|---|---|---|
| Identifier | Phone | Email | Email |
| Password | 10+, checked against known leaks | 12+, same check | 12+, same check |
| Second factor | SMS code for new phone and reset | Authenticator, optional (D9) | Authenticator, mandatory at first sign-in, recovery codes |
| Idle limit | 30 days (60 minutes for card and history on shared devices: "This is not my phone") | **30 minutes** | **60 minutes** |
| Absolute limit | 90 days | 12 hours | 12 hours |
| Account creation | Self, or claim a walk-in record by phone code | Admin invitation, link valid 48 h | Admin invitation |

- Cookie: `__Host-kbbf`, HttpOnly, Secure, SameSite=Lax, random 256-bit value, stored hashed. Writes also need a custom header, and the origin is checked.
- Real use extends the session; background refresh does not. A warning shows 2 minutes before timeout. Drafts survive.
- **Five failures lock the account for 15 minutes** and alert admin. Attempts are also limited per address and per device. Messages never reveal whether an account exists.
- Role change, deactivation or password change ends all sessions at once.
- Password is asked again for: signing results, overrides, resolving discrepancies, exports, role changes.
- Every sign-in, sign-out, timeout and failure is logged with address and device type.

**Known gap.** Supabase's own login endpoint is public, and the hook that would count failures there needs a Team plan. A token from it is useless here, because the API accepts only its own sessions, but it could be used to test passwords. Supabase CAPTCHA, its rate limits and leaked-password checks reduce this. Reconsider if the plan is upgraded.

Supabase settings applied in Phase 3: public sign-up off · minimum password 10 (the server enforces 12 for staff) · leaked-password check on · CAPTCHA on · site URL set to the real domain · automatic data API off.

## Authorisation: four walls
1. **Route:** permission key checked on the server, tested for every role.
2. **Scope:** the query is limited to my drive, my centre or me.
3. **Database:** separate roles and row-level security.
4. **State:** transitions and locks.

The interface hides what you cannot do, but only for clarity.

## Special rules
| Rule | How |
|---|---|
| SR-1 immutable after handover | Locks in the database; admin adds a supplementary record |
| SR-2 same-person sign-off | `KB004`; override by an admin assigned to that lab, reason stored for good |
| SR-3 donor identity | ID, phone and email only to the donor and admin. Nurses get name, type and flags. Admin sees the ID masked; "Reveal" is logged. |
| SR-4 nurse and lab never the same | One role per account, plus `KB005` |
| SR-5 KNBTS read-only | Refused before routing, plus a database role without write rights |

## Protecting donors
- **No result ever reaches a donor surface.** Donor pages use a database role that cannot read lab tables, `rejection_reason` or `medical_hold`. "Rejected" and "expired" look the same. A test scans every donor API response, template and translation file for forbidden terms.
- A hold or flag must not be guessable from wording. "Please contact KBBF" is also used for ordinary data problems.
- The QR code holds only the donor reference, and is useless without a staff login.
- SMS shows no health detail and no full link to records.
- Location for "find a centre" is used once and not stored.

## Personal data
| Topic | Rule |
|---|---|
| In transit | TLS 1.2+, HSTS |
| At rest | AES-256 disk encryption by the hosts, plus AES-256-GCM on ID numbers with a key held only by the server, versioned for rotation |
| Exports | Pseudonymous by default, with a different key per export; fewer than 5 people in a group are shown as "<5" |
| Logs | IDs only |
| Files | Private bucket, links valid 5 minutes |
| Consent | Three separate choices at registration: processing health data (required), storage outside Kenya (required while hosted abroad), messages about future drives (optional). Version and time stored. |
| Donor rights | View, correct, export, request erasure. Clinical records under legal retention are kept and the donor is told why. |

**Before launch, KBBF's lawyer must confirm:** registration with the Office of the Data Protection Commissioner; an impact assessment; the legal basis and safeguards for storing health data in Ireland and processing it on Render; contracts with Supabase, Render, and the SMS and email providers; the breach notification process; rules for 16 and 17 year olds. Legal commentary on the ODPC's guidance says foreign cloud hosting counts as a transfer and that EU compliance alone should not be assumed sufficient for health data.

## Threats
| Threat | Answer |
|---|---|
| Lost nurse phone | 30-minute limit, encrypted queue, little cached data, admin ends the session |
| Shared tablet | Clear name and photo in the header, one-tap "Switch nurse", every action attributed |
| Swapped or duplicate bag | Identity compared at each receipt, unique ID, mismatch holds the batch |
| Tampering with a result | Locks, audit, nightly seal, override alerts |
| Dishonest admin | Overrides are listed in a monthly report KNBTS sees. Admin cannot enter test results. |
| Password guessing, code flooding | Lockout, limits, CAPTCHA, 5 tries per code, daily SMS cap per number and in total |
| Injected content | React escaping, strict content policy, no inline scripts, parameterised SQL |
| Stolen server keys | Host secret store only, separate per environment, rotation guide, limited database roles |
| Vulnerable packages | Lockfile, automated updates, audit in CI |

## Secrets
Names only, in `.env.example`. Values live in Render.
`DATABASE_URL_STAFF` `DATABASE_URL_DONOR` `DATABASE_URL_KNBTS` `DATABASE_URL_MIGRATE` (deploy step only) `SUPABASE_URL` `SUPABASE_PUBLISHABLE_KEY` `SUPABASE_SECRET_KEY` `SESSION_PEPPER` `ID_ENCRYPTION_KEYS` `ID_HASH_KEY` `CAPTCHA_SECRET` `SMS_*` `EMAIL_*` `BACKUP_*`

Losing `ID_ENCRYPTION_KEYS` makes ID numbers unreadable for good. Two KBBF officers keep sealed copies.

**Do now:** revoke the Supabase access token that was shared in chat, and rotate the project's legacy JWT secret. The project is empty, so both are free of side effects today.
