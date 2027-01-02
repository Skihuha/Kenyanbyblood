# 6 Labels and disposal

Done by whoever holds the bag: usually the SRBTC, or the RBTC for blood brought straight to it.

## Label a bag that passed
1. Open **Ready to use**. Under **To label**, press **Print**.
2. Stick each label on the bag with the same number.
3. Press **Confirm** and enter the number and the blood type **you read on the label**.

If they do not match the bag, the system refuses and says to take the label off. Only then does the bag count as **Ready to use**. Use the ones that expire first.

The label shows the number, blood type, volume, last day of use and how to keep it. It says *Crossmatch before transfusion*. It is a simple printed label; the national label format is still to be agreed.

## Destroy a bag that did not pass
1. Open **Disposal**.
2. Enter the number on the bag.
3. Destroy it by the biohazard protocol, then press **Confirm disposal**.

It stays on the list until a named person confirms. After 48 hours KBBF and the centre are reminded. Units that expired in stock appear here too.

The centre is told only that the bag must not be used, never which test.

*Code: `units.ts` on the server, `units.tsx` on the screen. Permissions: `srbtc.label`, `srbtc.dispose`, `rbtc.label`, `rbtc.dispose`.*
