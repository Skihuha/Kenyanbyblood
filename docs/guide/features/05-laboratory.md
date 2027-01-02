# 5 The laboratory

> **Provisional.** KBBF does not have the written RBTC procedure yet. This shows how the whole path works. When the procedure arrives, compare it with the table at the end and change what differs. No clinical rule was invented: the six tests and the signing rule come from KBBF's own requirements.

## 1 Receive the tubes
Open the delivery. It lists the number of each bag whose tubes should be in the box.

- **Everything is there:** press **All here, start testing**. That is all.
- **A tube is missing:** press **Not here** beside it.
- **A tube is leaking, clotted or has no label:** press **Cannot be used** and say what is wrong.
- **A tube is not on the list:** open *Check with a scanner…*, enter it, and set it aside. Do not test it. KBBF is told.

Good tubes go to testing at once. The centre is asked to send the others again.

## 2 Enter results
Choose **one test**, write the kit if you wish, then mark each tube **Pass**, **Fail** or **Not clear**. Nothing is chosen in advance. For blood group, also choose the type. Then **Save**: all the results on the sheet are saved, or none.

The six tests: HIV Ag/Ab, Hepatitis B, Hepatitis C, Syphilis, Blood group, Crossmatch.

**Not clear** brings the tube back with a *Repeat* mark. The first result is kept.

## 3 Sign
**Sign results** lists the bags whose six results are all recorded. Check them and press **Sign**. You are asked for your password if you have not entered it lately.
- You can sign only results you entered yourself.
- A signature is final. Only KBBF can correct a signed result, with a written reason, and the first one stays on record.

## 4 The system decides
| Results | The bag |
|---|---|
| Six signed passes | In stock where it is kept. That centre labels it |
| Any signed fail | Must not be used. That centre destroys it |
| Blood type differs from an earlier laboratory result for the same donor | Stops. KBBF must look |
| Something missing, unsigned or not clear | Waits |

You keep and dispose of the tubes. You do not hold the bag, unless a drive brought it straight to you.

## What to compare with the real procedure
| Point | What the system does now | Ask |
|---|---|---|
| Which tests clear a bag | Six, crossmatch included | Medical advisor (Q3) |
| Blood group | One reading, by one person | Medical advisor (Q4) |
| Results | Pass, fail, not clear | Are values or a repeat rule needed? |
| Kit and batch number | One optional box | Is it required? Expiry of the kit too? |
| Who signs | The person who tested | Does a second person check? |
| Tubes | Unlimited, known by the bag number | How many, which kinds, how long kept |
| Transport of tubes | Sent and received times | Is a temperature needed? |

*Code: `routes/rbtc.ts`, `pages/lab.tsx`, and `bms.finalise_bag` in the database. Tests: `core.test.sql`, `journey.api.test.ts` "laboratory", `pressure.api.test.ts`.*
