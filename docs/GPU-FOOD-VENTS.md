# Food and reproduction in deep water

In a GPU world, pause and click **Find food vent** in the Population panel. Click **Next vent** to visit another source, then play to see the current carry food downstream. A fresh world starts with empty vents. The first strong pulse can take several seconds.

![A jet of floating food and nearby organisms in dark water](images/gpu-food-vent.jpg)

Tidelands 4×, seed 1467904446, first vent, tick 540. The gold dots are edible particles.

## Where births can happen

Through checkpoint 543, depth 0.82 was a hard boundary. The nursery rejected a parent whose center was at or beyond that depth. It also skipped each proposed offspring position at or beyond it. Stored food could never overcome either check.

Checkpoint 544 removes both checks from the resident GPU solver. A parent still pays energy and needs room for the child. Local nutrients and stored provisions supply the building material. In a controlled dark basin at depth 0.95 a parent produced a living two-cell child even with zero local nutrients by paying with provisions. Insufficient energy or missing material still prevented birth without charging the parent.

Photosynthesis still falls to zero at 0.82. The usual plankton source also fades out there. A mouth can eat drifting food in the dark and a hunter can feed on other animals. The older worker simulator retains its historical rules.

## How the food moves

A seed fixes up to eight vents in a 4× world, scaling to 512 in a 32× world. The sampler favors locations with the most open dark water around them. Each center needs depth at least 0.90 and light at most 0.015. At least 112 world units separate it from shallow, bright or dry tiles, including across wrapped edges. Centers avoid rocks and stay at least 410 units apart. Some maps fit fewer vents.

Each source has a period of 136–289 ticks and a slowly turning jet. Grains spread out at launch and take on the usual current influence over 60 ticks. The food setting and regional climate affect emission. The supply adds edible matter directly without changing sunlight or dissolved nutrients. It shares the existing finite particle slots, spoilage, mouth claims and storage rules. A full pool discards new proposals.

The opening map supplies the vent coordinates once. The existing GPU food pass drives the pulses from the saved clock. The save contains the moving particles and their ages. Reopening an older GPU archive enables the new rules without changing the file.

## What happened in four runs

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

## Supply and speed

In a separate comparison against checkpoint 543 at tick 3,600, we counted live particles more than 100 units inside water with depth at least 0.82 and light at most 0.05. Distances include wrapped edges. The count went from 93 to 951 in Tidelands and 376 to 1,029 in Archipelago. Both maps had 19,200 particle slots with thousands still free at each sample. This comparison includes both changes.

For the [32× timing comparison](data/gpu-vent-cost.csv), both builds opened the same Archipelago archive at tick 924,413 with 23,112 animals and 334,889 living cells. Chrome drew once every eight ticks. After a 64-tick warmup, ten pairs of 64 ticks alternated build order. Overall throughput went from 31.74 to 31.52 ticks/s. Median paired time rose 0.027 ms per tick. The runs diverged to 23,336 and 23,552 animals respectively, with no capacity rejections. This short benchmark includes the changing workload and does not measure display frame rate.
