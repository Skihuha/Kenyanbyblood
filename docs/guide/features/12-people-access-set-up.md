# 12 People, access and set-up

**Used by:** KBBF.

- **People → Staff.** Invite a person, choose their one role, and for centre staff their centre. Everyone has their own login. **Never share one:** the record would show the wrong name.
- **People → Donors.** Find a donor, correct details, answer data requests, follow up in confidence.
- **Set-up → Centres.** Centres, their fridges, and the laboratory each SRBTC usually sends to.
- **Set-up → Clinical.** Limits for haemoglobin, weight, blood pressure and time between donations. A change needs a written reason and shows when a medical advisor approved it. The lowest safe limits are also fixed in the database.
- **Set-up → Wording, Planning, Site, Keys.** Messages, weekly needs, public details, and read-only keys for KNBTS.

Every permission is in one file, [`permissions.ts`](../../../packages/shared/src/permissions.ts), and a test tries every action as every role.
