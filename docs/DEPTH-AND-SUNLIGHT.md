# Deep water and the shape of a canopy

Checkpoint 454 adds measurements to rules 176. The light budget, growth rules, climate, and costs are unchanged.

## What happens after leaving a bank?

I replayed the [Bank 2 exodus](BANK-2.md) with center depth recorded every step. At their final crossing, **none of the 92 emigrants** were in deep water. Median depth was 0.632 on the 0–1 scale. During the final trip 78 reached at least 0.82. At their last recorded positions, 75 were that deep, including 68 of the 83 that exhausted their reserves. The other 15 depletion deaths occurred in shallower water.

Among the 71 individuals observed for 500 uninterrupted steps on each side of their final exit, median energy from eating fell from 264 to 124. Median basic upkeep rose from 137 to 193. These windows measure a move away from the bank. They do not require 500 steps in the deep ocean.

The whole 8× Archipelago, seed 3396761542, from tick 36,000 through 48,000 had the following energy flows. Energy columns are means per living body per tick spent in each depth range.

| Depth | Light | Eating | Prey | Total intake | Basic upkeep | Births | Deaths | Deaths by depletion |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Shelf, up to 0.45 | 0.599 | 0.261 | 0.002 | 0.862 | 0.377 | 506 | 131 | 88 |
| Slope, between 0.45 and 0.82 | 0.124 | 0.195 | 0.002 | 0.321 | 0.463 | 72 | 137 | 120 |
| Deep, 0.82 and above | 0.005 | 0.148 | 0.001 | 0.155 | 0.561 | 66 | 509 | 474 |

Cells pay for their own local conditions. For this survey, the center at the start of each step determines where to count costs, intake and deaths. Births include sprouts and use the admitted center. Animals can cross repeatedly and spend reserves built up elsewhere. The bands contained 1,464,943, 322,255 and 412,362 body-ticks, respectively. Total intake includes eating, predation and photosynthesis less overflow. Some food goes into provisions. Basic upkeep includes maintenance, protection and renewal. Transfers between partners, parental investment and action costs are separate. These records describe the populations that actually visited each depth. A controlled change to one animal's pressure tolerance is a [different experiment](UPKEEP.md).

Two earlier 4× runs showed the same deficit from tick 6,000 to 12,000. For seed 1321, deep-water upkeep averaged 2.6 times intake, with 38 births and 212 deaths. For seed 3396761542 it averaged 5.6 times intake, with two births and 53 deaths. Three intervals in two seeds cannot establish a universal limit on adaptation.

Three mechanisms explain the difficulty of a deep-water life in Archipelago.

- **Light.** Clear-water light falls approximately with the square of height above the deepest bed. At maximum depth the [starting light](../sim-server/public/observatory/regions.mjs) is 0.004 before water clarity, climate and shadows. At full sky with neutral dye and no losses, a radius-five leaf there gets 0.352 energy per simulated second. Even one reference cell at normal nutrient supply costs 1.05 per second.
- **Food.** The [local plankton source](../sim-server/public/observatory/foodLight.mjs) fades from depth 0.47 to zero at 0.82. Water can still bring particles in. Remains, seeds, prey and other animals can also supply energy.
- **Upkeep.** Dissolved nutrients tend to be scarce over a deep bed. A [membrane](../sim-server/public/full-sim/js/classes/membrane.mjs) operating far from its pressure optimum makes exchange less efficient. Pressure tolerance, acclimation, nutrient affinity and recycling can evolve. Even an excellent pressure match still needs a source of energy.

## What spreading leaves buys

Select a photosynthetic organism and open **Organism → Sunlight sharing**. The panel uses the displayed pose, including paused recordings. It measures demand met before local darkness, shadows, tissue activity and storage. In older worlds with rules 155–174, the panel still shows only **Living shade**.

1. The calculation registers just this organism's attached leaves. Each requests its radius divided by five from four nearby collection sites. The shortfall measures competition on the same body, including any saturation by a single large leaf.
2. Adding other organisms' leaves reveals the additional loss to neighbors. The total amount available across the whole ocean is unchanged by how bodies are grouped.
3. The separate shadow reading measures direct light blocked by leaves in the current pose. Leaves can shade siblings. The exact cell receiving light excludes its own shadow. Eyes, mouths and other nonphotosynthetic tissue neither claim light nor cast leaf shadows.

At tick 36,000, organism #2826 had seven leaves and **zero** leaf shadow. It received 48.5% of its demand. Its own leaves accounted for 22.9 percentage points of loss, and neighbors another 28.6.

A [controlled test](../node-harness/tests/canopy.test.mjs) put four radius-five leaves at the corners of a square in uniform light. I swept the square over all 1,600 integer offsets within a 40 × 40 period. The result includes the budget and directional shadows. Splitting the same four leaves among four organisms gave the same mean as keeping them on one organism.

| Center spacing | Mean share before shadows | Mean after shadows | Range after shadows |
| --- | ---: | ---: | ---: |
| 10 | 66.8% | 60.1% | 42.2–90.0% |
| 20 | 74.9% | 74.9% | 68.7–100% |
| 40 | ≈100% | ≈100% | ≈100% |

**A limitation of the current budget** is sensitivity to location relative to the four sampling sites. Moving the compact square through otherwise identical water changes the result substantially. A useful next experiment is to average spatially offset samples while keeping the energy bound fixed, then compare the advantage of spreading and the cost per tick. This test measures light collection alone. Building and maintaining a longer body also has costs.

Across 25 recorded poses of the whole world, sampled every 500 ticks from 36,000 through 48,000, the budget loss from the animal's own demand exceeded 10% in 5 of 2,327 observations with two to four leaves, 109 of 1,160 with five to six, and 38 of 116 with seven or more. The same animal can appear at several sample ticks. Shadow loss is excluded from this comparison.

## Repeating the measurements

Follow the [survey instructions](BANK-2.md#reproducing-the-study) to prepare a rules 176 checkpoint. Add `--by-depth` to `scripts/replay-bank.mjs` and pass its JSONL output to `scripts/report-bank.mjs`. The depth totals cover the whole ocean regardless of the selected bank. The emigrant counts and matched windows refer only to that bank. With this option enabled, all 121 rows of the original bank census still match [the recorded series](bank-2.csv). The report checks the world's birth and death counts against the totals across the three bands.

To reproduce the leaf census, open the recorded frames with `openRecordings` from `reviewFile.mjs`, call `canopyReport(view, body)` from `canopyView.mjs` on each body at the sample ticks, group by `leafCount` and count `budget.own > 0.1`. Recorded positions use the viewer's precision.
