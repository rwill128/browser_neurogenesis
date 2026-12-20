# What could the animal feel before it moved?

[Watch #761 in four encounters](mouth-761.html). At tick 2,536, the nearest grain cleared mouth 6 by 0.015 world units. After the animal moved, the mouth overlapped the grain by 0.047. It took 55.67 energy. The brain’s history alone predicted a loss of 0.37. With the signal from the mouth, it predicted a gain of 56.46. Its actual feedback after other gains and expenses was +55.28.

This is a selected example. The same animal later predicted +61.92 and received +27.03. In a [separate test of 97 meals](FORECAST-DRAWS.md), changing only one decision’s random draws changed whether an animal ate in one case. Mouths could often feel an incoming meal before that decision. Earlier choices could have brought them there.

![Animal 761 and its most recent mouth forecast in a recorded 8× Archipelago](images/mouth-761.jpg)

## Try it in a new world

Choose **Ecosystem → Find an organism → Learning → Mouth signal changed forecast**. Follow a match to **Organism → Neural activity**. The filter requires a change of at least one energy unit in the learned estimate at the latest nonzero mouth reading. The upper comparison stays put through quiet ticks. The one below it shows the latest settled choice. The animal in the water is in its current pose.

In Natural view, leave Bite feedback on and zoom in on the gold mouths. A fine turquoise ring shows the outer sensing radius of each mouth on the selected animal. The hatch marks show the extent of the sensing region. The engine does not model individual hairs. Older worlds keep their original physiology.

* **Before movement**, each mouth samples the disks of living plankton particles and loose remains around its current position. A disk touching the mouth gives a full reading. The response falls linearly to zero at the outside of the fringe. Only the strongest overlap at that mouth counts. A full animal can still sense contact. The signal says nothing about energy content, identity, or direction.
* **After movement**, the existing feeding pass checks contact against the bare mouth radius. The fringe cannot collect food. A particle can slip away. The quantity in the panel sums gross intake of loose food across all mouths on that tick. Another grain or another mouth could have supplied it. Seed and fang income stay separate.
* **At the next decision**, the learner scores its frozen prediction against whole-body energy feedback. It then adjusts its estimate. A brain that dies before this point has no settlement.

## Anatomy and learning

A [surface gene](../sim-server/public/observatory/dispersal.mjs) sets the extension from zero to one mouth radius. Direct offspring inherit it with mutation. A cross can take either parent's value independently of other surface genes. A dormant seed retains the recipe. Longer fringes impose a maintenance cost on each living mouth, including on animals without a controller. At full extension that cost is 8% of the mouth’s local base charge before pore and recycling adjustments. It scales with the square of relative extension. The length, response curve and maintenance price are modeling choices.

Each mouth supplies a distinct [neural input](../sim-server/public/full-sim/js/classes/organSenses.mjs). The previously silent optical slot on a mouth now has its own name. Eyes keep their optical signal. Ordinary recurrent paths and inherited contact-history connections can act on each reading independently. No motor response is prescribed. The meal receipt seen in the panel is excluded from the estimator.

The [forecast](../sim-server/public/full-sim/js/classes/fringeForecast.mjs) adds one learned coefficient to the [history estimate](ENERGY-FORECAST.md). The strongest mouth reading, raised to the eighth power, emphasizes near-contact for this estimate. The motor network sees the original uncompressed readings. This fixed curve is a design choice. The coefficient starts at zero in every new brain and can learn either sign. Gains and misses both count. Available room limits the estimate. A full reserve supplies no evidence for fitting the coefficient.

For a reading x after the eighth power, confidence c is the fraction of 32 energy units that could fit at issuance, capped at one. Information starts at 1, increases by c × x² and saturates at 10. The brain adds c × x × prediction error divided by updated information to its coefficient, clipping the error to ±100 and the coefficient to ±128. The inherited forecast weight blends the result with the running mean. This only changes credit for the most recent choice. Earlier actions retain their ordinary delayed credit. This is a prediction under the animal’s usual behavior. It cannot tell us what would have happened if the animal had stayed still.

## Did this add information?

We explored the signal on three 8× Archipelagos, seeds 3911, 6727 and 8219. We then fixed the fit and ran three different seeds, 4517, 7433 and 9109. In these rules 134 worlds the experimental models watched the same animals and had no effect on their movement. Each fit started from scratch with its own brain. Predictions always preceded outcomes. The [audit](../scripts/audit-fringe.mjs) scored choices 2,401–4,200, with tick 4,201 for the last settlement. All three final digests reproduced. The table pools observations, so prolific worlds contribute more samples.

| Signal added to the old estimate | RMS error over 622,138 settlements | RMS on 2,194 loose payments above 10 | RMS on 617,569 ticks with no loose payment |
| --- | ---: | ---: | ---: |
| None | 3.430 | 56.812 | 0.615 |
| Prior mouth touch | 3.434 | 56.726 | 0.666 |
| Eye proximity | 3.430 | 56.798 | 0.618 |
| Rising chemical trace at a mouth | 3.430 | 56.809 | 0.615 |
| Current bare contact | 2.183 | 33.308 | 0.917 |
| Current contact and half-radius fringe | 2.192 | 30.919 | 1.195 |

The gain came mostly from sensing **current contact**. Extending the range cut error on large meals but increased false alarms. These controls use the same narrow response curve for each candidate. They do not rule out more informative ways of using vision or chemistry.

## What happened when animals could evolve it?

In fresh rules 135 worlds with the same three seeds, the animals also received the new inputs, paid for their own extensions and used their own mixtures. We saved at tick 2,400 and compared forecasts for choices 2,401–4,199 settled through tick 4,200. Both estimates in each pair saw the same animal and outcome. The right pair includes the actual inherited weight.

| Scored ticks | Count | History alone | With mouth | Weighted history | Weighted with mouth |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 648,118 | 3.644 | 2.417 | 3.643 | 3.008 |
| Fresh command | 526,483 | 3.585 | 2.368 | 3.585 | 2.938 |
| Full reserves | 36,887 | 0.729 | 0.726 | 0.727 | 0.727 |
| Touch | 9,767 | 26.864 | 14.754 | 26.753 | 21.028 |
| Fringe only | 9,866 | 10.431 | 10.916 | 10.402 | 10.083 |
| Loose payment above 10 | 2,657 | 56.313 | 32.751 | 56.086 | 45.372 |
| No loose payment | 642,006 | 0.512 | 1.193 | 0.603 | 0.772 |

All errors are root mean square in energy units. Groups overlap. Absolute error on fringe-only ticks also rose, from 2.05 to 3.67 before weighting. The next question is whether a changing reading can separate particles approaching a mouth from particles already on their way out.

## Did better forecasts buy more food?

At tick 2,400 the [paired study](../scripts/expectation-cohort.mjs) enrolled all living learners with at least 60 settled samples, room for 10 energy, a mouth, a particle eye and a jet or swimmer. In the comparison copy those individuals still sensed the fringe, paid for it and trained both estimates. Only the correction from the current mouth signal was withheld from immediate credit, starting at the next settlement. In both worlds all other animals and offspring continued as usual.

| Through tick 4,200 | Ordinary | Withhold this correction |
| --- | ---: | ---: |
| Living opening animals | 60 of 115 | 63 of 115 |
| Loose food received | 60,696 | 62,963 |
| Parents with offspring arriving | 53 | 53 |
| Distinct offspring arriving | 81 | 81 |
| Those offspring still alive | 71 | 71 |

Of the 115, 46 collected more with ordinary learning, 49 less and 20 tied. The first world accounted for the overall shortfall. Each world has shared water, competition and interacting descendants. Admissions can include earlier investments. These three pairs do not establish improved pursuit, survival or reproductive success. All three unmodified continuations, the forecast audit and the native recordings agreed on their final world digests.

## Performance and playback

Six alternating pairs of native WebGPU 8× openings used seed 4093, 60 warm-up ticks and 240 measured ticks. Each sent a viewer packet every third tick. Median throughput was 50.88 ticks/s in checkpoint 317 and 50.60 in 318. Median time per cell update was 3.084 and 3.103 microseconds. Median packet preparation was 6.49 and 6.57 ms. Trials reproduced the same final digest within each version. The two rules have slightly different populations and performed 1,529,498 and 1,528,449 cell updates. This check excludes rendering and mature-world crowding.

The 8× recordings in this study contain 31, 7 and 7 inspectable world samples. The selected animal carries the forecast and the latest positive reading through a seek. A fresh save also keeps the pending forecast and the private fit. Playback in Chrome included a backward seek to before #761’s first mouth signal and forward to the correct pair of estimates. WebGPU, CPU fallback and the offline page all exposed the new filter and panel.

A 24× Archipelago using native WebGPU water started with 6,336 animals and 65,035 cells. At tick 240 we saved 4,833 animals and 50,664 cells. After another 60 full ticks the restored and uninterrupted worlds had identical state digests, with 3,996 animals, 42,233 cells and 83 matches in the new finder. This checks a short opening. Mature populations still need longer measurements.

## Reproduce

Use the project’s native WebGPU setup in an empty output directory. Repeat for seeds 7433 and 9109. Set ROOT to the repository path.

```sh
seed=4517
node "$ROOT/scripts/audit-fringe.mjs" --native-gpu --seed "$seed" --rules 134 --scale 8 --warmup 2400 --ticks 1800
node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --seed "$seed" --rules 135 --scale 8 --ticks 2400 --save "$seed.ngz"
node "$ROOT/scripts/audit-fringe.mjs" --native-gpu --resume "$seed.ngz" --ticks 1799
node "$ROOT/scripts/expectation-cohort.mjs" --native-gpu --resume "$seed.ngz" --ticks 1800 --fringe-only
node "$ROOT/scripts/audit-surfaces.mjs" --native-gpu --resume "$seed.ngz" --ticks 1800 --record "$seed.ngv" --record-every 60
```
