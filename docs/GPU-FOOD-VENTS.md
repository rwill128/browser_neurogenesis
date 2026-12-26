# Food and reproduction in deep water

In a GPU world, pause and click **Find food vent** in the Population panel. Click **Next vent** to visit another source, then play to see the current carry food downstream. A fresh world starts with empty vents. The first strong pulse can take several seconds.

![The same vent at tick 545 with food streaming from a point on the left and spread over the seabed on the right](images/gpu-vent-spread.jpg)

[Watch the first 720 ticks side by side](images/gpu-vent-spread.mp4). Tidelands 4×, seed 1467904446, first vent. The gold dots are edible particles.

## How much does a wider outlet change crowding?

Checkpoint 552 spreads the old 6 × 6 outlet across a patch up to 288 units wide. Near a coast the radius shrinks to leave at least 12 units of clearance on the original seabed. At load time the simulator finds whole tiles inside the patch in deep, dark, open water, including across map seams. It excludes tiles that could place a grain inside a rock. The existing GPU pulse picks a tile uniformly and a random position within it. This keeps the center from getting more food per unit area. Every vent keeps its clock, climate, energy distribution and initial jet velocity. A loaded save retains grains already in flight.

In the [controlled test](../node-harness/tests/gpuFoodVents.test.mjs), 320 ticks in still dark water produced all 331 expected grains and 22,488.98 units of food. Only 21 grains were within 36 units of a vent center at the end. Another 194 were more than 96 units from any center.

We also ran the same four 4× starts with both builds for 9,600 ticks. At ticks 6,000, 7,200, 8,400 and 9,600 we counted vent grains and distinct organisms with a living mouth within 200 units of each center. We searched for the busiest circle of radius 36 on a 10-unit grid out to 160 units from each center, separately for mouths and grains. Distances wrap. Each row pools counts over the sampled vents and times, so an animal can appear in successive samples.

| World and seed | Share of grains in busiest circle, before → after | Mean organisms in busiest circle, before → after |
| --- | ---: | ---: |
| Archipelago 1321 | 42.6% → 21.1% | 3.47 → 2.34 |
| Archipelago 1467904446 | 48.2% → 23.4% | 5.91 → 4.03 |
| Tidelands 1321 | 33.2% → 20.6% | 3.43 → 4.07 |
| Tidelands 1467904446 | 32.7% → 21.6% | 4.46 → 6.61 |

Across 120 vent observations per build the share of nearby mouth carriers at the center fell from 13.6% to 7.7%. In the busiest circle it fell from 36.3% to 27.0%. The mean peak group size changed little overall, from 4.34 to 4.19. Tidelands had 42.5% more nearby mouth carriers and larger groups. These runs leave open whether the increase came from more births, migration or both.

[All samples](data/gpu-vent-spread.csv) use `base` for checkpoint 551 and `exp` for 552. The suffixes `200`, `36` and `Peak36` identify the catchment, central circle and busiest circle. Rendering ran every 32 ticks in these comparisons.

Both builds also opened the same 32× Archipelago save at tick 924,413 with 23,112 organisms and 334,889 living cells. With one draw per eight ticks and a 64-tick warmup, median throughput over ten alternating 64-tick windows was 39.77 ticks/s before and 38.71 after. The median paired change was +0.515 ms per tick (+2.1%). The full simulation advanced throughout, ending with 325,192 and 325,823 living cells respectively. [Paired timings](data/gpu-vent-spread-cost.csv)

## Where births can happen

Through checkpoint 543, depth 0.82 was a hard boundary. The nursery rejected a parent whose center was at or beyond that depth. It also skipped each proposed offspring position at or beyond it. Stored food could never overcome either check.

Checkpoint 544 removes both checks from the resident GPU solver. A parent still pays energy and needs room for the child. Local nutrients and stored provisions supply the building material. In a controlled dark basin at depth 0.95 a parent produced a living two-cell child even with zero local nutrients by paying with provisions. Insufficient energy or missing material still prevented birth without charging the parent.

