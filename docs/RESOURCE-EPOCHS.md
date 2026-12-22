# Local sunlight and alternating shortages

Checkpoint 451 introduces rules 175. In the observed rules 174-era Archipelago, Open channel 1 held 1,909 of 2,562 living organisms at one reading. Chrome showed roughly 3.1–3.2 ticks/s near 183,000 ticks, with about 2,600 living at generation 90. Recent gross intake rounded to 91% light, 9% eating and 0% predation. The eating category includes transfers such as seeds and recycled material. It cannot measure new energy entering the ocean.

## Trying it

New worlds start under full supply. The clock shows the changing resource, its current level and the direction of change. Environment shows the expected low, the time of the next turn, the actual sky and arrival rate relative to each slider, and recent population counts. Each row starts at the displayed simulation time. Low is the headcount when supply bottomed out. The population can keep falling during recovery. A dash means the census is unavailable. The guide explains the same controls in the viewer.

For a running rules 174 world, save it first. In a fresh tab, choose **Worlds → Try epochs on a saved world → Load a copy with epochs**. The copy starts paused, with the original clock, bodies, dormant seeds, memories, ancestry and water. A new solar decline begins at the saved tick. The local sunlight constraint phases in over the first 3,000 ticks. Subsequent saves retain that origin, and include “epochs” in the suggested file name. Normal loading, crash recovery and background handoff keep the original rules. Converting an earlier ruleset with different anatomy is unsupported.

## Where energy enters

- **Light.** Before motion, the existing canopy pass registers every attached, living chloroplast. Each claims its radius divided by five in reference collector units. Four nearby sites split that claim by bilinear weights on the continuous periodic world. Each site has a budget proportional to the area it represents, one unit per 1,600 square world units. It supplies the same fraction of each local claim if oversubscribed. Unused light dissipates. This is a resource field over continuous bodies. No organism moves on a grid.
- **Collection.** Each claim is rounded upward to 1/65,536 of a unit for summing demand, then paid using its exact weight. Traversal order cannot change the sum. After the import transition, total credited collector units cannot exceed world area divided by 1,600. The actual gain also depends on the local light field, global sky, reefs, neighboring leaves, tissue activity and shell. At unit irradiance the upper bound per reference collector is 88/60 energy per tick. The budget applies to direct and diffuse income before storage and nectar release. Moving during integration cannot claim a second site's supply. New leaves join next tick.
- **Plankton.** Archipelago already draws a bounded number of candidate arrivals. Scarcity scales the acceptance probability at each location, retaining the same keyed proposals. Other habitats reduce the incoming rate directly. A full pool discards missed whole arrivals and keeps the fractional remainder. Already floating particles, local recycling, predation and deliberate feeding by the user keep their usual behavior.
- **Seeds.** The changing sky also reaches eyes, reproductive resource sensing, sprouting and the small amount of work a folded seed can collect to open its casing. That one-time work remains separate from the leaf budget. It cannot feed a body or be cashed out as stored energy.

## Timing

The simulation uses a smooth cubic fall over 7,000 ticks and recovery over 5,000. At 60 ticks per simulated second each epoch spans 3 minutes 20 seconds. Sunlight and new plankton alternate. The other resource stays at the user's setting. A deterministic hash of the seed and epoch selects a low of 18–34% of the sunlight setting or 8–22% of the food setting. The clock, schedule and supply never consult population, available space, camera, playback speed or wall time. Geological drift and local depletion continue. There are no scripted deaths, emergency births or automatic restocking.

## One world through 183,000 ticks

![The sampled population repeatedly contracts during low light, with an intervening peak of 397 and 283 living at tick 183,000](resource-epochs.svg)

The [500-tick census](resource-epochs.csv) follows a new 4× Archipelago using seed 3396761542. It includes the multipliers as percentages, cumulative births and deaths, live cell counts, three current anatomy groups, living generations and gross intake over the last 300 ticks of each sample. The intake windows leave gaps. They cannot be summed into lifetime totals. The initial count was 176. Across 366 samples the peak was 397 at tick 96,000. The experiment resumed at ticks 48,000 and 84,000. Tick, population, birth, death, cell, seed, generation, intake and schedule records agreed at overlapping samples. No physics removals were logged.

At tick 183,000, 10,057 births and 9,950 deaths left 283 organisms with 3,406 cells, 171 cell mixes, 25 seeds and a maximum living generation of 81. Median body size was 12 cells. There were 252 organisms in Open channel 1, 29 in Deep basin 4 and two in Deep basin 5. Recovery outside the main channel remains uneven. A single map offers limited evidence for how often separate ecosystems survive.

Reopening this save in a separate Chrome 159 viewer at 4× speed, with WebGPU, three helpers, a stationary camera, rendering and the sidebar enabled, produced 106.13 ticks/s. After a 90-tick warmup the sample covered ticks 183,094–183,348, with 280 to 270 living and a 95th-percentile frame gap of 18.04 ms. This is a short measurement on a much smaller population than the one observed in the original tab. The timing does not isolate an engine speedup.

## Matched experiments

Fresh 4× Archipelago, adaptive rhythms, seed 3396761542, 176 initial organisms, default controls, hardware Chrome WebGPU and three helpers. The test uses the observed map seed. It is an independent history, separate from the running tab. All bodies, springs, sensors and water ran every normal step. The saved state at the start of each shortage was the same for the two arms. In a private source copy the control held the supply multiplier at 1 throughout that one epoch. It retained local sharing. The table counts every living organism, including new births.

