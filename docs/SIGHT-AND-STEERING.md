# Four generations in Sheltered Bay 14

At tick 7,200, #882, its child #938, grandchild #1010 and great-grandchild #1098 were all alive in the same bay. Each had a particle eye, a swimmer, two jets and at least three mouths. All their recorded intake came from loose particles. This includes drifting plankton and remains. The birth endowment is separate.

![Four generations at the same tick, photographed at individual camera zooms. The oldest animal has three mouths and the youngest has four.](images/bay-14.jpg)

**Four generations lived on particles. Did they learn to steer toward individual grains? We still don’t know.** A moving mouth, a drifting grain and even a command that responds to the grain can coincide without that sighting causing a catch.

## The animals that live on particles

Three new 8× Archipelagos ran to tick 7,200 with native WebGPU fluids and rules 123. For each animal we subtracted seed receipts from lifetime eating and required positive remaining intake with zero sunlight, seed and predation receipts. An animal can qualify early in life and change diets later.

| Seed | Alive | Occupied regions | Living offshore | Only loose food | Of these, living parents with a living child | With a particle eye, mouth, propulsion and recurrent outputs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5417 | 233 | 6 | 23 | 0 | 0 | 0 |
| 7243 | 279 | 10 | 7 | 2 | 0 | 1 |
| 9533 | 344 | 7 | 9 | 31 | 12 | 15 |

Regions are the simulation’s geographic labels, not independently verified ecosystems. Offshore starts at depth 0.82. The 31 animals on that diet in seed 9533 occupied three regions. The longest-lived, #762, was 4,723 ticks old and had four living children. Its one surviving eye looked for tissue. It could not enter the particle-eye comparison. The four pictured above have consecutive direct parent IDs, verified individually in the save. They are a selected example of persistence in one place.

We captured the earlier policy of every eligible particle-only feeder at tick 7,200. In 9533, 12 still had compatible, trained controllers after 240 ticks. Ten saw a new qualifying particle in the next 120 ticks. In 7243 the sole candidate had no eligible sighting in that interval. We followed each of the ten for 180 ticks starting at its sighting, including #938, #1010 and #1098.

**None of the ten collected energy from its selected grain in any of six continuations.** Two grains went to other animals during ordinary play. Five subjects received loose food from other particles, 636.90 units altogether with sight and 636.92 when the selected image was withheld. #1048 came within 0.23 units in the sampled poses, missed this grain and took 274.1 energy from others. #1013 transferred 351 energy to offspring in ordinary play and zero in the paired hidden run. A different outcome elsewhere in the body can accompany nearly identical total intake. This sample comes from one world and includes relatives.

For context, rules 122 had 354, 394 and 414 survivors at the same time in these seeds. Their particle-only counts were 0, 0 and 7. None of those seven met all the anatomy and controller criteria. Rules 123 had fewer survivors in every pair. These are three diverging world histories. They cannot establish a persistent gain in diversity or a population cost of the new learning rule.

## Change only what one animal sees

