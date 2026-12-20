# Can a current support a family offshore?

**[Follow the shelf water](shelf-water.html)** from tick 3,000 to 3,600. Switch between the material we marked and all the dissolved nutrients in the water. Select any two tiles to measure their separation. The line measures straight-line distance. We cannot reconstruct individual molecules' paths.

In three 8× Archipelagos, **18 of 38 eligible offshore newborns stayed in deep water for their first 600 ticks**, up from 3 of 27 with stationary nutrients. Most of the difference came from one world. Only one offshore-born animal reproduced offshore without leaving first. Its child died there. That leaves the central question open.

![At tick 8,689 the eight-cell parent 1071 is beside a rock and its newborn 1148 is below and to the right. The Nutrients layer marks a tile carrying 0.61 against a local target of 0.24.](images/birth-1148.jpg)

## What to look for

Start a new Archipelago, select **Nutrients** and choose **Find surplus**. The gold ring marks the sampled tile furthest above its local recovery target. Turn on **Current** to see water direction and relative speed. Hover or tap to compare other samples. At wide zoom choose **Life** to see the residents. Watch a tongue of richer water move over dim terrain. Select an organism and open **Base upkeep → Cell recycling** to see how its cells used the local supply.

The color field uses the entire grid and saturates at 1.64. Water can hold up to 2. The readout rounds to hundredths and snaps to the nearest marked site on a grid of at most 96 × 96 samples. An animal beside the mark can occupy a different tile. Arrows use 32 directions and seven doubling speed bands starting at 0.125 world units per second. A surplus alone cannot identify the source. The replay above uses a separate tracer to do that.

## An eight-cell parent in Deep basin 20

In seed 5417, #1071 was born with 312 energy at tick 7,745, over depth 0.959. It had two mouths and a fang. It lived on plankton and a little light during the next 1,100 ticks. At tick 8,689, it gave birth to #1148 at depth 0.997. The parent first crossed into shallower water at tick 9,170.

Was material carried by the current necessary at the moment of birth? The parent's tile held 0.788 against a bed target of 0.349. The parent also held 10.49 in provisions, enough to pass the nutrient check even at the target. The child's tile held 0.823 against a target of 0.217. The birth drew 0.28 from the water and nothing from the store. The live map in the image samples a nearby tile after this transaction.

What about the preceding cost of living? We [replayed the whole world](../scripts/replay-upkeep.mjs) from birth through tick 8,845. In the second run only #1071 paid for cell work using the recovery target under each cell in its actual pose. This changes organ costs and demand for recycled material too. The water, withdrawals, physical intake and senses continued to operate normally. The first decision and exposures matched. The altered price ignores both depletion and transport. Later choices, motions, catches and reproductive opportunities could diverge.

| What #1071 paid for cell work | Plankton | Light | Total upkeep | To offspring | Final reserve |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local water | 849.48 | 4.47 | 405.31 | 312 | 368.38 |
| Bed target | 954.85 | 4.29 | 882.97 | 0 | 374.85 |

The second animal ate more, spent over twice as much on upkeep and had no offspring during the window. The comparison includes the consequences of the price change. It does not isolate a single requirement at tick 8,689.

We followed the ordinary family through tick 14,400 and matched the final save to an independent run without the family observer. #1148 ran out of energy at 9,927, last seen at depth 0.867. #1071 died at 11,231. The family added seven more offspring after tick 9,600, all in shallower water. One descendant still lived at the end.

## Where did the material come from?

The [observer](../scripts/trace-nutrients.mjs) marked all dissolved stock on the shelf at tick 3,000. Each tile was treated as well mixed. Bed additions were unmarked. Losses removed material in proportion to its share of the tile. We reconstructed transfer across each tile boundary from the actual velocity and stock, checking the result against the GPU field. Marking the material changed no forces or resources. The three ordinary worlds matched independent unobserved saves at tick 3,600.

| Seed | Marked at start | Marked stock offshore at 3,600 | Share of initial mark | Fresh marked supply to offshore cells over 600 ticks |
| --- | ---: | ---: | ---: | ---: |
| 9533 | 39,210.35 | 6,150.88 | 15.7% | 168.31 |
| 5417 | 44,173.54 | 6,384.53 | 14.5% | 303.09 |
| 7243 | 56,513.85 | 7,936.22 | 14.0% | 231.01 |

Stock sums concentrations over tiles. The last column measures cell-seconds of fresh material actually delivered for upkeep, excluding internal reuse. A cell can be offshore while its owner's center is outside. The largest error between reconstructed and actual concentration was below 0.00000026 over 450 transport passes. Cumulative changes in whole-field sums during transport alone were under 0.00008 per world in absolute value.

The interactive replay follows two large consumers of marked water in seed 9533. For a second comparison, we removed just the marked share from the **price calculation** for one animal's offshore cells at a time. Physical material remained available.

* **#175** drew 30.35 marked cell-seconds in the ordinary replay. At tick 3,197 cell 16 encountered 0.556. Removing the marked fraction from its quote gave 0.220, raising its price from 1.72 to 3.69. The animal died at tick 3,359 in the altered replay. Ordinarily it had 191.60 energy at 3,600 and died at 3,988 after leaving and returning.
* **#793** drew 27.11. At tick 3,600 its reserve was 616.84 with the ordinary price and 262.50 with the altered price. It died at 4,149 in the ordinary run.

These animals were picked for high exposure. Their sensitivity cannot be generalized to all residents.

## Three complete worlds

