# 9 Messages

## Sent by the system
| When | To |
|---|---|
| Registered, booked, the day before, drive changed, a place is free | Donor |
| Asked to rest, can give again, after giving (donor card) | Donor |
| Blood added to the supply, or unable to be used | Donor. The second is held until KBBF approves its words |
| Bags or samples arriving, results ready, near expiry, disposal late | Centre or laboratory |
| Anything needing a decision | KBBF |

## Write to many donors (KBBF)
**Messages → Write to donors.**
1. **What:** an invitation to a drive, or "blood is needed now". Only approved wording can be chosen.
2. **Who:** county, sub-county, when they last gave, a drive they came to, or a blood type a laboratory confirmed.
3. **How:** text or email.
4. **See who gets it:** how many people, how many were left out, how many texts to pay for, and the exact words in both languages. **Send me a test** if you like.
5. **Send.** You may be asked for your password.

Afterwards the list shows sent, failed, not sent, and how many booked.

**The system always leaves out** donors who did not agree to messages, cannot give blood on that day, are suspended, or are already registered for that drive. It gives one total and never says who or why. It checks consent again at the moment of sending.

**It will not** send a result or a clearance this way, send more texts than the daily limit (2,000 at first), or send twice after a double press. Every message says how to stop.

**Cost.** It counts texts, not shillings, because the price per text is not known yet.

## Wording
**Set-up → Wording.** Each message has an English and a Swahili version. A change is saved as a draft and is used only after an administrator approves it. **The two new messages to many donors start unapproved.** The Swahili needs a fluent reader first.

*Code: `notify.ts`, `worker.ts`, `routes/campaigns.ts`. Permission: `admin.messages`. Test: `campaigns.api.test.ts`.*
