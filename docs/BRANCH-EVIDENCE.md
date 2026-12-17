# Do diverging forms persist?

In one 8× Tidal Basin run, seven of the nine contrasts observed at tick 2,400 still had living members and additional inherited births on both sides at tick 4,800. Five still qualified against the same partner. Of the 42 individuals then living in those seven shifted forms, 41 had joined since tick 2,400. The change survived substantial turnover.

## Reproduce the audit

Use Node 22.12 or newer. Pass saved checkpoints from **one continuous run**, in increasing tick order, at observation boundaries (every 120 ticks). For the five local reference files, run from the repository root.

```sh
node node-harness/branchEvidence.mjs artifacts/basin-1200.ngz artifacts/basin-2400.ngz artifacts/basin-3600.ngz artifacts/basin-4800.ngz artifacts/basin-6000.ngz
```

Add `--details` for form IDs, sizes, depth, birth counters, individual contrast results and example paired children. For other runs, supply the corresponding [runner checkpoints](HEADLESS.md). The large reference files are local. They used CPU water, seed 1321 and rules 1. Newly created worlds use newer rules. Matching metadata alone cannot verify that two saves share an uninterrupted history.

The [audit](../node-harness/branchEvidence.mjs) streams one compressed file at a time without loading a world. It reads the full living descent tables, including segmented archives. The short list of examples in a progress report cannot reconstruct these totals.

| Tick | Living | Labeled forms | Members of those forms | Unique contrasts | Reference families |
|---:|---:|---:|---:|---:|---:|
| 1,200 | 7,084 | 0 | 0 | 0 | 0 |
| 2,400 | 7,981 | 9 | 41 | 9 | 9 |
| 3,600 | 9,181 | 55 | 309 | 55 | 50 |
| 4,800 | 9,213 | 136 | 778 | 132 | 95 |
| 6,000 | 9,208 | 222 | 1,313 | 209 | 128 |

In the Ecosystem panel, **Diverging forms** counts distinct pairs. A label belongs to an individual form, so two forms can each have a name while representing one comparison. A row gives both living counts. Between surveys these counts refer to the previous survey. Earlier files saved between surveys show the count of labeled forms until the next observation. The archive and CLI field `branches` still counts qualifying forms. The field `contrasts` reports distinct pairs where available.

From tick 4,800 to 6,000, both forms survived in 115 of 132 comparisons. In 94 pairs both recorded additional births. Of the original nine pairs at tick 2,400, six still had living members on both sides at 6,000, four still qualified against the same partner and no original member of the labeled side survived. Both turnover and continued reproduction matter when interpreting a count.

## What a contrast means

The [observer](../sim-server/public/observatory/descent.mjs) follows inherited differences in mesh, tissue mix, development and regulation through either parent. A shifted form must transmit its difference repeatedly. Two contemporary groups within a founder reference must differ in at least two domains, have at least two living members each and both record further transmitted births after comparison begins.

The original report counted qualifying shifted forms. Four pairs qualified in both directions at tick 4,800. Grouping by unordered form IDs gives 132 contrasts. Multiple forms can share a comparator, and eight labeled forms had already left and reentered qualifying status in their retained histories. From tick 3,600 to 4,800, 52 of 55 pairs persisted in the living sample, 42 recorded additional transmissions on both sides and 32 still qualified as the same pair. A change of comparator can reset the observation window. Absence at one tick leaves open the possibility of a dormant seed.

At tick 4,800, 69 pairs had at least five members per side. Holding form assignments fixed, 103 pairs cleared a 20% larger gap in two domains. In a separate check, 105 retained the original gap and at least two members per side after deleting any single individual. These sensitivity checks reuse selected observations. They provide no independent test of adaptation or species boundaries.

The shared reference can come through either parent. Of 132 pairs, 110 shared a maternal root. Joining parent IDs across the first four samples found 63 distinct paired offspring linking the two forms of 38 current contrasts, including child 21042 of forms 5732 and 3587. Missing parents and children between samples make these lower bounds. Neither the timing of all pairings relative to divergence nor reproductive isolation can be inferred.

The separate [ecosystem census](../node-harness/ecosystemCensus.mjs) shows a regional distinction. Across 15 areas, median effective maternal diversity fell from 88.6 to 17.4 between ticks 1,200 and 4,800, while median effective inherited cell mixes rose from 142.9 to 182.2. Each effective count is the inverse sum of squared local shares. Several inherited tissue combinations can persist within a shrinking number of families.

## Measuring shape and control in new worlds

In a 4× Tidal Basin run of seed 1321 under rules 12, parent 1080 and child 1883 both had eight cells and thirteen springs with the same inherited tissue counts. A light collector occupied a different position. The elongation measure fell from 0.73 to 0.37. In a second pair, 483 and 711, an eye switched its target from food particles to cells of other organisms without moving. The older measurements missed both differences.

Starting with rules 16, the [birth profile](../sim-server/public/observatory/formProfile.mjs) records additional measurements. A saved world retains the measurements available at its creation. The simulation and the command-line audit use the same distance function.

| Domain | Additional evidence | Scale for one unit of difference |
| --- | --- | --- |
| Mesh | Root mean square distance from center, elongation, farthest cell center, connections whose removal splits the body, longest shortest path | 25% size ratio, 0.25 in elongation, 35% reach ratio, two bridges, two links |
| Development | Bend, extension ratio, radius taper, continuation probability | 45 degrees, 0.25, 0.15, 0.30 |
| Regulation | Mean encoded hidden width per neural cell, share of grip-capable cells, share of eyes that track other bodies, greatest muscle shortening fraction | 30% width ratio, 25 percentage points, 50 percentage points, 15 percentage points |

Rigid translation and rotation leave the measurements unchanged. Elongation is the difference between the two principal variances of the cell centers divided by their sum. Group comparisons of controller traits require a majority with the relevant hardware on each side, and average only across those members. A group lacking eyes has no measurable eye preference.

The tissue comparison and four-domain rule remain in force. Several measurements of one mesh still provide only one domain of evidence. The tracker observes inherited anatomy and regulatory capacity. Current effort, working memory, accidental injuries, and changes to weights learned during one life do not start a form. Measurements never feed back into selection. A new trait difference can go extinct or be absorbed into another population before it qualifies as a branch.
