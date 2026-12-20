# What does it cost to live across the shelf edge?

[Follow the cell recycling experiment](CELL-RECYCLING.md) for the results under rules 119, including a replay where a change in metabolism changed the path of the mouth.

Two offspring of #1195 arrived on tick 7,366, forty-four world units apart. Both began with 468 energy. At age 142, #1396 had **0.11** left and #1397 had **428.42**. Neither had eaten. They had traveled almost exactly the same distance.

[Play both lives together](shelf-siblings.html) in a local browser. Drag to age 142, step once, and inspect a cell on the shallower sibling. The page contains 745 reserve readings and 48 sampled poses from the same 8× Archipelago. Poses are less frequent than reserve readings.

[![Living siblings at the shelf edge with synchronized reserves and individual cell costs](images/shelf-siblings.jpg)](shelf-siblings.html)

| At age 142, rules 117, seed 6101 | #1396 | #1397 |
| --- | ---: | ---: |
| Center depth at birth | 0.880 | 0.169 |
| Cells at birth | 11 | 12 |
| Distance traveled | 28.14 | 28.12 |
| Sunlight collected | 4.13 | 134.51 |
| Base maintenance | 310.97 | 111.72 |
| Specialized organs | 150.49 | 50.13 |
| Coating | 8.70 | 10.13 |

These are selected costs. The siblings inherited different tissues and membranes. #1396 died on the next tick. #1397 was alive at age 600 with 79.88 left. The comparison raised a question we could test by returning to their birth save.

## Which part of the bill mattered?

We replayed the entire world four times per animal. One run checked that observing the normal run left the final world digest intact. In each alternate run we changed only the multiplier used to price the selected animal's cellular work. One calculation used ideal pressure fit at each cell's actual nutrient concentration. The other used reference dissolved nutrients of 1 at the actual pressure fit. Neither changes the water, the light, digestion or how the membrane adapts. The starting sensory readings, commands and water exposures agreed.

| Charge calculation | #1396 first tick of tissue costs | #1396 outcome | #1397 reserve at age 600 |
| --- | ---: | --- | ---: |
| Ordinary | 3.542 | Died at 143 | 79.88 |
| Perfect depth fit | 2.809 | Died at 190 | 254.68 |
| Nutrients at 1 | 0.654 | Alive at 600 with 253.84 | 400.59 |

First tick costs include coating. Further movement and encounters can diverge after the first charge. Neither sibling ate or had young in these 600 ticks in any run. A final charge can exceed the remaining reserve. In this case, low dissolved nutrients mattered more than the pressure mismatch. The reference prices are diagnostic. No animal can ask for those prices in a normal world.

## Inspect a living animal

Select **Organism → Base upkeep**. The diagram uses the current pose. Each cell samples the same water tile and membrane equation used by the engine. Cool blue marks up to 1 energy per simulated second per cell, yellow 4 and red 16 or more. Rings locate the extremes. The three totals sum the individual rates. A center point would miss cells on the far side of a boundary.

![Selected animal and a map of individual tissue costs](images/upkeep.jpg)

The rates describe the cost of maintaining this pose, excluding specialized organs and coating. The animal may have moved since its last charge. **Lifetime tissue costs** uses measured counters, includes coating repair and counts muscle tension and work once. Growth, reproduction and losses to predators fall outside that breakdown. Older recordings without cost measurements omit this view.

Every living eye used its own receptor, but through rules 117 only the first eye incurred the additional eye cost. Reordering cells could change the bill. **Rules 118 charge every eye at its own location**, even in darkness. An opposed pair of eyes in the test saw different grains and paid local multipliers of 1 and 8.887. Losing an eye removes its charge. Resumed worlds retain their original rules.

## How common was the survival gap?

We followed all direct births after tick 2,400 in three 8× Archipelagos through tick 9,600. Offshore means a center depth of at least 0.82 at birth. This cutoff is used for counting. Physiology responds to each cell's local exposure. Births after tick 9,000 were excluded from the 600-tick survival denominator whether or not the animal had died.

