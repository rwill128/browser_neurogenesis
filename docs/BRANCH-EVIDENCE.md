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

Choose **Ecosystem → Diverging forms → Compare ranges**. The menu lists all qualifying pairs with living members on both sides, including pairs outside the short list of specimens. The numbers are form IDs. A form can outlive the organism that started it. At each survey the menu puts the pairs with the largest smaller population first. An open selection keeps its identity when the order changes.

**Pin pair** keeps these two IDs in the current viewer even if the survey chooses other partners. The overlap at the pin tick stays beside the current value. **Joined since pin** counts current members admitted after the pin tick. It excludes anyone who has since died. A form temporarily without living members can return from a dormant seed. Loading or restarting a world clears the pin. Other viewers and checkpoints are unaffected.

To pick a pair in the water, inspect an individual and choose **Compare ranges with another form** under **Inheritance**. Visit any other form and choose **Compare** in its inspector. This pins the pair and opens the map. The original individual can die during the search. Only the form ID is retained.

Choose **Enter form IDs…** to compare any two living forms in the same world. Find their numbers under **Inheritance** when inspecting individual organisms. Enter them in the order you want the colors to appear. A manual comparison implies neither shared ancestry nor a qualifying divergence.

Each dot marks a current body center on a map of the whole basin. The amber and turquoise colors only distinguish the two sides of this comparison. They need not match the palette on the Natural map. Choose a dot to visit that individual. The two form buttons visit the closest neighbors within 100 units when available. **Follow both neighbors** tracks that particular pair in the water, even if others move closer. Choose an ID to inspect it. Pan or stop tracking to let go. Losing an individual ends tracking.

The three map extents use the same observations. **World** shows the entire basin. **Both forms** fits their combined range. **Neighbors** centers on the closest pair with a dashed 100-unit circle for each. The caption reports the physical width and how many residents are visible. Every statistic uses the full living groups. With no pair inside 100 units, the Neighbors option stays disabled. The outlines follow the same region boundaries used for counting organisms on each side.

- **Regional overlap** asks how similar their distributions are. For each region, divide the local count of each form by its own worldwide count. Add the smaller of the two shares across regions. Equal distributions give 100% however different their population sizes.
- **Within 100 units** asks how many living members have at least one neighbor of the other form that close. The amber percentage uses all amber members as its denominator. The turquoise one uses all turquoise members. Distance is measured center to center in the displayed geometry, including across a regional boundary. This does not test line of sight, crossing a rock or mating.

The survey determines which pairs qualify. Counts, positions and distances reflect the displayed tick and can change between surveys. The viewer builds the comparison on demand. Each new viewer frame carries one eight-byte form ID per living body, including when the survey lists no pairs. A headless run with no connected viewer does no new spatial analysis. The observer does not affect fertility, dispersal or competition.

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

### Two siblings, two distant populations

![Living ranges of two inherited forms at three surveys in Hinge](images/sibling-ranges.png)

In one 8× Tidal Basin run under rules 31, seed 1321, #6149 and #6148 had the same parent, #5270, and entered at tick 845. Follow the first through #7023, #8837, #13352 and #16078 to #18385, which gained a mouth. Follow the second through #7166 to #19501, which gained a swimmer. Its other parent was #11410. Both new forms were on Sunlit shelf 1 at 3,600.

Choose **#18385 × #19501** at tick 10,800 in this run. The forms had 170 and 205 living members. By 13,200 all 375 had turned over, and each form appeared in the survey against a different partner, #28988. Both forms continued recording inherited births in every 600-tick interval through 18,000. At that last sample, 11 of 17 were in Deep basin 5 and 237 of 251 in Open channel 7. The closest centers were 1,108 units apart. Some members descend from both original siblings.

Across the twelve intervals, 355 of 396 and 115 of 904 young survivors gained particle energy. At each start, take members under 600 ticks old, match their IDs to the next snapshot and count a gain above 0.01. These are gross receipts across different conditions, with deaths before the second observation excluded. They cannot establish intentional behavior or local adaptation.

### Crossing a boundary and leaving descendants

In another 8× Tidal Basin run under rules 38, seed 7319, Open channel 5 recorded 17 body, 127 pollen and 13 seed entries from tick 2,400 through 6,600. All 220 final residents traced to ancestors living in that channel at 2,400 on every recorded path. In Open channel 9, 647 of 651 had at least one ancestor elsewhere at the starting census. Neither channel retained any original resident. Median generations advanced from 3 to 11 and 3 to 9 respectively.

To check this on a saved series, label living IDs with their region at 2,400. At each 600-tick snapshot, process new IDs in admission order. Union the earlier regions of both parents and propagate any missing links as unknown. Count a resident as local only when all paths are known and lead to the current region. The separate **Compare ancestry** tool can capture this comparison prospectively. Departures and arrivals can include repeat crossings.

