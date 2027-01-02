# The whole system

One bag of blood, from a person's arm to a labelled unit that is safe to use. Each step has one person responsible, and the next step cannot start until it is done.

## The path of a bag
```mermaid
flowchart LR
  A[Donor registers] --> B[Nurse checks and clears]
  B --> C[Phlebotomist collects<br/>bag and tubes, one number]
  C --> D[Bags and tubes<br/>go to the SRBTC]
  D --> E[SRBTC stores the bag]
  E -- tubes only --> F[RBTC tests the tubes]
  E -. the bag stays .-> G{Result}
  F --> G
  G -- six signed passes --> H[SRBTC labels it<br/>Ready to use]
  G -- any fail --> I[SRBTC destroys it<br/>and confirms]
```

| Step | Who | What they do | What the system calls the bag |
|---|---|---|---|
| 1 | Donor | Registers by link, online, or with a nurse | |
| 2 | Nurse | Reviews the answers, takes readings, clears or asks to rest | |
| 3 | Phlebotomist | Takes blood. Puts the **same number** on the bag and its tubes, and enters it once | At the drive |
| 4 | Nurse or phlebotomist | Closes the drive, which hands the bags over | On the way |
| 5 | SRBTC | Counts the bags in | Received |
| 6 | SRBTC | Puts them in a fridge and writes the temperature | In storage |
| 7 | SRBTC | Sends the **tubes** to the RBTC. The bag does not move | In storage, tubes on the way |
| 8 | RBTC | Receives the tubes | In testing |
| 9 | RBTC | Enters and signs six results | |
| 10 | **The system** | Decides. Nobody can press "safe" | In stock, or rejected |
| 11 | SRBTC | Labels a good bag, or destroys a rejected one | Ready to use, or destroyed |

Some drives bring their blood straight to an RBTC. Then the RBTC does steps 5 and 11 too.

## Five rules that never bend
1. **Blood type comes only from the laboratory.** Nobody at a drive is asked for it.
2. **One number.** The bag and its tubes share it, so nobody enters a tube.
3. **The database decides if a bag is safe:** six signed passes, signed by the person who tested. No screen, person or administrator can skip it.
4. **Donors are never told a test or a disease.** A donor whose blood could not be used is asked to call, in confidence.
5. **Nothing is deleted.** Every change keeps who, when and why.

## Who sees what
| | Donor's name | Health answers | Test results | Blood type | National totals |
|---|---|---|---|---|---|
| Donor | Own | Own | Never | Own, once confirmed | No |
| Nurse | Yes, own drives | Yes, own drives | No | Once confirmed | No |
| Phlebotomist | Yes, own drives | No | No | Once confirmed | No |
| SRBTC | No | No | Only "passed" or "do not use" | Of bags that passed | No |
| RBTC | No, a donor number | No | Yes, bags it tests | Yes | No |
| KBBF | Yes | Yes | Yes | Yes | Yes |
| KNBTS | No | No | Totals | Totals | Yes |
| Permanent Secretary | No | No | Totals | Totals | Yes |

## What is not finished
| Waiting for | Who decides |
|---|---|
| The written RBTC procedure. What is here is provisional | RBTC manager |
| Whether crossmatch stays one of the six tests | Medical advisor |
| Whether blood group needs two readings | Medical advisor |
| Whether a large message needs a second person's approval | KBBF |
| Rapid tests at the drive: keep or remove | KBBF and medical advisor |
| An SMS account. Until then texts are written but not sent | KBBF |
| Hospital orders | KBBF, if hospitals come into scope |

The full list before real donors: [launch blockers](../plan/README.md#decisions-kbbf-must-make) and [go-live](../go-live.md).