[Replay #166 in six continuations](sight-166-turns.html). Select **Frozen weights** and jump to the first bite. With the recent weights and the grain visible, mouth 9 collected 53.77 units at tick 2,738. The other three frozen runs missed. The two runs with learning still active gave the opposite impression. Only the animal with the signal hidden caught it. This animal had been living on light before the encounter.

We repeated that exact starting situation with 32 extra sets of motor draws. In each pair the animal had the same draws by age and actuator. Other animals retained the original random streams. Only the selected individual’s exploration changed, beginning on the encounter tick.

| #166 under rules 123 | Both caught | Visible only | Hidden only | Both missed |
| --- | ---: | ---: | ---: | ---: |
| Learning continued | 4 | 6 | 5 | 17 |
| Frozen at first sight | 3 | 6 | 7 | 16 |
| Restored earlier weights | 0 | 7 | 3 | 22 |

The original frozen catch did not generalize. Here are three other cases selected to illustrate different outcomes. Each replay includes the 16 extra paired draws below it.

* [#706, a particle-only feeder](sight-706.html), rules 122. The grain began 31.91 units from the nearest mouth. The local current’s component toward that mouth measured 33.80 units per simulated second. The original and hidden runs both paid at tick 2,760. With learning active, both caught it in the same 14 of 16 extra pairs.
* [#167, an earlier bite](sight-167.html), rules 123. The original catch came five ticks sooner with the grain visible. In the 16 repeats with learning active, it caught six with sight and eight without.
* [#166 in the older world](sight-166.html), rules 122. The original grain paid only when hidden. In the additional pairs the animal caught zero visible and eight hidden, both with learning active and in each frozen comparison. This is a different encounter from the one above. The result does not establish purposeful avoidance.

## Enroll before looking at outcomes

The [first-sight experiment](../scripts/first-sight.mjs) starts at tick 2,400 for the broader sample. It captures [policy coefficients](../scripts/sight-policy.mjs) before 240 ticks of ordinary experience. We require a continuous controller and wiring with subsequent updates, a live particle eye, mobile mouth and mobile swimmer or jet. For the next 60 ticks we enroll each candidate at its first sight of an eligible object, before choosing a motor command. The nearest mouth must be clear of the particle surface, with room for at least 10 energy in the animal. Prior sightings or payments since observation began exclude that particular object, even if a different eye now sees it. Earlier lifetime sightings are unknown.

Each trial restores the same whole ocean, checks its digest and matches the exact sensory event. The [tracker](../scripts/sight-track.mjs) follows the live particle object through compaction, other eaters, partial payments and periodic seams. It never chooses a replacement by proximity or matching random key. Only a positive receipt counts. A sampled gap after a step can differ from the gap at feeding. Death and disappearance stay in the denominator.

The six branches cross two optical conditions with three learning conditions.

* **Vision.** Leave the eye’s search intact. When this animal sees this one particle in any eye, either supply the normal reading or blank it during input gathering. Restore the optical state immediately. A hidden target can still obscure another candidate. Other objects, the physical grain, memory and the previous history remain in place.
* **Learning.** Let training continue, freeze the current coefficients, or restore the earlier ones and freeze those. The switch follows settlement of the preceding action and precedes the first new forward pass. It includes recurrent, local and direct sensory connections. Memory, forecasts and physical development continue. A remapped controller retains the ordinary remapping process. A replacement controller learns normally.

Each run measures 120 ticks inclusive. Original replays must reproduce the untouched final digest at tick 2,819, even if the animal died or its observation finished earlier. Every fresh sample is checked against the keyed exploration draw. The two rules produced different cohorts. Only comparisons within a starting situation are paired.

| Rule | Animals by seed 5417 / 7243 / 9533 | Ordinary / hidden catches | Frozen recent / hidden | Frozen earlier / hidden | Ordinary / hidden energy from all loose food |
| --- | --- | ---: | ---: | ---: | ---: |
| 122 | 24 / 13 / 17 | 5 / 6 | 5 / 6 | 5 / 7 | 2,948 / 2,807 |
| 123 | 23 / 8 / 17 | 3 / 4 | 4 / 2 | 3 / 2 | 3,018 / 3,165 |

All eight ordinary catches across both rules still occurred with that grain hidden. Two were later by one and five ticks. The remaining six kept the same first payment tick. The selected grain and total loose food answer different questions. These replays cannot rule out useful vision for other food, navigating away from crowds, or improving intake over longer windows.

## Why the learner changed

On one live swimmer, a random angular deviation of +613° pointed the same way as −107°. The old Gaussian score could give very different feedback for those equivalent directions. In the rules 122 sample, 2,318 of 50,364 positive-effort jet and swimmer decisions differed from their mean by more than half a turn. Idle and held commands are excluded.

[Rules 123](../sim-server/public/full-sim/js/classes/directionScore.mjs) preserve the sampled action. For learning, the mean score uses the probability-weighted average of the standardized draws that give the issued direction. The scale score uses their average **squared** draw minus one. Both include complete turns in either direction. A direction exactly opposite the mean has zero signed mean score. Two equally likely turns lead there. Neither direction nor effort is chosen for the creature. Earlier worlds retain their original training rule.

The [audit](../scripts/audit-directions.mjs) also evaluated both scores on the same original decisions. The sum of squared mean-update coefficients at unit advantage went from 99,380 to 30,439 and the corresponding scale sum from 5,667 to 4,844. This measures the size of the learning signal before multiplying by reward. It says nothing by itself about food intake.

### Inspect an actual choice

In **Organism → Water impulses**, select a jet or swimmer on a fresh positive command. In **Direction before the draw**, mint shows relative likelihood and gold marks the issued angle. The percentage integrates the chance of a command within 30° on either side of the mean, given a stroke. It describes direction in map coordinates, before forces and drift. These animals were recorded in the same world at the same tick.

| #551 · jet 13 | #718 · jet 5 |
| --- | --- |
| ![A tightly directed jet](images/angle-551.jpg) | ![A broadly exploring jet](images/angle-718.jpg) |
| Mean 190.6°, issued 190.7°. More than 99.9% within 30°. | Mean 329.1°, issued 78.1°. Only 17.5% within 30°. |

### A controlled learning test

The [cue experiment](../node-harness/directionLearning.mjs) uses the recurrent trainer with a signed cue and a swimmer. A random axis per seed defines the rewarded direction, reversed for the opposite cue. The reward is alignment by cosine, zero when idle. A separate control multiplies the reward by an independent random sign. After 1,200 training choices we score both cues from the same history at each of 64 held-out steps, integrating the direction distribution and idle probability. There is no physical foraging in this diagnostic.

| Initial angular spread | Rules 122 | Rules 123 | Paired change ± standard error over 128 seeds | Random sign, 122 / 123 |
| --- | ---: | ---: | ---: | ---: |
| 1 radian | 0.2077 | 0.2068 | −0.0009 ± 0.0029 | −0.0019 / −0.0017 |
| 2.4 radians | 0.0100 | 0.0240 | +0.0140 ± 0.0013 | −0.0005 / −0.0003 |

The broad setting improved in 107 of 128 pairs, with a small absolute effect. There is no clear gain at the narrower starting spread.

### Cost and reproducibility

Four interleaved native WebGPU runs per rule, 8× seed 4093 with food and recoil observers, measured 240 steps after 60 warm-up ticks. Rules 122 and 123 averaged 67.80 and 66.77 ticks/s (2.341 and 2.377 µs per living cell update). Trial p95 step times ranged from 24.52–26.83 and 25.47–26.98 ms. Repeats within each rule agreed exactly on the final world digest. These are opening costs. Mature, crowded worlds can be slower.

Use the project’s native WebGPU setup. Change the rule and seed to reproduce the other samples. The example below uses a separate file for each save.

```sh
node scripts/audit-surfaces.mjs --native-gpu --scale 8 --rules 123 --seed 5417 --ticks 2400 --save open.ngz
node scripts/audit-directions.mjs --native-gpu --resume open.ngz --ticks 419
node scripts/first-sight.mjs --native-gpu --resume open.ngz > cohort.jsonl
node scripts/first-sight.mjs --native-gpu --resume open.ngz --id 166 --film > subject.json
node scripts/first-sight.mjs --native-gpu --resume open.ngz --id 166 --draws 33 > draws.jsonl
node scripts/show-first-sight.mjs --repeats draws.jsonl < subject.json > encounter.html
node node-harness/directionLearning.mjs
node scripts/audit-surfaces.mjs --native-gpu --scale 8 --rules 123 --seed 9533 --ticks 7200 --save bay.ngz
node scripts/first-sight.mjs --native-gpu --resume bay.ngz --diet exclusive --search 120 --ticks 180
```

**Next question.** How often are the particles the eye reports even the ones a mouth later contacts? Follow every eye and mouth in this family over longer windows. Count never-seen food, short-lived sightings, and food already in reach before testing whether relative movement helps predict which sight matters.