Under rules 117, 31 were born offshore. Among 28 with enough follow-up, nine ate loose food, 25 died of energy depletion and three lived to 600 anywhere. At birth the median distance to shallower water was only 6.81 units. The shortest distance across the periodic depth field ignores currents and obstacles.

Sixteen parents also had a shallower direct offspring in the enrollment window. We took the closest in birth tick, breaking ties by earlier birth then smaller ID. **One of 16 offshore siblings and all 16 shallower siblings lived to 600.** Including every eligible shallower sibling gave 23 of 25. Only the pair above arrived together. The median birth gap was 939 ticks. Related animals share histories and inherit different traits. These observations cannot isolate a depth effect.

| Average per pair, rules 117 | Offshore | Shallower |
| --- | ---: | ---: |
| Starting energy | 560.63 | 524.06 |
| Starting cells | 11.06 | 11.06 |
| First 60 ticks, base cost per cell per simulated second | 6.77 | 1.24 |
| Loose food at equal age | 45.27 | 78.02 |
| Sunlight at equal age | 7.87 | 337.98 |
| Base cost at equal age | 395.39 | 80.69 |
| Specialized organs at equal age | 191.79 | 30.08 |
| Coating at equal age | 12.40 | 13.15 |

All pairs survived the first 60 ticks. Early rates divide the actual base charge by living cell updates and multiply by 60. Equal age ends at the last age both siblings were alive, capped at 600 and averaging 292.75 ticks. In every pair the offshore sibling paid higher base and organ costs and collected less gross energy. No sibling had registered young by age 600.

<details>
<summary>All 16 pairs, including birth ticks and distance to the depth boundary</summary>

A is offshore and B is shallower. Distance is in world units at birth. Alive means observed at 600 ticks. The last column counts children through that age.

| Seed | Parent | Offshore | Shallower | Birth A | Birth B | A to contour | Depth A | Depth B | Age 600 A or death age | Age 600 B or death age | Children A / B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 6101 | 1062 | 1166 | 1439 | 6136 | 7607 | 10.1 | 0.93 | 0.07 | 183 | alive | 0 / 0 |
| 6101 | 869 | 1348 | 1091 | 7161 | 5561 | 0.9 | 0.88 | 0.08 | 392 | alive | 0 / 0 |
| 6101 | 1195 | 1396 | 1397 | 7366 | 7366 | 1.55 | 0.88 | 0.17 | 143 | alive | 0 / 0 |
| 6101 | 1201 | 1631 | 1401 | 8508 | 7382 | 4.85 | 0.9 | 0.02 | 152 | alive | 0 / 0 |
| 6101 | 1123 | 1664 | 1291 | 8650 | 6858 | 23.64 | 0.94 | 0.44 | alive | alive | 0 / 0 |
| 6101 | 1269 | 1727 | 1469 | 8922 | 7759 | 17.52 | 0.98 | 0.31 | 313 | alive | 0 / 0 |
| 8123 | 162 | 897 | 791 | 4223 | 2498 | 42.28 | 1 | 0.27 | 260 | alive | 0 / 0 |
| 8123 | 752 | 975 | 895 | 5046 | 4199 | 7.33 | 0.92 | 0.18 | 221 | alive | 0 / 0 |
| 8123 | 822 | 1044 | 959 | 5678 | 4927 | 13.22 | 0.92 | 0 | 300 | alive | 0 / 0 |
| 8123 | 959 | 1438 | 1035 | 8082 | 5574 | 33.81 | 1 | 0.12 | 278 | alive | 0 / 0 |
| 8123 | 871 | 1488 | 1361 | 8403 | 7723 | 6.05 | 0.87 | 0.3 | 536 | alive | 0 / 0 |
| 8123 | 1353 | 1611 | 1478 | 8988 | 8340 | 3.05 | 0.86 | 0.02 | 336 | alive | 0 / 0 |
| 4093 | 741 | 957 | 897 | 4862 | 4183 | 3.63 | 0.85 | 0.18 | 168 | alive | 0 / 0 |
| 4093 | 830 | 983 | 919 | 5176 | 4410 | 2.03 | 0.85 | 0.17 | 223 | alive | 0 / 0 |
| 4093 | 796 | 1252 | 1113 | 7396 | 6365 | 16.31 | 0.94 | 0.14 | 413 | alive | 0 / 0 |
| 4093 | 917 | 1301 | 1200 | 7747 | 7067 | 5.89 | 0.86 | 0.26 | 181 | alive | 0 / 0 |

