# Archipelago

Choose **Archipelago** in the habitat menu, then select a size. Start with 8× and seed 1321 for the crossing below, or try 24× to survey 135 regions. The camera opens wide. Scroll in, choose a body, and press **0** to return to the whole sea. To return to the earlier build, use [stable checkpoint 214](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-214).

| At launch | After 2,300 ticks |
| --- | --- |
| ![Organisms scattered throughout the banks and deep water](images/archipelago-start.jpg) | ![Dense colonies on separate banks with open water between them](images/archipelago-2300.jpg) |

## What separates two populations?

The bottom rises into irregular banks. Some neighbours share a narrow submerged ridge. Others have long stretches of deep water between them. Compare **Depth** with **Light** and **Nutrients**. Two shelves with similar daylight can have very different nutrient supply. Watch **Abundance** for actual settlement and **Diet** for what residents have taken in. The regions used for administrative counts can each span several banks or part of a single bank.

The water stays continuous. Light falls with depth, nutrient supply varies independently around that broad gradient, and the deep floor receives very little of either. Both the opening scatter of food and later passive input depend on local baseline supply. The actual nutrient field can be depleted by residents and recover toward that baseline. Dead tissue, food carried by the current, a manually fed patch, pollen and floating seeds can all reach dark water.

Archipelago starts 11 organisms per 600 × 440 units of water. The original habitats start 44. Initial individuals can land in poor water. No boundary turns them back, gives them a bonus, or removes them. Body plans, sensors, learning, movement, light capture, feeding, reproduction, mutation and cell aging use the same rules as the stable reference. The new habitat requires rules 77. Older saves retain their original rules.

## From open water to local populations

One 8× native WebGPU run, seed 1321. Observations use each living body's center. The last column counts centers in water where the original light was at most 0.10 and nutrient supply below 0.30. Keeping that definition fixed avoids reclassifying a once-rich bank after a large colony consumes its nutrients.

| Tick | Living | Births to date | Deaths to date | Living in very poor water |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 704 | 0 | 0 | 354 |
| 600 | 620 | 378 | 462 | 1 |
| 1,200 | 1,395 | 1,270 | 579 | 0 |
| 1,800 | 2,517 | 2,772 | 959 | 2 |
| 2,300 | 3,606 | 4,487 | 1,585 | 4 |

The return to four occupants matters. Becoming empty does not close the water to later travel. The counts alone cannot distinguish residents who moved out from those that died.

## A crossing inside a single region

Organism #1368 moved between two banks within **Deep basin 15**. At tick 900 it was near (1710, 2630). By tick 1,100 its center passed through water with baseline light 0.048 and nutrients 0.550. At tick 1,200 it held 30.2 energy out of 275. By tick 1,300 it had recovered to 175.3 near (1818, 2473). Its direct offspring #2164 was alive on the destination bank at tick 1,400 and remained there through tick 1,700. Both had taken in energy from photosynthesis alone at those observations.

### What entered the next generation?

At tick 1,698, #2164 released pollen. At tick 1,747 it reached #2772, whose recorded ancestors were on the destination bank. The seed landed at tick 1,892 and germinated as #4405 at tick 2,090. The two paths can be traced independently of any family name.

| Contribution | Recorded descent |
| --- | --- |
| From the first bank | #320 and #509 → #944 → #1368 → #2164 |
| On the destination bank | #204 → #751 → #1143 → #1552 → #2071 → #2772 |

At tick 2,400, #4405 still had all nine cell roles from #2772’s frame. It had received 392 matched neural parameters from #2164. The offspring had made 30 of its own learning updates.

One developmental trait can be followed across four transmissions. The same growth site and its preference for [reusing a previous support](DEVELOPMENT-TIMING.md) (0.6821) appear in #320 → #944 → #1368 → #2164 → #4405. The site in #2772’s program had a value of 0.1951. At the last check #4405 had yet to grow a new cell, so the trait was present without a visible effect.

This shows an actual genetic and neural contribution after a crossing. Current, body motion and chance can all contribute. The evidence does not establish navigation, an advantage from the inherited parameters, local adaptation or a gene flow rate. The next question is how long the transmitted material persists among descendants.

## How connected is the water?

For an example of the sensitivity to physiology, group neighbouring field cells along their four sides. Start with nutrients of at least 0.58, the local requirement for direct reproduction. Then require light times nutrients of at least 0.13614. This second threshold approximates the median resting energy balance for a sample of 1,492 light-dependent residents from an earlier world. It omits motion, reserves, other diets, depletion and the spatial extent of a body. Neither threshold controls movement.

| Fresh 24× world | Area meeting nutrient test | Largest connected share of that area | Area meeting both tests | Largest connected share of that area |
| --- | ---: | ---: | ---: | ---: |
| Seed 1321 | 36.8% | 25.4% | 31.0% | 6.5% |
| Seed 7319 | 36.3% | 32.0% | 29.9% | 10.2% |

A compact 4× map can still have one connected shelf. Vary the seed, size and physiological assumptions. The useful question is which gaps specific organisms actually cross and whether those descendants persist.

## Separate check on lifespans and broods

An earlier 4× Tidal Basin replay (CPU, seed 7319, rules 70) matched its archived states at ticks 450, 900 and 2,400. This is a baseline for future comparisons. Its rates may differ from Archipelago.

* Of 2,314 successful direct reproductive events, 2,066 admitted one child and 248 admitted two. A parent could reproduce several times. The inherited target, the number admitted in one event and lifetime reproductive success are different quantities.
* Among all 662 individuals born in ticks 1–600, the median lifespan was 1,472 ticks. At a common follow-up of 1,800 ticks, 61 were alive. By that age 309 had no direct offspring. Of those, 92 had a germinated offspring through pollen or seed.
* Across the full study, 248 of 679 germinations occurred after at least one parent had died, including 61 after both parents had died. Counting only children born during a parent’s life would miss part of its contribution.
* Of 561 completed lives that reached direct reproductive maturity, 296 ended at energy depletion and 265 ended when the last cell expired. The latter group had a median 95.6% of remaining capacity on its last living tick. Each of those bodies was then down to one cell. Its small remaining capacity matters when interpreting the percentage.

These observations motivate comparisons across lineages and environments before changing aging, fertility or mutation.

## Replay the study

With the [native WebGPU runner](HEADLESS.md), use a fresh output directory and inspect the resulting recordings in **Worlds**. A 100-tick interval can miss a short excursion or an entire life. A saved state lets you rerun an interval with closer sampling. Matching a seed alone does not guarantee identical results across GPU implementations.

```sh
node scripts/run-world.mjs --native-gpu --habitat archipelago --scale 8 --seed 1321 \
  --out ./runs --ticks 2400 --checkpoint-every 600 --keep 0 \
  --review-every 100 --review-samples 6 --review-keep 0 --no-stdin
```

In the measured run, restoring tick 600 and stepping through tick 1,200 reproduced all 232,099,024 uncompressed checkpoint bytes. GPU publication counts and the observation window for recent exchanges restart with the viewer session.
