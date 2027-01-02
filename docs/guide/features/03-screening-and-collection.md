# 3 Screening and collection

## The nurse
1. **Call next donor.** The lowest number, and two nurses never get the same person.
2. Review the health answers. Anything to ask about is marked.
3. Enter haemoglobin, blood pressure, pulse and weight. Green is inside the limit, red is outside.
4. **Clear to donate**, or **Defer** with a reason and a date.

If a reading is outside the limit, or the donor gave blood too recently, **Clear to donate** stays off and says why.

## The phlebotomist
1. Choose a cleared donor.
2. Put the same number on the bag and its tubes.
3. Enter the bag number (type it or use the camera), the volume and the time.
4. **Save collection record.**

**Not asked:** blood type, and the tubes. A box called *Add a note or an onsite test (optional)* is closed until someone opens it.

## If the donor feels unwell
Look after them first. Then, beside the bag, press **Felt unwell?** and write what happened and what you did. KBBF is told and calls the donor. It needs a connection, and it cannot be changed afterwards.

## Closing
**Close collection** shows bags, litres and people who gave. If a cleared donor has no bag, or a phone still has unsent work, it says so first. Then the **Handover** lists the bags that leave.

*Code: `routes/nurse.ts`, `pages/nurse.tsx`, limits in `packages/shared/src/rules.ts` and the database. Tests: `journey.api.test.ts`, `core.test.sql`.*