Photosynthesis still falls to zero at 0.82. The usual plankton source also fades out there. A mouth can eat drifting food in the dark and a hunter can feed on other animals. The older worker simulator retains its historical rules.

## How the food moves

A seed fixes up to eight vents in a 4× world, scaling to 512 in a 32× world. The sampler favors locations with the most open dark water around them. Each center needs depth at least 0.90 and light at most 0.015. At least 112 world units separate it from shallow, bright or dry tiles, including across wrapped edges. Centers avoid rocks and stay at least 410 units apart. Some maps fit fewer vents.

Each source has a period of 136–289 ticks and a slowly turning jet. Grains spread out at launch and take on the usual current influence over 60 ticks. The food setting and regional climate affect emission. The supply adds edible matter directly without changing sunlight or dissolved nutrients. It shares the existing finite particle slots, spoilage, mouth claims and storage rules. A full pool discards new proposals.

The opening map supplies the vent coordinates once. The existing GPU food pass drives the pulses from the saved clock. The save contains the moving particles and their ages. Reopening an older GPU archive enables the new rules without changing the file.

## Original point sources at checkpoint 544

We ran two 4× seeds for 12,000 ticks apiece with and without the new sources. All four runs allowed offshore births and had population floors off. The control disabled only the vent list. We counted a birth offshore when both the live parent's center and the hatch position reached depth 0.82 or greater.

| World | Vents | Offshore births by tick 4,800 | Offshore births by tick 12,000 | Offshore-born animals that reproduced offshore | Longest chain of offshore births |
| --- | ---: | ---: | ---: | ---: | ---: |
| Archipelago 1321 | 0 | 34 | 85 | 11 | 4 |
| Archipelago 1321 | 8 | 124 | 416 | 137 | 6 |
| Tidelands 1467904446 | 0 | 71 | 115 | 24 | 5 |
| Tidelands 1467904446 | 7 | 143 | 268 | 83 | 6 |

For 372 of 416 Archipelago births and 224 of 268 Tidelands births offshore, the parent had eaten vent food at depth before reproducing. We counted positive transfers into a mouth and reset the count when an organism slot changed hands. Several bites can come from the same grain. These counts establish feeding and ancestry. They cannot tell us how long individuals stayed offshore between births or what share of a child's energy came from a vent.

In Tidelands, #176 → #453 → #570 → #824 → #1136 → #1557 → #1671 spans six births at depths above 0.97. At each birth the parent had living mouths and lacked living chloroplasts and fangs. The first parent had never eaten vent food. The next five had all eaten it at depth. [See the two family histories](data/gpu-vent-families.csv) and [birth counts every 1,200 ticks](data/gpu-vent-births.csv).

No run recorded a capacity rejection through tick 4,800. Both Tidelands runs later reached all 1,232 body slots. Repeated retries account for part of the 117,762 blocked attempts with vents and 54,025 without. Even with more offshore births, Tidelands had fewer total births with vents by tick 12,000 (1,629 versus 1,756). Archipelago recorded 250 capacity rejections with vents and zero without. These are individual runs on two seeds, with increasing storage pressure late in the comparison.

## Supply and speed at checkpoint 544

In a separate comparison against checkpoint 543 at tick 3,600, we counted live particles more than 100 units inside water with depth at least 0.82 and light at most 0.05. Distances include wrapped edges. The count went from 93 to 951 in Tidelands and 376 to 1,029 in Archipelago. Both maps had 19,200 particle slots with thousands still free at each sample. This comparison includes both changes.

For the [32× timing comparison](data/gpu-vent-cost.csv), both builds opened the same Archipelago archive at tick 924,413 with 23,112 animals and 334,889 living cells. Chrome drew once every eight ticks. After a 64-tick warmup, ten pairs of 64 ticks alternated build order. Overall throughput went from 31.74 to 31.52 ticks/s. Median paired time rose 0.027 ms per tick. The runs diverged to 23,336 and 23,552 animals respectively, with no capacity rejections. This short benchmark includes the changing workload and does not measure display frame rate.
