# From practice to real

Everything here is done in the Render dashboard, on the service, under **Environment**. Keys never go in the repository or in a chat.

## 1. Google sign-in (about 10 minutes)
1. Open [Google Cloud credentials](https://console.cloud.google.com/apis/credentials) and create a project called KBBF.
2. On the consent screen choose **External**, fill in the name and support email, then press **Publish app**. The app asks Google only for name and email.
3. Create credentials, **OAuth client ID**, **Web application**. Under *Authorised redirect URIs* add your address followed by `/api/v1/auth/google/callback`, for example `https://kbbf-bms-test.onrender.com/api/v1/auth/google/callback`.
4. In Render add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `PUBLIC_URL` (your address, without a slash at the end). The Google button appears by itself.

## 2. Email, for donor cards and sign-in codes
1. Make an account at [resend.com](https://resend.com) and verify `iamkenyanbyblood.org` with the DNS records it gives you.
2. In Render add `EMAIL_PROVIDER=resend`, `EMAIL_RESEND_API_KEY` and `EMAIL_FROM`, for example `Kenyan By Blood <damu@iamkenyanbyblood.org>`.

In Resend give the API key **Sending access** only. Before you save on a practice system, know that a KBBF, KNBTS or Permanent Secretary account with a real email will then be asked for a code sent to that address. The invented `.test` accounts keep their password alone.

To test: register with your own email, pre-register for a drive, and look for "you are booked". Failures and the reason show under **Messages** in the KBBF account.

Until this is done, donor cards show in the system but no email leaves it, and administrators, KNBTS and the Permanent Secretary sign in with a password alone.

## 3. SMS (can follow later)
An [Africa's Talking](https://africastalking.com) account gives `SMS_PROVIDER=africastalking`, `SMS_AT_USERNAME`, `SMS_AT_API_KEY` and `SMS_AT_SENDER_ID`. Until then phone numbers are taken as typed (decision D19).

## 4. Start empty
Set all of these together, then save once:

| Name | Value |
|---|---|
| `TEST_SYSTEM` | `0` |
| `SEED_PASSWORD` | delete it |
| `FIRST_ADMIN_EMAIL` | your work email |
| `FIRST_ADMIN_PASSWORD` | 12 or more characters |
| `START_FRESH` | a new word with the date, for example `launch-2027-01-05` |

The practice data is moved to schemas ending `_practice_…` and closed. It is not deleted. All tables are created again, empty. If an administrator's email or password is missing, nothing is moved and the running system stays as it was.

Then sign in, delete `FIRST_ADMIN_PASSWORD`, and in the system: **Set-up** add the centres, the medical advisor's approval and the WhatsApp channel link; **People** invite nurses, phlebotomists and centre staff; **Drives** create the first drive.

## 5. Before the first real donor
- A medical advisor approves the screening rules in Set-up.
- A lawyer confirms that donor data may be stored in Ireland, and KBBF registers with the Office of the Data Protection Commissioner.
- A fluent speaker approves the Swahili.
- Paid Render and Supabase plans: the free ones have no daily backup, and free Render only stays awake through `db/keep-awake.sql`. It allows 750 hours a month for all free services together, and one that never sleeps uses 744, so keep no second free service running beside it. On the paid plan, stop the job with the line at the top of that file. Restore a backup once, to prove that it works.
- An independent security test.
- One pilot drive with paper beside the system, comparing every bag.

## KBBF's past drives
Starting fresh empties the system, so upload the drive workbook again afterwards: **Past drives**, then **Upload workbook**, check the totals, then **Add**. Then fill in the missing sub-counties from the **No sub-county** tab.
