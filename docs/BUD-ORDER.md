# When one bud blocks a whole branch

[Watch #390 and its parent #341 grow in two copies of the ocean](bud-order.html). Choose **Blockage** to see the first failed placement. Select cell 3 and follow its fate in both copies. The numbers follow the order of the original plan even when the physical mesh grows in a different order.

[![A fang on the right supports two more cells. The animal on the left never builds that branch.](images/bud-order.jpg)](bud-order.html)

In a new world, open **Ecosystem → Find an organism → Development → Grew around a blocked bud**. Follow a match and look for the dashed lilac rings on **Living**. The number beside an organ here is its current cell number. The finder follows the cells that got to grow first. It can still find the animal after the delayed bud has grown or expired. It stops matching when the last marked cell is lost.

## What a change of order buys

At tick 5,690, #390 paid 177.27 energy for nine cells. Its third fang failed its placement check at 5,794. In the original run a neighboring body obstructed the site. At 5,853 that fang ran out of time. A chloroplast and a second fang needed it for support, so neither of those could grow.

In the second copy, four other cells took their turns. The original fang found room at 5,984 and its dependents emerged at 6,036 and 6,088. By 6,148 all nine had matured. The price was identical. The result is different in its parent. In #341, the two final braces start 59 ticks earlier but the obstructed brace never fits. Both copies finish with eight of nine.

These are selected cases from a 4× Archipelago, seed 1321, rules 143. Each comparison forks the original world one tick before the purchase. Only that one animal's growth order for that one purchase changes. The parent experiment cannot affect the child's starting state. The display centers the living mesh and hides neighbors. All organisms, contacts, controllers and water keep updating. The two original copies match the uninterrupted world at their respective end ticks. Its tick 6,500 digest matches the [earlier study](data/grown-joints.csv).

## Rules 145

The full proposal and its first placement must still pass. Subsequent buds normally follow the paid order. If the next bud has support but cannot fit, the body can try the earliest later bud whose reference axis and anchors are already in the living mesh. It must clear the same checks at the emerging size and at planned reach. Nothing reserves that future space.

Only one cell matures at a time. At each opening the original bud has priority again. If no alternative fits on that first check, the body retries the original bud for up to one simulated second of idle time. A missing support can still cancel a dependent bud. Lost payments stay lost. No extra draws choose a role, add energy or aim a branch. Earlier worlds retain their original order.

## Testing more than the two selected examples

In [four original runs](data/bud-order.csv) under rules 144, 20 purchases had a blocked bud with at least one later bud pending. We replayed the first such obstruction in **every** qualifying purchase, regardless of how it ended. Each trial started from a verified whole-world snapshot immediately before obstruction, enabled flexible order only for that purchase and ran 600 ticks. The control continued uninterrupted. In the four cases that never switched order the whole worlds still matched at the end.

| [Matched observations](data/bud-order-pairs.csv) | Original | Flexible |
| --- | ---: | ---: |
| Cells still to place at the start | 75 | 75 |
| Of those, cells that emerged | 49 | 51 |
| Of those, still attached to a survivor at the end | 47 | 43 |
| Initially obstructed buds that eventually emerged | 9 | 10 |
| Owners alive at the end | 19 | 18 |
| New offspring credited to living parents during follow-up | 9 | 8 |

Five animals placed more cells, two placed fewer and 13 tied. In seed 1321, #199 lost two cells after switching. #219 placed five in both runs, then died only in the changed copy. In seed 8053, #47 and #133 each placed one more. Offspring are the additional births credited while the parent was alive. They exclude later germinations after its death. These observations share worlds and a short follow-up. They establish neither a fitness advantage nor a reliable cost.

The pair table uses absolute ticks for payment, obstruction, placement of the obstructed bud and last placement. Zero for the obstructed bud or last placement means no such event. Counts exclude cells already placed before the obstruction. The changed flag records whether a later cell actually went first.

## What happens when everyone can do it?

Across four pairs through tick 6,500, **40 cells grew ahead of 24 distinct blocked buds**. Eleven of those 24 later emerged, ten expired, two were still pending and one owner died before placement. At the end nine living animals still carried a cell that went first. In the 4× world with seed 8053, the finder returned #47 and #133 at 1,200 and no matches at 6,500.

| Whole-world totals | Rules 144 | Rules 145 |
| --- | ---: | ---: |
| Cells in admitted purchases | 1,363 | 1,327 |
| Emerged | 1,295 | 1,248 |
| Expired / missing support | 31 / 5 | 35 / 7 |
| Owner died / still pending | 16 / 16 | 16 / 21 |
| Living postnatal cells at the end | 618 | 518 |
| Living animals with two or more linked inherited arms | 220 | 229 |
| Living animals | 458 | 514 |
| Births | 703 | 781 |

These populations diverge after the first change. A larger population can have less new tissue. Most of the drop in living postnatal cells came from the 8× world with seed 6113, down from 210 to 122. Check which kinds of bodies reproduce and where their cells are lost before treating that difference as a trend. A useful next test is whether brief obstructions pass while a different branch is growing. Compare the same opportunities with a short delay before switching and track the meals, work and wear of the resulting tissue.

## Is it worth waiting for space?

We repeated [the same 20 trials](data/bud-waits.csv), starting each copy before the first obstruction. While waiting, the obstructed bud still gets a chance every tick. A later bud gets one opportunity after the specified number of idle ticks. Every successful placement resets that clock. The original expiry and cost still apply.

| Wait before checking other sites | Purchases that switched | Cells placed | Still attached | Owners alive | Offspring |
| --- | ---: | ---: | ---: | ---: | ---: |
| No switch | 0 | 49 | 47 | 19 | 9 |
| Immediately, as in rules 145 | 16 | 51 | 43 | 18 | 8 |
| 12 ticks | 14 | 50 | 47 | 19 | 9 |
| 24 ticks | 11 | 50 | 48 | 19 | 9 |

At 24 ticks, #199 had time to place its original bud after 19 ticks. #247 lost a placement. #47 and #133 still gained one each over the original order. One death accounts for the entire net difference of five retained cells between the immediate and 24-tick trials. #219 placed five and survived only with the delay in that comparison. The extra offspring belonged to #418.

This small sample gives little reason to prescribe a common delay for every species. The timing option is confined to the comparison script. The next question is [what those earlier cells actually did](MOUTH-GROWTH.md).

## Reproduction and checks

Use Node with the native WebGPU binding described in [Headless runs](HEADLESS.md). Repeat the example for seeds 1321, 8053 and 9461 at 4× and seed 6113 at 8×. The audit emits totals and the world digest. The events option also includes the fate of each proposed cell in paid order. The paired run consumes the rules 144 ledger.

```sh
node scripts/audit-bud-order.mjs --seed 1321 --scale 4 --rules 144 --native-gpu --events > /tmp/1321-buds.json
node scripts/compare-bud-order.mjs /tmp/1321-buds.json
node scripts/compare-bud-order.mjs /tmp/1321-buds.json 12
node scripts/compare-bud-order.mjs /tmp/1321-buds.json 24
node scripts/audit-bud-order.mjs --seed 1321 --scale 4 --rules 145 --native-gpu
node scripts/replay-bud-order.mjs
```

A separate save test catches a branch in mid-growth in Basin seed 6 at tick 462. The delayed branch starts at 579 and its final tip expires. Byte comparison through tick 754 covers the point references and the ordering of fields added after restoring a newly marked bud. Recording tests cover missing data, malformed rosters, lost cells and backward seeks.

An 8× native WebGPU timing check alternated ten-tick blocks of seed 6113 in three pairs of 600 ticks. Excluding the first 60 ticks of each run left 1,620 samples per rule. Median tick times were 16.19 and 15.79 ms, with 95th percentiles of 34.58 and 33.86 ms. Each rule repeated its own whole-world digest three times. The small difference is within the variation between runs. This measures stepping and completed water readback without drawing the browser view.
