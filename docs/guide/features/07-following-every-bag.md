# 7 Following every bag

## Trace (KBBF)
Enter a bag number and see its whole life on one page: screening, collection, a donor who felt unwell, handover, storage, each time its tubes were sent, every result and who signed, and where it is now.

## Does every drive add up?
In the centre's **History**, and for KBBF under **Issues**. For each drive:

> Collected = at the drive + on the way + in storage + being tested + passed + quarantined + to dispose of + destroyed + lost

People who gave and bags recorded are counted separately, so each checks the other. A drive that does not add up is red and says by how much.

## Issues (KBBF)
| Issue | What KBBF can do |
|---|---|
| The count differs | Correct the count, or mark a bag as lost |
| An unknown bag or tube | Investigate. It must not be used |
| A damaged bag | Release it or destroy it |
| Two laboratory results disagree on blood type | Confirm the new one |
| Two phones recorded the same bag | Keep it or void it |

Each needs a written reason.

## Audit (KBBF)
Every change, with who and when. It can be searched and cannot be edited, even by an administrator. Refused attempts are listed too.

*Code: `bms.drive_tally`, `routes/admin.ts`, `trace.tsx`. Permissions: `admin.trace`, `admin.discrepancies`, `admin.audit`.*
