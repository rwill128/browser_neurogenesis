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

## Where two forms live

Choose **Ecosystem → Diverging forms → Compare ranges** once the first comparison qualifies. The menu lists all qualifying pairs with living members on both sides, including pairs outside the short list of specimens. The numbers are form IDs. A form can outlive the organism that started it. At each survey the menu puts the pairs with the largest smaller population first. An open selection keeps its identity when the order changes.

Each dot marks a current body center on a map of the whole basin. The amber and turquoise colors only distinguish the two sides of this comparison. They need not match the palette on the Natural map. Choose a dot to visit that individual. The two form buttons visit the closest neighbors within 100 units when available. **Follow both neighbors** tracks that particular pair in the water, even if others move closer. Choose an ID to inspect it. Pan or stop tracking to let go. Losing an individual ends tracking.

The three map extents use the same observations. **World** shows the entire basin. **Both forms** fits their combined range. **Neighbors** centers on the closest pair with a dashed 100-unit circle for each. The caption reports the physical width and how many residents are visible. Every statistic uses the full living groups. With no pair inside 100 units, the Neighbors option stays disabled. The outlines follow the same region boundaries used for counting organisms on each side.

- **Regional overlap** asks how similar their distributions are. For each region, divide the local count of each form by its own worldwide count. Add the smaller of the two shares across regions. Equal distributions give 100% however different their population sizes.
- **Within 100 units** asks how many living members have at least one neighbor of the other form that close. The amber percentage uses all amber members as its denominator. The turquoise one uses all turquoise members. Distance is measured center to center in the displayed geometry, including across a regional boundary. This does not test line of sight, crossing a rock or mating.

The survey determines which pairs qualify. Counts, positions and distances reflect the displayed tick and can change between surveys. The viewer builds the comparison on demand. The only per-body addition to a frame with qualifying pairs is an eight-byte identifier, after the existing optional data. A headless run with no connected viewer does no new spatial analysis. The observer does not affect fertility, dispersal or competition.

### A persistent contrast in a historical 8× world

![Occupancy of two inherited forms at three surveys, with counts and geographic overlap over time](images/branch-ranges.png)

In one Tidal Basin run under rules 24 with seed 1321, 414 distinct pairs qualified at tick 9,600. Nine of those pairs still had members on both sides at tick 24,000. Seven had further transmissions on both sides in every 600-tick interval. Only #7916 and #22669 also qualified together at all 25 sampled dates. None of the original 528 individuals survived the interval. The archive records at least 237 children of these two forms together during the interval. This comparison does not establish reproductive isolation.

| Tick | #7916 living | #22669 living | Regional overlap | #7916 with a neighbor | #22669 with a neighbor |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 9,600 | 218 | 310 | 91.3% | 53 of 218 | 167 of 310 |
| 24,000 | 801 | 79 | 10.4% | 11 of 801 | 10 of 79 |

The old ceiling of 11,520 bodies first delayed reproduction between ticks 9,840 and 9,960. This affected the subsequent history. Rules 26 removed that density ceiling. Compare the observations within this run and avoid treating them as rates for new worlds.

### A new branch after a cross

The seed parent #115516 and pollen donor #121917 were recorded on Sunlit shelf 3 at tick 16,800. Their offspring #129223 joined the population at tick 17,061. Its three-cell frame matched the seed parent, which also contributed 434 controller parameters. Both growth-site identities and seeds came from the pollen donor. The child's growth program also carried changes in fidelity and symmetry coupling.

The new form grew from five living members at 18,000 to 870 at 24,000. A recorded line of 35 transmissions reached #186273 in Deep basin 2. Over those same 6,000 ticks the new form recorded 1,696 inherited admissions, fewer than the 1,947 in the pollen donor's form #6077. The donor's form fell from 829 living members to 129. Birth counts alone leave out the different rates of loss.

### Why distance matters when comparing feeding

On Sunlit shelf 8, 213 of 928 residents of #88847 and 73 of 1,015 of #111726 took in food. These totals combine ten nonoverlapping 600-tick intervals from 18,000 to 24,000. Include residents under 600 ticks old at the start and recorded on the shelf at both ends. Count an increase of more than 0.01 in lifetime energy from particles, before reserve clipping.

Match residents from the same starting census and 150-tick age band by nearest centers first, without reuse. Within 200 units, 62 versus 36 of 348 pairs gained food. Within 100 units, 27 versus 29 of 182 pairs did. Nearby residents are a selected subset. A shelf-wide difference alone does not demonstrate an advantage in the same local conditions.

### Compare living members in the Observatory

Open **Ecosystem → Compare ranges**, choose a pair and switch between **Energy sources** and **Cell types**. The first shows each organism’s lifetime gross energy intake from light, particles and predation. The second describes its cells now. Each contributor counts equally. Zero-intake organisms are excluded from the energy shares. **Counted** gives each denominator. A dash indicates that the contrast cannot be calculated.

The average difference is the amount of two organisms’ shares that does not overlap, also called total variation distance. An organism getting 80% of its energy from light and 20% from particles differs by 20% from another getting 60% from light and 40% from particles. The panel compares distinct individuals within each form and across forms. Averages alone can conceal variation. A group of half pure light users and half pure particle feeders has the same mean as a group whose members each use both sources equally.

**Within 100 units of the other form** includes a body if at least one member of the other form is currently that close. It counts the body once even if ten neighbors qualify. The threshold includes the boundary and can cross regional borders. The table compares all contributors in the resulting subsets, including cross-form pairs that are farther apart. The map zoom operates independently. Intake can predate an encounter or include meals taken elsewhere. This view does not match by age or pair individuals one to one like the earlier distance audit.

In a 4× rules 34 save at tick 9,600, the 55 contributors in form #4999 averaged less than 1% from particles. The 12 in #9862 averaged 45%. The nearby subsets retained seven and six contributors respectively. Their mean particle shares were 0% and 41%. The same subsets had 0% and 28% mouths among their current cells, averaged per organism. Even a functioning mouth can capture particles passively, so neither measurement establishes an intentional action or an acquired feeding strategy.

|Lifetime intake nearby|Living cells nearby|
|---|---|
|![Energy sources for seven and six nearby members](images/near-intake.png)|![Cell shares for those same individuals](images/near-cells.png)|

The viewer reuses the existing spatial search and display data. Per-component sorted gaps count how many pairs span each difference without allocating a matrix of all pairs. Run `node --test node-harness/tests/rangeMix.test.mjs node-harness/tests/rangeStats.test.mjs` to compare against direct enumeration.