Each Archipelago began with 704 organisms. We compared rules 126 and 127 at the same seeds and watched every step from tick 3,000 through 9,600. The two versions could diverge from tick 4. Same-seed comparisons describe entire ecosystems. The individual replays above answer narrower questions. Each rules 127 continuation matched its uninterrupted world at ticks 3,000, 7,200 and 9,600.

For reporting, the shelf ends at depth 0.45 and offshore begins at 0.82. We use the body's center for residence. Survivors must stay offshore every tick to count as continuous. Births too late for the full observation window are excluded from its denominator.

| Seed | Offshore births, 126 → 127 | Continuously offshore to age 600 | Offshore residents at 9,600 | Offshore tiles with at least 0.58 nutrients at 9,600 |
| --- | ---: | ---: | ---: | ---: |
| 9533 | 4 → 9 | 0/3 → 2/9 | 13 → 19 | 1,088 → 15,681 |
| 5417 | 12 → 20 | 2/11 → 13/17 | 20 → 36 | 777 → 16,692 |
| 7243 | 14 → 15 | 1/13 → 3/12 | 27 → 31 | 900 → 15,821 |

* All 44 new offshore births were direct, from 43 parents. Thirteen used provisions. At tick 9,600 none of the roughly half a million offshore tiles per world met both the most permissive seed light and nutrient requirements. A nutrient reading alone says little about germination.
* By age 600, 18 stayed, one had left and returned, six lived elsewhere, 11 died before leaving and two died after departure. At age 1,200, five of 34 stayed, one had returned and three lived elsewhere. No earlier-rule child among 22 eligible survived to that age anywhere. Two offshore-born animals under rules 127 had direct offspring by tick 9,600.
* Of 86 final residents, 81 crossed into the band during observation. Previously 59 of 60 did. Of visits lasting at least 600 ticks, local gross intake covered recorded maintenance in 11 of 212, up from one of 57. Animals can visit many times. Net liquid energy carried in by movement was 242,686 compared with 62,641 earned during visits and 294,293 billed for maintenance. Terminal bills can exceed reserves. Reproduction, injury, clipping and other costs also matter.

**Next question.** Can a family support itself through several generations after the current shifts? Track feeding, sensory costs and inherited physiology for residents and recent arrivals separately. Also audit births across tile boundaries. The admission check samples the parent, while the remaining withdrawal is limited by the child's tile. A two-world check of 345 earlier births found no visible shortfall. This leaves open the possibility of an underfunded birth across a steep gradient.

## How the field moves

Every fourth tick, after local withdrawals, the [transport pass](../sim-server/public/observatory/solute.mjs) uses the same projected water velocity as the rest of the world. Each face uses the mean of its two endpoint velocities. We chose a mobile share of one half to model rapid exchange with the bed. There is no separate buried reserve. The proposed transfer is upstream concentration times the absolute travel in tiles, scaled by that share. Each face gives at most a quarter of the donor's stock and takes at most a quarter of the receiver's free space. Blocked material stays upstream. The neighbors meet across both seams.

Transport redistributes the finite stock. Local recovery every 12 ticks still moves each tile 2.275% toward its terrain target, adding or removing material. Light, membrane traits, upkeep rules, food budgets, birth and germination checks are unchanged. The first-order step spreads narrow features numerically. The transfer bounds slow fast currents, and residual convergence in the projected water can concentrate material. The tracer shares these limitations.

Native and browser WebGPU reuse two idle solver planes, with one extra readback per transport step. CPU fallback visits each face once. Headless integrations must await `world.fluid.settled()` after a GPU step before advancing or saving. Old saves retain their own rules. Full water frames carry at most 36 KiB of optional map readings. Frames without water omit the readings.

In 16 interleaved native launches on seed 4093 at 8×, each with 60 warmup and 240 timed steps, median speed went from 63.83 to 62.00 ticks/s, a 2.9% reduction. Median time per cell rose from 2.488 to 2.523 µs. Median 95th-percentile step time rose from 27.01 to 27.73 ms. All eight runs per version matched each other. These runs include food and recoil observers. The populations diverge between versions.

A separate startup test ran 12 full ticks each at 24× and 40×. The larger world held 17,600 organisms and 180,647 cells over a 3,840 × 3,840 water grid. The largest absolute change in total stock during any transport pass was under 0.000016. This tests allocation and three transfers per size. Long-run evidence here comes from 8×.

## Reproduce

From the repository root with [native WebGPU](../scripts/native-flow.mjs), use fresh output names per world. For the population table, repeat the first two commands with seeds 5417 and 7243 and with rules 126. The tracer requires rules 127. The example price intervention uses seed 9533.

```sh
node scripts/audit-surfaces.mjs --rules 127 --scale 8 --seed 9533 --native-gpu --ticks 3000 --save shelf.ngz
node scripts/audit-offshore-limits.mjs --resume shelf.ngz --native-gpu --ticks 6600 --check-tick 7200
node scripts/trace-nutrients.mjs --resume shelf.ngz --native-gpu --ticks 600
node scripts/trace-nutrients.mjs --resume shelf.ngz --native-gpu --ticks 600 --exclude-from-price 175
node scripts/audit-surfaces.mjs --rules 127 --scale 8 --seed 5417 --native-gpu --ticks 7745 --save birth.ngz
node scripts/replay-upkeep.mjs --resume birth.ngz --id 1071 --ticks 1100 --bed --native-gpu
node scripts/audit-surfaces.mjs --rules 127 --scale 8 --seed 5417 --native-gpu --ticks 9600 --save family.ngz
node scripts/audit-offshore-family.mjs --resume family.ngz --native-gpu --id 1071 --ticks 4800
```