These cases were chosen after inspecting the runs. The original archives are local. To revisit a snapshot, load its file and enter the two form IDs again. For the Hinge pair, compare the survey listings using `node node-harness/branchEvidence.mjs --details artifacts/hinge-10800.ngz artifacts/hinge-13200.ngz artifacts/hinge-18000.ngz`. The CLI audits survey evidence. The parent links, movement and intake comparisons above use individual saved records. Different rules and seeds give no controlled comparison between runs.

## Activity among neighbors

![The sensory example from form 476, surrounded by other swimmers, in a paused 8× basin](images/history-neighbors.jpg)

Open **Compare ranges**, select two forms and choose **Activity**. Select any highlighted percentage to follow a living example from that column. Hover over the percentage or focus the button with a screen reader to get the exact count and target ID. Use **Within 100 units of the other form** to restrict both columns to members with a nearby counterpart. Each animal counts once per row, regardless of how many of its cells qualify. Observations can overlap.

* **Sensory effect** means removing the direct and combined history links changes at least one sampled command by 0.05 or more on the normalized scale, keeping the recurrent state, current inputs and random draw fixed. See [sensory history](SENSORY-HISTORY.md). The observation alone cannot attribute the effect to inherited changes or the animal's own learning.
* The two **flow** rows count nonzero impulses offered to the water by jets and swimmers. After loading a world, advance it once to measure them. Muscle use requires tension and activation of at least 0.05. A rock grip requires actual attachment. The meal window covers 60 ticks. The branch row requires a developing cell on a branch.
* **Local memory** counts animals with neural units outside the main controller. **Inherited learning** includes animals with a measured weight change at birth or when new tissue grew. **Received at growth** is the latter subset. Lifetime transfers and current actions have different time windows.

The screenshot follows #9105, reached by selecting the sensory percentage for #476. In the 8× WebGPU run with rules 43 and seed 1321 at tick 1,801, all 13 living members of #476 and all five of #4128 had a member of the other form within 100 units. Two and four respectively showed a sensory effect. Twelve and four applied swimmer impulses. None and four carried local neural memory. These forms were selected for a visible contrast. Small groups observed at one instant give no indication of how persistent those differences will be.

## Trace a recorded individual across generations