| Changing supply | Start tick | At start | Low tick | Supply at low | Living at low | Steady control at low | At recovery | Steady at recovery |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Plankton | 12,000 | 125 | 19,000 | 12.2% | 188 | 234 | 133 | 208 |
| Sunlight | 24,000 | 133 | 31,000 | 32.9% | 75 | 154 | 246 | 278 |

The sunlight decline had 196 births and 254 deaths between ticks 24,000 and 31,000. Steady light had 283 births and 262 deaths. Reduced replacement accounted for the headcount difference. At the low, 54 of 75 had both a chloroplast and a mouth, compared with 100 of 154 under steady light. Only 11 of 75 still had at least 12 cells, against 45 of 154 in the control. The smaller share of large bodies deserves further checks. These anatomy counts cannot establish which tissues were used, which individual survived, or which genes caused the difference.

A second 4× seed, 1321, went from 467 living to 344 between ticks 24,000 and 31,000. Organisms with leaves but no mouth fell from 346 to 141. Those with both rose from 104 to 188. At the low, eating supplied 20,781 units and photosynthesis 18,755 in the preceding 300 ticks. This run had no paired control. The result is a change in composition across generations and growth stages.

## Did the same individuals or their descendants persist?

I replayed both branches of each matched experiment and grouped the starting individuals three ways. The first used their lifetime intake up to the fork. The others used their live tissues and number of cells at the fork. Each living organism at the fork gets weight one in its starting group. Descendants of one parent carry that parent's weights. Descendants of two receive half from each. Weights are retained after a death so a seed can still be assigned to its parents. Unknown parents would contribute unassigned weight. None was needed in these comparisons. All birth, death and population counts at 1,000-tick intervals matched the original experiments.

| Starting group | At fork | At supply low | Steady at same tick | At recovery | Steady at same tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| Plankton experiment, ≥90% of intake from light | 49.6% | 74.6% | 66.7% | 82.4% | 72.1% |
| Plankton experiment, ≥12 cells | 42.4% | 41.2% | 48.8% | 13.5% | 35.9% |
| Sunlight experiment, leaves and mouths | 58.6% | 74.7% | 63.0% | 76.2% | 52.2% |
| Sunlight experiment, ≥90% of intake from light | 66.9% | 96.0% | 98.5% | 100.0% | 99.6% |
| Sunlight experiment, ≥12 cells | 24.8% | 28.0% | 31.8% | 28.6% | 43.8% |

The percentages are expected pedigree contributions, with overlapping rows. At the sunlight low, only three of the original 133 individuals were alive versus seven in the control. At recovery none of those 133 were still alive in either branch. The higher share from ancestors with mouths is compatible with an advantage from feeding, habitat, or other traits linked to those families. It cannot establish the mechanism. The growth of ancestry from nearly exclusive solar feeders in both branches makes it especially important to distinguish possessing an organ from relying on it.

## Separating crowding from weather

At tick 84,000 I forked the 4× world again. Both arms started with 194 living and identical incoming plankton, sunlight and reef geometry. The comparison disabled only the new budget in the canopy constructor, keeping foliage shadows and the same food shortage. At the plankton low the two populations were 333 with sharing and 447 without. When the supply returned at tick 96,000 the counts were 397 versus 502, and there were 101 versus 196 seeds. Both still expanded as light was abundant. This illustrates how much growth can remain under finite supply.

Geography remains a concern. At tick 96,000 the 397 organisms included 267 in Open channel 1, 69 in Deep basin 4 and 60 in Deep basin 3. By tick 144,000 all 245 living organisms were in Open channel 1. Geographic labels are coarse. Future tests should check independent reproduction and migration in each patch through repeated solar lows. Also compare phase offsets between distant habitats with the synchronized sky before changing any defaults.

## Cost and compatibility

The sparse budget reuses per-leaf claims, a site array and a weak index. It clears only previously occupied entries and adds no GPU readback. The six time-and-count pairs in Environment use existing population lengths and ride with the checkpoint and display packet. Neither conservation nor the clock requires a saved light plane beyond the existing geographic maps.

On a fixed pose of a 12× Archipelago, seed 1339 at tick 18,000, 1,328 organisms had 5,255 live leaves. Applying the budget to the same cloudless pose changed estimated gross solar intake from 971.1 to 490.4 per tick. This keeps the same local light, reefs, canopy transmission, activity and shell, before storage clipping. In 19 alternating blocks of 24 passes after four warmup blocks, median canopy construction plus collection rose from 0.305 to 0.550 ms per pass. This isolates the new accounting cost.

In a separate end-to-end legacy replay of the same save, checkpoint 450 and the revised code each ran 70 warmup and 180 measured ticks with three helpers, alternating every 15 ticks. Mean physics times were 43.64 and 44.18 ms. Both ended at tick 18,250 with 1,350 living and identical 134,686,549-byte uncompressed saves. No drift batch was missed. This verifies compatibility under rules 174. Any speed benefit from a smaller bloom in rules 175 depends on the evolved population and body sizes.

Focused checks can be run with `node --test node-harness/tests/{epochs,epochView,lightFoodLayer,reviewMaps,canopy}.test.mjs`. Use `scripts/bench-restored-worlds.mjs` on the same unmodified rules 174 save in both trees for the legacy comparison. Treat each climate comparison as one paired history. Test more seeds, especially in low-light habitats, before interpreting long-term diversity or extinction risk.

The final application run had 3,661 passes and 37 skips. The separate WebGPU run had 44 passes and 8 skips. Both had zero failures. Browser checks opened a rules 174 save unchanged, loaded a separate copy at tick 10,000, verified its first low at 17,000, stepped it, and checked both resources in actual saved worlds. The 13-frame review of ticks 24,000 through 36,000 was stepped in the viewer at 1,000-tick intervals.
