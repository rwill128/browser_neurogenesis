# Green dye in the GPU world

Pause and select **Chloroplasts** under **Live cell types**. Two mint dots on a chloroplast identify the cells releasing dye. The inspector shows the number of emitters and the average improvement in light conversion across that animal's live chloroplasts. Select **Fangs** to see which direction a hunter favors and the strength of its response. The arrows cycle through examples.

## Can a hunter find a plant by scent alone?

![Four simultaneous trials at tick 321. The hunter following the plume is about to reach a leaf.](images/gpu-green-hunt.jpg)

In this controlled trial, three chloroplasts had 480 ticks to release dye into a constant rightward current. We placed a fang and swimmer 120 units downstream. Their ordinary prey detection radius is 96 units. We disabled direct pursuit, baseline swimming and passive drift of the animals. The same GPU transport, soft-body mechanics, powered movement, contacts and tissue damage ran in all four lanes.

| Response | Emission | Fang displacement toward the plant after 300 ticks | First bite |
| --- | --- | ---: | ---: |
| Seek stronger | On | +69.48 | 323 |
| Ignore | On | 0 | None |
| Seek weaker | On | −29.03 | None |
| Seek stronger | Off | 0 | None |

The first hunter collected raw prey on tick 323. The plant lost a leaf on tick 326. None of the controls fed in 450 ticks. The hunter had no gut. This experiment establishes that sensing can lead to capture. Digestion, lifetime profit and successful reproduction need separate evidence. The [hardware test](../node-harness/tests/gpuGreenSense.test.mjs) also checks reversed gradients, a flat field, powered feet, jets, damaged fangs and competition with direct prey sensing.

## What evolves

* Each chloroplast inherits an emission switch. About one quarter of founder chloroplasts start on. For a birth selected for mutation, each inherited chloroplast has a 2% chance to flip its switch. A new leaf copies the switch of the tissue donor. The switch stays with the plan through growth and repair. Missing and dormant leaves emit nothing.
* Fanged bodies can favor stronger dye, favor weaker dye or ignore it. The sign, weight and switch can mutate. The opening population has roughly equal chances of the three responses. A body without active fangs cannot read the gradient.
* Each working fang samples the field ten world units on either side along each axis. A weak difference has little influence. The strongest contrast saturates the response at the gene's weight. Opposing signals from different fangs can cancel. The resulting direction competes with food, prey, spacing and terrain. Mouth avoidance can still steer away from a threat. The animal needs a powered movement cell and pays the normal movement cost.

## What travels

There is one concentration field. Every four ticks each active emitter deposits dye across four neighboring tiles, proportional to leaf radius. The water carries it, diffusion spreads it across the same periodic grid, and its half-life is 180 ticks. On land the dye can still diffuse. The renderer, chloroplasts and fangs sample the same field. There are no inherited effects from the worker simulator's dye system.

The bonus applies after leaves compete for sunlight. At concentration *c*, conversion increases by 0.25 × *c* / (0.25 + *c*). At 0.25 concentration that is a 12.5% improvement. The field caps at 3, limiting the gain to 23.1%. No light means no harvest. There is no extra energy charge for emission. The intended risks are leaving a trail toward the plant and sharing the benefit with neighbors, including those that emit nothing.

GPU archives now save the plume, switches and response genes. Opening versions 2–4 starts with clear water and silent leaves. The existing population can acquire emission through mutation. Hunters receive reproducible initial responses. Older files keep their original contents on disk.

## Observations in ordinary worlds

Two 4× worlds ran for 7,200 ticks each with population floors off. These are samples at the final tick. The efficiency columns show the mean multiplier increase across living leaves before accounting for how much light was available. [Full samples](data/gpu-green-survey.csv) include the starting populations and intermediate counts.

| World | Emitting leaves | Emitter gain | Other leaf gain | Seek stronger / weaker / off among fang carriers |
| --- | ---: | ---: | ---: | ---: |
| Tidelands 1467904446 | 1,095 of 4,776 | 7.0% | 3.5% | 148 / 122 / 79 |
| Archipelago 1321 | 1,232 of 4,158 | 7.0% | 4.5% | 118 / 240 / 108 |

The two populations ended with different preferences. The counts include carriers lacking locomotion. Founder success, mixed feeding and other linked traits could explain the differences. Tidelands reached its 1,232 body slots. To measure selection, compare lifetime intake and offspring for the same starting hunters with the response reversed or disabled across additional seeds.

## Performance

The GPU reuses the nutrient scratch plane and cleared claims for dye transport. Sensing shares the working fang index. The inspector runs on demand while paused. The persistent 3,072² concentration field costs 36 MiB at 32×, plus four bytes per body for the response. Rendering the tint uses the existing water pass.

[Paired measurements](data/gpu-green-cost.csv) used 32× Archipelago 1469804446 with one draw per eight ticks in Chrome. Each build warmed up for 64 ticks, then ran ten alternating pairs of 64 ticks.

* A fresh map started at 11,264 animals and 142,899 living cells. Overall throughput went from 53.85 to 52.96 ticks/s. Median paired tick cost increased by 0.30 ms or 1.62%.
* The older archive at tick 924,413 started with 23,112 animals and 334,889 cells. Median throughput went from 27.73 to 27.50 ticks/s, with considerable variation between rounds. Its plants started with emission off, so the fresh run better represents active dye.