In a [recording](HEADLESS.md#inspect-a-recording), select a living organism and choose **Trace descendants**. Select a bar to visit that observation. The panel shows the number of other living organisms connected to the selected individual through recorded parent IDs. Each path can follow either side of a cross. A descendant reached through both parents counts once. Purple marks the subset with at least one confirmed path through pollen.

![604 living descendants across three regions of an 8× world](images/recorded-descent.jpg)

Select a region to visit it or follow the deepest displayed chain. Inspect any descendant for one shortest known route back, with ties resolved toward the seed parent. Each link opens the first recorded sighting of that organism. These places are observations. An individual might have been born elsewhere. If an ancestor lived and died between observations, the path may be missing. The count is a lower bound. Parentage alone cannot demonstrate retained tissue, behavior, or a fitness advantage.

In a rules 38 run at 8× with seed 7319, #34815 was on Open channel 5 at tick 6,600. Reading samples every 600 ticks through 16,200 reveals 604 living descendants at the final observation. Of these, 593 have at least one recorded path through pollen. The regional counts are 436 of 487 residents on Sunlit shelf 13, 139 of 402 in Open channel 5 and 29 of 1,476 on Sunlit shelf 2.

To revisit a crossing in this sequence, trace #34815. At tick 12,600, enter #79022. Its pollen parent #64463 connects back to #45506. Select #45506 in the path at tick 8,400 and advance one sample. The same individual appears in a different region at tick 9,000. This crossing is directly observable. A change of region between two different individuals could also reflect pollen transport or a drifting seed.

### Which parts persisted?

In **Trace descendants**, choose **Inherited tissue** to ask a stricter question. How many of these descendants kept at least one of the selected organism’s inherited cells in the same role? Gold counts the living carriers of that plan. The green portion of each bar counts carriers with at least one such cell still on the body. Select a region, then an individual, to see which roles persisted. A role appears once even when several matching cells survive.

A cross can take its physical frame from either parent. A cell name identifies the organism and slot where the cell first appeared. For each new descendant, rule out a parent only when its plan lacks an older cell name required by the child. A role change at birth is possible, so the role alone cannot rule out a parent. Follow a cell only if **every remaining possible supplier** carries that same name and role all the way back to the selected organism. An unseen supplier breaks the proof. The shortest path shown in the inspector can be different from the route the cell took.

In the same 8× recording at tick 16,200, 556 of the 604 descendants had such a link, and 547 still carried matching tissue. On Sunlit shelf 13, 436 of 487 residents were linked by parentage, 399 had retained a role in their plan and 392 still expressed one on their body. Between ticks 12,000 and 18,000, every one of the shelf’s 417 original residents disappeared from the living population. The number of residents carrying a verified plan rose from 99 to 358. There were 424 residents at the end. This describes a particular history of transmission. It cannot establish that a retained role was useful or that a learned response accompanied it.

Only cells in the inherited frame take part in this measurement. Growth sites have separate identities. Losing a physical cell during life need not remove it from a future offspring’s plan. An inherited change of role breaks the chain even if a later mutation restores the old function. Recordings made before the marker data were added, or from worlds prior to rules 24, still support parent tracing. A selection of files must come from the same uninterrupted run. If any occupied sample lacks the marker data, only the parent trace is available.

## Find relatives that feed differently

Open a [recording](HEADLESS.md#inspect-a-recording) and choose **Ecosystem → Feeding differences → Find relatives**. Use the arrows to compare examples. Start and End show the two recorded observations. A green ring marks a mouth, which eats particles including detritus. A coral ring marks a fang, which draws energy from living organisms. Select either ID in the water to inspect the organism, or visit the first recorded sighting of their common ancestor. Returning to Ecosystem keeps the comparison available.

![Two relatives on a sunlit shelf, with their corresponding mouth and fang marked and energy gains shown at right](images/inherited-feeding.jpg)

The two organisms above both descend from #74556. Their body plans retain the same eye through every compatible parent at position 2401/1. At another position, 2401/6, one has a mouth and the other has a fang. The first number names the organism where the position arose. The second identifies its slot there. We can compare the two branches even though both animals still carry the same broader form label.

| Tick 27,600 to 28,200 | Light | Particles | Live prey | Minimum consecutive births retaining this role |
|---|---:|---:|---:|---:|
| #236468, mouth at 2401/6 | 401.94 | 305.87 | 0 | 18 |
| #237046, fang at 2401/6 | 451.74 | 48.51 | 211.12 | 10 |

These are differences of gross lifetime counters, including energy above the storage cap. The second organism had a separate mouth at 2401/5. Its two particle meals were visible in an independent replay at ticks 27,746 and 28,098. That replay recorded positive predation at 89 steps, each with #232510 as the sole target. The observer ran after each complete step and the 1,216,546,107 uncompressed bytes at tick 28,200 matched the original save. A pair of recording samples alone cannot identify the prey, measure learned skill or show an adaptive advantage.

### What counts as evidence

The search streams the geometry and inherited tissue markers once. Nearby bodies must be within 100 world units at both observations, and present with unchanged live cell count and no further construction during the interval. Each focal cell must be present at both ends, be its body's only cell of that feeding type, and earn energy from its source. The mouth bearer must have a larger particle share and the fang bearer a larger prey share. Either animal can still eat other foods.

The search considers both parents at every cross. An unseen candidate stays possible. Only positions in the child's inherited graph that a parent could not have supplied can rule that parent out. Both paths must lead to the same recorded ancestor, retain a separate shared role and show at least one transmission of each feeding role. The search retains up to 32 confirmed ancestors per body and a conservative count of consecutive transmissions per role. A long gap, an earlier start to a branch or an ambiguity about a donor can hide a match.

The viewer offers up to 12 examples. It alternates between short and long transmission histories, favors the larger of the observed contrasts within each group, and shows distinct positions first. The contrast is the smaller of the two differences in food shares. Repeated intervals with the same organisms can count as separate matches. This is a way to locate examples for inspection. It does not estimate the frequency of divergence in a population.

The 8× rules 38 Tidal Basin with seed 7319 yielded 174 matching pair intervals at 23 distinct positions over 40 samples spaced 600 ticks apart, from 6,600 through 30,000. The example above appeared fourth. The last 20 samples alone yielded 44 matches and missed this pair because #74556 was first observed at tick 12,000. A short recording can miss a connection even when it shows both living relatives.

## Follow one inherited position through a change of role

At tick 3,600 in an 8× Tidal Basin, siblings #11468 and #12432 are alive together in Sunlit shelf 3. Their parent #10615 passed on the same position in its body plan. One sibling kept a jet there. The other developed a repulsor.

![Two siblings at the same tick, with the jet circled in mint and the repulsor in coral](images/jet-siblings.jpg)

To repeat the observation with Node 24, use the rules 51 release. Keep the CPU backend and the seed unchanged.

```sh
node scripts/run-world.mjs --out runs/jet --scale 8 --seed 7319 --ticks 4800 \
  --checkpoint-every 1200 --review-every 600 --review-keep 0 --no-stdin
```

1. Open the recording in **Worlds**. At tick 1,800, enter **6721** in the ID field. The pollen parent #3773 supplied the frame. Its emitter position received the seed parent’s jet.
2. In **Where the parents differed**, choose **Jet** in the offspring column. The viewer traces that position forward from #6721. The number refers to the numbered mark in the source drawing. Each birth can reorder the plan.
3. Choose **Compare siblings**. Both are present at tick 3,600. Select either label to see the inherited plan and the route through #7502 and #10615. The map rings a living organ only if the recording confirms its presence and exactly one cell has the matching role. Several lookalikes leave its exact location unresolved.
4. At tick 4,200 inspect #10615 and #12747. The older animal still has the jet but its measured input to the water is zero. The younger animal's jet supplies an impulse of 0.146. Choose **Water impulse** to locate the motor. These are individual samples before mixing. They cannot establish how well either animal swims or learns.
5. At tick 4,800, four observed descendants retain this position in their plans. Only two still carry the cell. The jet in #12747 and the repulsor in #12432 remain. The other two are alive without the jet.

**Descendants** accepts either parent at each birth and displays a shortest observed family path. **One position** follows only the parent that supplied the selected role before mutation. When the role changes again, the path stays marked as changed even if the original role returns. Gold means plan only, mint means the cell is present with an unbroken role, and coral means the cell is present after a change along the path. The source is excluded from descendant counts. The original **Inherited tissue** trace still requires continuity of the role itself.

Missing parents can hide entire branches. A matching role at a matching position cannot prove transmission when the other parent supplied it. Each sample needs the optional position records from rules 51 or later. Separate controller inheritance, current physical function and reproductive success are further questions.

The [small test fixture](../node-harness/fixtures/jet-siblings.json) preserves the relevant rows from a run sampled every 600 ticks with one additional observation at tick 1,220. The example above requires only the regular samples. It can be checked without replaying the world with `node --test node-harness/tests/recordedPosition.test.mjs`.

## Follow a recorded line backward

Start at a late sample. Select an organism and choose **Trace ancestors**. The list runs from the earliest confirmed ancestor to your selection. The portrait for each entry uses the recorded cells, radii and springs at its first sighting. Portraits scale independently to fit. The large portrait and role counts change when you step between sightings, so a loss in one lifetime can be distinguished from a difference between generations. These observations alone do not identify changes to the blueprint.

The path uses the seed parent at each cross by default. Choose **Pollen** to follow the other parent from that birth. A pollen donor may have died before the seed sprouted. The search keeps looking through earlier samples. It never fills a missing link by following a name, inherited position, region or similar body. The number of births counts connected parent IDs, independent of how the simulation assigns generation numbers in a cross.

The map uses the recording's fixed depth field and survey boundaries. Each dot marks the mean position of the recorded cells at one sighting. Gold marks the chosen individual and the ring identifies a particular tick. Dots can overlap. Labels identify up to four observed regions. The region count includes all of them. A region change counts only when the **same individual** appears in different areas at consecutive sightings. A child first seen in a new area contributes no change on that evidence alone. The route and timing between observations are unknown.

Choose a portrait or dot, step between sightings with the arrows, then use **Open in world** to inspect the actual sample. **Back to line** reopens your path. A new search goes back only as far as the current selection's sample and never reads later events. The reader opens one description and one geometry block at a time. It copies only the chosen line's positions and portraits and needs no new recording format, map frames or neural inspectors.

### Example from a 30,000-tick recording

An 8× WebGPU Tidal Basin run used rules 46 and seed 7319. Eighteen samples spaced 600 ticks apart, starting at 19,800, preserved 489,390 sightings. At tick 30,000, #385492 led back through 21 confirmed births to #156696 in the first sample. The next seed parent, #140485, was absent. Three individuals accounted for all three observed region changes.

| Individual | Earlier sighting | Later sighting |
| --- | --- | --- |
| #173075 | Sunlit shelf 12 at 19,800 | Sunlit shelf 3 at 20,400 |
| #250788 | Sunlit shelf 3 at 24,000 | Deep basin 8 at 24,600 |
| #364451 | Deep basin 8 at 28,800 | Deep basin 14 at 29,400 |

A separate comparison of the blueprints in the original saves found two chloroplasts at the same inherited positions through the final 20 births. A third position changed from attractor to emitter in #250788 and from emitter to jet in #306713. The recordings cannot establish whether these organs caused any movement.

The path through #390131’s seed parent #376704 contained 13 observed births. Choosing pollen donor #367551 produced a 23-birth path. These are two lines from one pedigree and can share ancestors. Neither length measures how many generations existed before the recording began.