</details>

## The one offshore newborn that became a parent

| Seed | Living at 9,600, rules 117 | Living at 9,600, rules 118 | Offshore births, rules 118 | Eligible | Alive at 600 anywhere |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4093 | 423 | 370 | 8 | 8 | 2 |
| 6101 | 670 | 549 | 14 | 13 | 4 |
| 8123 | 573 | 438 | 13 | 11 | 1 |

The new runs had 35 offshore direct births and no offshore sprouts in the window. Only #1043 in seed 6101 became a direct parent by tick 9,600. It left deep water first. The populations followed different trajectories after eye costs changed. The difference in survival between rules does not establish that paying for eyes improved offshore survival.

At birth on tick 5,500, #1043 had an inherited pressure optimum of 0.782. Cell 4 caught two grains at tick 5,523 and cell 5 caught one at 5,526. By tick 5,698 it had collected 229.23 energy from the three grains and 2.39 from light. Its center crossed below 0.82 on tick 5,699 and never returned through 9,600. It had four direct offspring on the shelf at ticks 6,871, 7,843, 8,510 and 9,536.

**Did it seek out those grains?** Its one eye tracked foreign body cells. None of the grains entered its visual input. Removing or rotating the grain cue left the replays identical. Suppressing only its own direct jet and swimmer thrust still yielded all three catches, seven, seven and eight ticks later. Movement affected timing. This encounter gives no evidence of learned visual pursuit. Other muscles, body contacts and the water were still active.

## Repeat the interventions

Run with the native GPU setup from the project root. Digests refer to the recorded backend. Begin with the rules 117 birth save.

```sh
node scripts/audit-surfaces.mjs --rules 117 --scale 8 --seed 6101 --ticks 7366 --native-gpu --save before.ngz
node scripts/replay-upkeep.mjs --resume before.ngz --id 1396 --ticks 600 --native-gpu --expect 603c56782d8f72b9e712c8d755077e58b020cc551ad5e022b27bb5416e51901a
node scripts/replay-upkeep.mjs --resume before.ngz --id 1397 --ticks 600 --native-gpu
```

For the crossing, restore the same birth save separately for each grain.

```sh
node scripts/audit-surfaces.mjs --rules 118 --scale 8 --seed 6101 --ticks 5500 --native-gpu --save crossing.ngz
node scripts/replay-upkeep.mjs --resume crossing.ngz --id 1043 --ticks 1400 --native-gpu
for grain in 6804350253490112 5711554578963022 2161512334741070
do
  node scripts/replay-particle.mjs --resume crossing.ngz --id 1043 --start 5500 --ticks 42 --particle "$grain" --native-gpu
done
```

Eight alternating native GPU runs of seed 4093 at 8× used 60 warmup ticks and 240 measured ticks each. Pooled throughput was 73.83 ticks/s under 117 and 75.87 under 118, or 2.245 and 2.192 μs per cell update. The 95th percentile tick took 23.55–24.19 and 23.26–24.20 ms respectively. Each rule repeated its terminal digest four times. The workloads differed by about 5,000 cell updates per sample, so these measurements support comparable performance.

The next experiment is to test a heritable tradeoff between retaining material in poor water and absorbing fresh material in rich water. It needs an explicit accounting of what enters, what is spent and what can be recovered. The runs above still use the original nutrient penalty.
