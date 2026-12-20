# Can an animal inherit learning before it grows a neuron?

[Watch the first stroke of #337](first-controller.html). Both copies grew a neuron at age 187 ticks. The next tick, the same jet pushed with an impulse of 0.86 on the left and 2.05 on the right. Neither animal had learned from a single training batch. Only the animal on the left had received changes learned by its parent.

[![At tick 5,078 the animal on the left takes 28.03 energy and narrowly passes the animal on the right](images/first-controller.jpg)](first-controller.html)

Choose **One copy eats**. At +117 the animal on the right took food and the animal on the left missed out. Then choose **Food lead changes** at +248. Switch the graph from loose food to distance traveled. The copy on the left ate more despite covering less ground. Both continued learning, and their movements changed what they could encounter next.

## Try it in the water

In a new world, pause and choose **Ecosystem → Find an organism → Development → Waiting for a first neuron**. A match has no working brain yet. Its parent supplied neural weights it could use later. Open **Two futures → Test parental learning**. The first neuron may never grow during the window. You can also combine **Inherited wiring after birth** with a second filter to find animals still using a late controller. The neural readings show the age at which it grew and which parent supplied it.

A lilac ring marks the controller. The arrows on each jet or swimmer show the measured impulse applied to the body. Arrow length compresses the range of magnitudes. The line behind the animal traces its center, which can move even when every motor is quiet. The energy readings count income since the replay began. Reserve also reflects spending, transfers and losses.

## A gap in inheritance

In a 4× Archipelago with seed 1321, #241 grew its first controller at tick 3,543. It had completed 111 learning updates when #337 was born at 4,663. The offspring had a jet and no neuron. Under rules 145 the parent's learned weights were discarded. When the first neuron grew 187 ticks later, that inheritance opportunity was gone.

Under rules 146, a successful direct birth or fertilization can leave a detached copy with an offspring that has no neuron. A pollen donor contributes the copy taken at release. A seed parent contributes at fertilization. A cross uses only the parent selected for neural transmission. An absent controller supplies nothing. Dormant seeds retain the copy across storage, dispersal and restart. Old worlds keep their original rules.

At first expression the same inheritance machinery used at birth matches sensory channels, motor outputs, recurrent units and local neurons. The offspring's genes control the fraction of the learned change it can receive. Working memory, observations and actions start fresh. A coincidental match in age and cell number cannot transfer a connection. Shortened identifiers also require the matching ancestry. Unmatched tissue can still develop. Connections to future inherited sites can wait for those sites under the existing rules.

The original copy is discarded after the first use. Losing a controller cannot reload it, and reproducing before growing a neuron cannot pass on an unused copy. The mechanism adds no incentive to grow a brain, eat a certain food or move.

## What changed in four worlds?

Each Archipelago ran through tick 6,500 with full soft bodies and WebGPU water. The rules 145 runs reproduced all four [previous world hashes](data/bud-order.csv). Counts below include each jet and swimmer that emerged after birth, even if it later fell away. Arm counts use the connected arms at placement. Siblings and cells on one animal share much of their history.

| Rules and group | Motors | Ever had control while attached | Fresh command verified | Wake and recoil |
| --- | ---: | ---: | ---: | ---: |
| 145, two or more linked arms | 120 | 119 | 119 | 118 |
| 145, fewer linked arms | 129 | 102 | 102 | 102 |
| 146, two or more linked arms | 114 | 113 | 113 | 113 |
| 146, fewer linked arms | 125 | 100 | 100 | 100 |

Every controlled motor had all four output channels. In the older runs, jet 20 on #205 received 117 verified draws without pushing. Three motors had to wait for a first neuron. Of 28 with no controller during observation, one grew after the previous controller was lost. The other 27 were on animals with no observed controller through death or the end of follow-up. The [cell records](data/grown-motors.csv) give the observation times. The output count alone would hide these differences.

| Seed | Scale | Living at 6,500, old → new | New births in run | Carried weights at admission | First controllers observed | Peak numeric bytes carried |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 4× | 215 → 202 | 307 | 17 | 2 | 793,240 |
| 6113 | 8× | 211 → 209 | 312 | 16 | 2 | 588,976 |
| 8053 | 4× | 78 → 78 | 106 | 5 | 0 | 165,952 |
| 9461 | 4× | 10 → 10 | 47 | 1 | 0 | 98,352 |

[All 39 recipients](data/late-inheritance.csv) include three crosses. All four observed expressions came from direct births. The 35 others had different exposure times and some were still alive. The [world totals](data/controller-worlds.csv) call the cumulative count at admission `waiting`. The memory estimate sums the numeric arrays per living carrier. It can double count shared templates and omits descriptors, dormant seeds and allocator overhead. Only two worlds diverged by the stopping point. These changes give little evidence about long-term diversity.

## Four paired continuations

For each first expression, restore the same complete world 20 ticks before it happened. In one copy replace the selected donor's learned weights with its own innate values, including a zero baseline for learned sensory links. This removes changes the parent carried from earlier generations too. The recipient keeps its normal development, mutation, exploration and learning. A different feedback bound can affect mutation acceptance. The replay flags any difference in the active network's innate coefficients at first expression. They matched in all four pairs.

The ordinary world matched its uninterrupted digest after 600 ticks in all four cases. Every pre-expression frame matched across copies, as did the body pose at expression. In all four the first impulse differed one tick later, before either animal had trained. Each pair below gives ordinary inheritance first. The time window starts at the saved tick.

| Animal | Age at first neuron | Matched parameters | First impulse | Loose food at +120 | Loose food at +600 | Light at +600 | Reserve at +600 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| #337 | 187 | 1,552 | 0.860 / 2.053 | 67 / 90 | 318 / 210 | 0 / 0 | 465 / 244 |
| #339 | 321 | 1,620 | 4.571 / 5.140 | 352 / 177 | 355 / 350 | 317 / 449 | 822 / 896 |
| #787 | 3,222 | 1,262 | 6.107 / 6.213 | 0 / 0 | 43 / 0 | 980 / 1,043 | 1,068 / 1,100 |
| #975 | 83 | 2,204 | 4.373 / 4.365 | 0 / 0 | 0 / 0 | 1,046 / 1,046 | 700 / 700 |

[Read the measurements and end hashes](data/late-brains.csv). The count includes matched weights with zero change. The recorded shift is the root mean square learned change at transfer. None of these eight copies reproduced in the window. A larger meal did not reliably predict a larger remaining reserve. These four cases were selected by expression before a cutoff, and two share a world. They demonstrate transmission and a physical consequence, with no estimate of its general fitness benefit.

## Was #337 steering toward food?

For this follow-up, start at the same saved tick, grow the controller each way, then apply a second intervention from tick 4,851 through 5,430. #337 was the only one of the four that fed entirely on loose food over the comparison. [Ten complete continuations](data/first-stroke-controls.csv) give these results.

| Second intervention | Food with parental learning | Food without it | Offspring in each copy |
| --- | ---: | ---: | ---: |
| None | 318.40 | 210.41 | 0 |
| Reverse first new particle's bearing | 318.41 | 210.40 | 0 |
| Mute all loose food vision | 311.38 | 230.54 | 0 |
| Undo learning updates after the first batch | 319.30 | 213.80 | 0 |
| Block all jet and swimmer propulsion | 577.93 | 578.11 | 1 |

Both copies first saw a particle 7.04 units clear of the nearest mouth. Reversing its direction in the eye changed three readings. The particle still fed the animal at tick 4,861 either way, with or without parental learning. This catch gives little reason to credit visual steering.

With propulsion blocked, commands still cost energy. Water, contact and muscles could move the body. Both copies traveled about 34 units after expression, ate more and reproduced. The inherited changes improved the result relative to an animal using its innate weights here. Drifting with propulsion disabled gave a stronger result in both cases. Next, test whether movement pays in other feeding environments, especially near a patch edge. The blocked copies could reach different food and affect the water differently. This experiment cannot price movement independently of those changes.

## Verification and cost

Eight additional 600-tick native WebGPU replays reproduced every measured frame and final world hash. Individual runs with 167–199 animals at the split took 7.3–11.0 seconds each with other checks running on the same machine. These are end-to-end trial stepping times including local pose capture, excluding restore and hashing. They are not a benchmark of the maximum world size.

In Chrome, the served and offline apps both restored the 4× save at tick 4,670, offered eight matches, ran a 300-tick pair for #337 and reopened the downloaded replay at +181. That earlier opening includes 160 extra ticks before the saved tick used above, so intake totals differ. The selected subject had a living late controller on reload at tick 4,900. A separate CPU test followed a natural first neuron in Basin seed 6113, #137, at age 582. Controlled tests cover pollen selection, dormant seeds, cancellation, loss, regrowth and a mutation that changes the innate comparison.

## Reproduce the study

Use the [native WebGPU runner](../scripts/native-flow.mjs) with the optional webgpu package. The first two commands generate the two censuses. The third saves full opening worlds and records all four 600-tick continuations in pairs. The export writes the four long HTML replays beside the saves and a 300-tick excerpt with the data tables under the last destination. The final command writes the additional controls beside the saves.

```sh
node scripts/audit-grown-motors.mjs artifacts/controllers 145
node scripts/audit-grown-motors.mjs artifacts/controllers 146 all 4670 4849 4900 5600
node scripts/replay-first-controller.mjs artifacts/controllers artifacts/controllers/pairs
node scripts/publish-first-controller.mjs artifacts/controllers artifacts/controllers/pairs artifacts/controllers/report
node scripts/first-stroke-controls.mjs artifacts/controllers/pairs
```
