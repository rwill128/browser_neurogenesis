# What a cell senses through a gap

[Watch the bite on #780](fang-746.html) · [Compare the same stroke in seven currents](current-409.html)

A coating protects a cell from a fang. It also weakens chemical signals reaching the cell. Rules 132 let a fraction of the food trace receptors gather along one arc. A worn spot can expose receptors to a stronger signal while much of the cell is still protected. No signal tells the brain how the gap formed.

In a new world choose **Food trace → Find contrast → Organism → Membrane signals**. Select a cell on the miniature or step between cells with the arrows. Gold marks the receptor patch. The white ring in the water identifies the selected cell at the moment of observation. It can move before the tick finishes. The pale bars in the inspector show the coating at the instant of sensing, with thickness enlarged on a square root scale.

![Swimmer 2 of #780 with a gap facing the water at tick 3461. The inspector shows 0.361 delivered versus 0.320 at the center.](images/receptor-780.jpg)

## The same tissue before and after wear

In 8× Archipelago 8219, #746 repeatedly struck the second cell of #780. [Follow one strike into both brains](FANG-LOADS.md#what-reached-the-two-brains). At tick 3,001 the receptor arc had 34.55% of a full layer, more than the cell average of 24.94%. By tick 3,461 the same arc had just 0.056% with 14.87% remaining on average. The supporting joints and the material rotated during that interval.

At 3,461 the cell sampled 0.04795 trace at the center and 0.05304 at the rim. Using the center and mean coating gave 0.31993 response. Blending in the rim reading with the same mean coating would have given 0.33763. With the actual local coating the brain received **0.36057**. These three calculations use exactly the same water and pose. The last is the measured neural input. Earlier wear elsewhere on the cell could have the opposite effect.

Across three ordinary runs an independent calculation checked 1,220,747 non-eye readings against the live neural inputs. It walked the links of each cell and intersected its arc with all 32 sectors. In 138,571 readings the result differed from the distributed value by more than 0.01. Of 6,398 readings on unevenly coated cells, 353 differed by more than 0.01 when changing only the coating at the rim to its cell average. All three observed worlds ended at the same digests as their unobserved copies. These are repeated observations of the same animals.

## What can evolve

- Receptor density and [placement](../sim-server/public/full-sim/js/classes/traceSites.mjs) are separate body-wide traits. They can mutate and pass independently through direct offspring, pollen and dormant seeds. An offspring inherits a recipe. Damage stays on the parent's tissue. Existing worlds retain their earlier rules.
- At each reading the cell adds the unit vectors pointing away from its connected neighbors. A value of 0.5 for the placement gene leaves receptors distributed. Values above 0.5 favor the outer side, values below it the inner side. The rim share is the absolute value of twice the gene minus one, multiplied by the length of the summed vector capped at one. Opposing supports can cancel. No axis means no patch.
- The distributed response uses water at the center and the mean coating. The patch samples water at one point on the rim through an arc of 45 degrees. The coating average weights fractional overlap at both ends. Each response uses the [same binding curve](../sim-server/public/full-sim/js/classes/foodScent.mjs). The brain gets one weighted average per non-eye cell. It has no extra channels for direction, differences or food identity. Receptor upkeep still scales with density squared.
- The model assumes instantaneous redistribution as joints flex. The center stands in for a uniformly distributed sensor. Adjacent tissue does not occlude the water sample. In rules 132 the receptor could cover fractions of sectors while [fang wear used whole sectors](FANG-LOADS.md#where-the-approximation-shows). [Rules 133](CONTINUOUS-COATING.md) use fractional contact boundaries for both.

## Does the placement improve feeding?

We selected eligible animals from each save **before** running any continuation. Each had a stable body with a mobile mouth, a mobile swimmer or jet, a recurrent controller with outputs and positive receptor density. No eye, prior meal or particular diet was required. At tick 3,000 the three 8× Archipelagos 3911, 6727 and 8219 contributed 34, 82 and 77 animals. Of these 193, only 15 had previously lived exclusively on loose particles.

Every branch continued for 600 ticks. The animals kept their previous experience, ongoing learning and ordinary receptor costs. Only future trace inputs for the enrolled animals changed. Offspring and all other residents ran normally. All animals could affect each other. The same actuator on the same animal at the same age had matching exploration noise where both branches still sampled it. Births, lost cells and deaths can change which draws occur.

**Gross energy from loose food** across the fixed roster is shown below. Distributed uses the center and average coating on each cell. Opposite moves each patch across its cell, keeping the same share and reading water and coating there. Mean gives every non-eye cell on one animal its average response. Muted sets the trace inputs to zero. Each ordinary run matched an uninstrumented continuation.

| Water | Inherited | Distributed | Opposite | Mean | Muted |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unchanged | 31,749 | 30,429 | 30,549 | 30,656 | 29,908 |
| +10 pulse | 31,297 | 31,776 | 30,557 | 30,418 | 30,270 |
| −10 pulse | 29,363 | 28,904 | 30,330 | 30,279 | 29,380 |

In unchanged water the inherited placement earned more in all three worlds than either placement control. Against distributed placement, 61 individuals earned more, 66 less and 66 tied within 0.00000001. All three placements left 172 animals alive. Reversing the pulse reversed the comparison with the opposite patch in every world. There is no clear survival advantage in this sample.

The previous rules 131 produced different populations from the same seeds. In those three worlds 189 eligible animals earned 27,921 with ordinary readings and 28,714 with mean readings in unaltered water. Mean also earned slightly more under both pulses. These different histories cannot isolate the effect of a genetic change.

**Are they pursuing food?** In ordinary water under rules 132, 742 distinct animal and grain pairs produced a payment. In 163 cases the animal had seen that grain before first recorded contact and the paying mouth was already present at sight. Across those 163 approaches, grain motion closed 2,776 world units of gap and mouth motion 219. This split averages both orders of moving the endpoints. It includes passive drift and rotation. It excludes misses and can miss sightings before the recording. The results show that receptor placement can change who eats. They leave open how often the animals learn to pursue food. A stronger test would include all advance sightings, misses and descendants under several flow histories.

## Replay a stroke after a change in current

[Play the seven currents side by side for two strokes](current-409.html). This selected encounter uses the [earlier rules 131 stroke](TRACE-LEARNING.md) in 8× seed 9533. In the alternate run only the physical command of swimmer 7 on #409 changed, using its measured command from the mean-signal trial. Each command lasted three ticks. The originally sampled inputs and random draws were preserved. We tracked opening grain 2,600 throughout, even in runs where the mouth took a different meal.

| Pulse | Who caught this grain among the two versions of #409? |
| --- | --- |
| −20, −10, −5 | Neither |
| 0, +5 | Original stroke only |
| +10 | Both, seven ticks apart |
| +20 | Alternate stroke only |

The [pulse](../scripts/current-pulse.mjs) adds one pair of periodic shears to the water. Its magnitude is the root mean square speed of the added field in world units per second. The sign reverses the wave. In the stroke replay the pulse comes **after** the first full step, preserving the opening command. In the roster comparisons it comes **before** the first step. Forces from the bodies, the water solver and the particles stay active. All 14 stroke and water combinations matched independent full-world end digests.

## Reproduce the comparisons

Use Node 24 with the [native WebGPU provider](../scripts/native-flow.mjs) on the same backend. The experiments used Metal. World digests and individual encounters can vary across devices.

```sh
for seed in 3911 6727 8219; do
  node scripts/audit-surfaces.mjs --rules 132 --seed "$seed" --scale 8 --ticks 3000 --native-gpu --save "$seed.ngz"
  node scripts/replay-trace-cohort.mjs --resume "$seed.ngz" --eligible --ticks 600 --pulse-sign both --native-gpu > "$seed.inputs.json"
  node scripts/replay-trace-cohort.mjs --resume "$seed.ngz" --eligible --placement --ticks 600 --pulse-sign both --native-gpu > "$seed.placement.json"
done
node scripts/audit-surfaces.mjs --rules 131 --seed 9533 --scale 8 --ticks 3255 --native-gpu --save fork.ngz
for pulse in -20 -10 -5 0 5 10 20; do
  node scripts/replay-trace-stroke.mjs --resume fork.ngz --id 409 --cell 7 --ticks 120 \
    --native-gpu --particle 2600 --pulse-rms="$pulse" > "stroke-$pulse.json"
done
```

Six interleaved pairs on 8× seed 4093 used 60 warm-up ticks, 240 measured ticks and a view packet every third tick. Each trial covered 1,529,646 cell updates. Median throughput fell from 54.42 to 52.34 ticks per second, about 3.8%. Median 95th percentile step time rose from 28.77 to 29.57 ms. Packet time rose from 6.35 to 6.45 ms. Each rules version repeated its own end digest in all six runs.

A 24× Archipelago with seed 8219 began with 6,336 animals and 65,023 cells. Saving at 420, reloading and advancing to 480 matched an uninterrupted run exactly, with 2,274 animals and 24,526 living cells. This checks early load and continuation. No births had occurred yet, so it says little about population stability.
