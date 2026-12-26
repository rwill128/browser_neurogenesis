# Seeds in the GPU preview

[Watch seed #220 sprout](images/gpu-seed-sprout.mp4). In a 4× Archipelago with world seed 1321, organism #42 released it at tick 1,688. It drifted about 40 units during the first two seconds shown and opened into a 12-cell body at tick 1,848. The video shows ticks 1,728 through 1,966, sampled every two ticks and played at 30 frames per second. The camera stays fixed. The mint ring belongs to the selection.

Pause and open **Population → Find seed**. Each click visits another dormant seed in order of displacement from release. The panel shows age, distance, remaining energy and the last obstacle to sprouting. Press Play to watch the marked seed drift. Panning clears the selection. Browsing reads the seed table once per pause. Playing uses GPU storage directly.

![A seed 846 units from release is waiting for nutrients](images/gpu-seed-finder.jpg)

## From parent to offspring

A parent can produce direct offspring or release a seed. Each brood gets one draw against its inherited probability of seed dispersal. A failed placement cannot reroll that choice. The parent pays the ordinary reproductive costs upfront. The offspring already has its own identity, mutations and developmental plan. The parent's later death cannot erase it.

Buoyancy, response to currents, minimum dormancy, coat chemistry and the mouth's digestive compatibility can all evolve. Seeds cross map seams, slide along reefs and slow down on land. They pay no maintenance and have no expiry date. A mouth can track a compatible seed alongside other food. Each eight-tick reproductive update settles contact with at most one winning consumer per seed. Brief crossings between checks can go uncollected. A partial meal reduces the seed's starting reserves. Complete consumption frees its storage.

After its inherited delay, a seed checks nutrients and room for its cells and connecting segments every eight ticks. A seed starting with chloroplasts and no mouth or fang also needs usable light. A blocked seed can keep drifting and try a different orientation. Opening activates the inherited starting cells at once. Later development follows the ordinary growth program. Pollen and two-parent inheritance remain outside the GPU preview.

## Two observed worlds

Both started with 176 organisms at 4× and world seed 1321. The table shows a repeat run of each habitat at tick 24,000. Each world ran without restocking. GPU scheduling can change the outcome on repeat runs.

| Measure | Archipelago | Tidelands |
| --- | ---: | ---: |
| Living organisms | 683 | 1,420 |
| Seeds released | 463 | 2,497 |
| Sprouted | 286 | 1,193 |
| Completely eaten | 130 | 519 |
| Still dormant | 47 | 785 |
| Sprouted at least 100 units away | 207 | 379 |
| Living organisms that came from seeds | 58 | 309 |
| Of those, had funded offspring | 26 | 148 |

For each habitat the released total equals sprouted plus eaten plus dormant. The 100-unit measurement uses the shortest wrapped displacement. It cannot by itself establish colonization of a different island.

In Tidelands, 489 dormant seeds had last failed to find space, 208 were still maturing, 83 needed nutrients and five needed light. In Archipelago the same counts were 1, 7, 36 and 3. Long-term accumulation is a risk. Each dormant seed reserves an organism slot and the cells and links for its full plan. At the last sample Tidelands reserved 2,205 organism slots for 1,420 living bodies and 785 embryos. Neither run blocked an allocation.

## Checks

Run `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu*.test.mjs` with Chrome and WebGPU. The controlled journey advances the clock beyond a million ticks to check for age-based expiry, then varies light, nutrients and clearance separately. The feeding test follows a 39-unit seed through a four-unit meal and verifies that the hatchling receives 35. Other checks cover competing mouths, incompatible coats, arena expansion, reuse, old saves and recovery after reloading.

GPU save format 7 includes the seed bank and totals. Formats 2–6 open with an empty bank and inherited starting traits assigned to existing families. Two older worlds (versions 2 and 5) ran for 1,024 more ticks and preserved their new counts after saving and reopening.

## Cost in a mature 32× world

Chrome started both builds from the same Archipelago archive at tick 924,413 with 23,112 living bodies and 334,889 living cells. Each ran an 80-tick warmup and eight alternating 80-tick windows, drawing every eight ticks and waiting for the queue. Checkpoint 554 averaged 37.30 ticks/s across measured windows. The seed build averaged 37.20. The median paired cost was 0.064 ms/tick. These short windows included different births and deaths, and the difference was smaller than the run-to-run variation.

After 720 ticks the seed build had released 651 seeds, of which 32 had sprouted, 11 had been eaten and 608 remained dormant. There were no blocked allocations. The measurement covers the start of dispersal in a mature world. A larger bank could cost more after many generations.
