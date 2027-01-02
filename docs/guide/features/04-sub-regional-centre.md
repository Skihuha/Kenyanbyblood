# 4 The sub-regional centre

**The centre keeps the blood. Only the tubes leave.**

## Receive
Open the delivery, enter or scan each bag, and press **Confirm receipt**. If the count differs, the screen shows which bag. **Report difference** holds the whole delivery until KBBF decides. A damaged bag is set apart as quarantined.

## Store
Choose the bags, the fridge and the temperature.

| Temperature | What happens |
|---|---|
| 2 to 6 °C | Saved |
| 0 to 2, or 6 to 10 °C | Asks you to check the fridge, then **Store anyway**. KBBF is told |
| Below 0 or above 10 °C | Refused. Use another fridge |

## Send samples
1. Open **Samples**. Every bag still waiting for a result is already ticked and your usual laboratory is chosen.
2. Put the tubes with those numbers in the box. Untick a number only if its tubes are not going.
3. Press **Send samples**, then **Yes, send them**.

The system asks again if a bag close to expiry is left behind. The tubes of one bag can never be in two boxes.

If the laboratory says tubes are **missing or unusable**, the bag comes back to this list marked **Send again**. Nothing happened to the bag.

## Storage
| You see | It means |
|---|---|
| Tubes to send | Waiting for you |
| Tubes on the way · Being tested | Wait. Do not use |
| Passed, needs a label | See [Labels](06-labels-and-disposal.md) |
| **Ready to use** | The only bags that may be used |
| Do not use | Take it out of the fridge. See [Disposal](06-labels-and-disposal.md) |

*Code: `routes/srbtc.ts`, `pages/centre.tsx`, `db/migrations/0010_sample_tubes.sql`. Permissions: `srbtc.*`.*
