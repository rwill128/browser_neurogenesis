# Did the animal need to see its meal?

[Play the four worlds side by side](mouth-19.html). The replay contains 160 recorded steps per world and works offline. Each starts from the same 8× Archipelago at tick 2,400. Watch the green mouth on animal #19 pass the yellow grain.

| Learning on #19 after the save | Grain visible | Only this grain’s signal withheld |
| --- | --- | --- |
| Full correction from its own forecast | Ate at tick 2,519, gained 57.954 | Ate at tick 2,518, gained 57.948 |
| Previous running mean | Missed through tick 2,560 | Missed through tick 2,560 |

These are four full simulations under rules 121, seed 3719. [The replay script](../scripts/replay-meal-forecast.mjs) finds the first loose particle already present at the start that paid #19 in the original run. It tracks that particular particle across the other runs. The intervention leaves the grain in the water and keeps the eye’s search, the other animals and the rest of the neural inputs active. It changes only what reaches this brain about that grain. Earlier memory survives.

The two learning conditions first produced different cell positions at tick 2,411. The eye first saw this grain in the original run at 2,475. At the feeding check, mouth 4 overlapped the grain by 0.02212 units with sight and just 0.00079 without. The two misses came within 0.567 and 0.419 units in the sampled end-of-tick poses. A closer pass between samples is possible.

**The visual signal was unnecessary for this catch during this window.** Learning changed a trajectory before the sighting. We selected the grain after seeing a payment, so this encounter cannot estimate how often sight helps. Even this animal collected less loose food over the full 1,200 ticks with correction and sight intact, 242.99 versus 287.51 energy.

## What a new world does

In rules 122, open **Organism → Neural activity → Energy feedback**. The last settled tick has an observed energy change and two estimates made before the animal acted. A heritable weight blends those estimates. The difference between the observation and the blend contributes to learning from that action.

![Animal 19 at tick 2423 in a rules 122 recording. Its forecast missed a large gain.](images/forecast-19.jpg)

Here the old mean predicted +0.031, the learned estimate −0.318 and the blend −0.180 at 60.4% reliance. Feedback was +52.807. This is a fresh world with the same seed and founder number as the four-way replay. Their histories already differ. The last settled value describes the preceding step, so the mouth can be empty when it appears.

* The [predictor](../sim-server/public/full-sim/js/classes/expectation.mjs) learns three numbers within a lifetime. It adjusts a running mean using a constant and the previous settled feedback at two scales, tanh(r/2) and tanh(r/30). The estimate is limited by available room in the reserve. Neither targets nor motor commands are inputs. The prediction goes into the learning calculation and supplies no motor direction.
* The [brain](../sim-server/public/full-sim/js/classes/Brain.js) freezes the prediction before sampling a command. When the outcome arrives, the brain scores the frozen estimate before fitting it to that outcome. The fit uses a normalized least squares update with a step of 0.12, residual clipped to ±6 and weight decay of 0.0002. The fit uses the unprojected correction, so a full reserve cannot hide an overshoot.
* In the [recurrent controller](../sim-server/public/full-sim/js/classes/recurrentLearning.mjs) and [temporal connections](../sim-server/public/full-sim/js/classes/temporal.mjs), fresh choices already receive the immediate outcome twice, once in the return and once directly. Both contributions use the same blend. Earlier decisions retain the original delayed feedback. They might have put the animal where the meal became predictable.
* Rules 121 used the learned estimate at full strength. Rules 122 give founders an independent uniform weight from zero to one. A child inherits the policy donor’s weight, including through pollen and dormant seeds. Mutation can add up to 0.15 in either direction using the difference of two uniform draws, bounded to [0, 1]. The child fits its own predictor from scratch. Existing policy transfer is separate. Older saves retain their original rules.

## How often did prediction help?

An exploratory comparison on seeds 4093, 6101 and 8123 suggested little benefit from adding hidden-state features to recent feedback. The following measurements use three other native WebGPU worlds per rule, seeds 1321, 3719 and 9001. The [forecast audit](../scripts/audit-expectation.mjs) observes ticks 2,401 through 3,600. The original and instrumented continuations produced identical world digests.

Each pair below compares the prior mean with the full learned estimate on the **same outcomes**. In rules 122 the actual score uses a blend. The table tests the available prediction, before blending. Every settled brain tick has equal weight. A fresh tick includes at least one new motor choice. If a brain dies before its next decision there is no settlement.

| Sample | Settled ticks | Mean absolute error | Root mean squared error |
| --- | ---: | ---: | ---: |
| Rules 121, fresh | 292,104 | 0.6524 → 0.2692 | 3.7413 → 3.7035 |
| Rules 122, fresh | 290,687 | 0.6591 → 0.2976 | 3.9547 → 3.9295 |
| Rules 121, absolute feedback ≥ 10, including idle | 1,292 | 54.8494 → 55.1468 | 60.3786 → 60.7449 |
| Rules 122, absolute feedback ≥ 10, including idle | 1,409 | 54.3148 → 54.6418 | 60.3096 → 60.7069 |

Across all 347,694 and 341,874 settlements including idle, mean absolute error went from 0.6575 to 0.2710 and 0.6558 to 0.2971 respectively. **Large events got slightly harder to predict.** The frequent small changes account for most of the improvement.

## More food and fewer surviving young

The [cohort comparison](../scripts/expectation-cohort.mjs) enrolled living animals at tick 2,400 with at least 60 settled samples, room for 10 energy, a particle eye, a mouth and a jet or swimmer. Deaths stay in the counts. One continuation ran normally. In the other, only the enrolled animals used the prior mean for their next and subsequent settlements. They still learned and fitted the predictor. Previously settled scores stayed intact. Other animals and offspring ran as usual.

| Through tick 3,600 | Rules 121 full | Same save, bypass | Rules 122 inherited | Same save, bypass |
| --- | ---: | ---: | ---: | ---: |
| Enrolled by seed | 28 / 34 / 14 | 28 / 34 / 14 | 22 / 42 / 12 | 22 / 42 / 12 |
| Still alive | 50 | 49 | 60 | 62 |
| Distinct particles that paid | 393 | 414 | 521 | 502 |
| Loose food energy received | 23,747.86 | 24,915.62 | 30,720.41 | 29,886.46 |
| Enrolled animals with offspring arriving | 31 | 33 | 33 | 34 |
| Distinct offspring arriving | 35 | 40 | 36 | 40 |
| Of those offspring, alive at the end | 33 | 39 | 35 | 39 |

In rules 122 the total rose 2.8%, yet only 29 of 76 animals collected more, 33 collected less and 14 tied. Offspring include seeds committed before the save. A child with two enrolled parents counts once in the offspring totals. Rules 122 produced 38 versus 43 parent links, of which 34 versus 39 were committed after the opening. The animals interact within each world. There are three paired worlds per rule, not 76 independent experiments. The populations differ between rules even though both happen to contain 76 eligible animals.

For a separate [single-animal comparison](../scripts/replay-expectation.mjs), we changed only the lowest eligible ID in each rules 121 world. #89 in 1321 collected 570.83 versus 952.81 and died at 3,409 only with correction. #12 in 9001 collected 40.71 in both and died at 3,564 only with correction. #19 in 3719 survived both. In the separate rules 122 world, #19 collected 563.33 from 11 particles and survived. With its correction bypassed it collected 437.85 from eight and died at tick 3,538. The intervention begins at the save. Comparing #19 across rules would also change its entire prior history.

## Controls and cost

In a separate cue task with intervening decisions, 64 paired seeds tested delayed credit without physical foraging. The change from rules 120 to 121 varied by delay. At delays of 1, 10, 30, 60 and 120 ticks the differences in trained choice probability in percentage points were −0.50 ± 0.29, −0.85 ± 0.47, +1.09 ± 0.39, +0.16 ± 2.27 and +1.22 ± 2.19 (paired standard errors). This test provides no consistent advantage across delays.

In four interleaved native WebGPU headless trials per rule in 8× seed 4093, with 60 warm-up ticks and 240 timed ticks, rules 120 and 122 ran at 69.15 and 68.74 ticks/s. Time per living cell update was 2.295 and 2.309 µs. Trial p95 step times ranged from 24.46 to 25.46 ms and 24.20 to 26.63 ms respectively. All repetitions of the same rule produced the same digest. This short opening benchmark leaves the cost in a crowded mature world open.

## Reproduce

Use the project's native WebGPU setup. Generate the starting save separately for each rule and seed. The final meal command below is specific to rules 121 and seed 3719.

```sh
node scripts/audit-surfaces.mjs --native-gpu --rules 121 --scale 8 --seed 3719 --ticks 2400 --save start.ngz
node scripts/audit-expectation.mjs --native-gpu --resume start.ngz --ticks 1200
node scripts/expectation-cohort.mjs --native-gpu --resume start.ngz --ticks 1200
node scripts/replay-expectation.mjs --native-gpu --resume start.ngz --id 19 --ticks 1200
node scripts/replay-meal-forecast.mjs --native-gpu --resume start.ngz --id 19 --ticks 160 --expect 4ebb3da7b3bcc8ff35217f598ae56f396243450dc993acc7354216e626c85f8f
node node-harness/delayedCredit.mjs --rules 120 --seeds 64 --start 3000 --ticks 1800 --delays 1,10,30,60,120 --json
node node-harness/delayedCredit.mjs --rules 121 --seeds 64 --start 3000 --ticks 1800 --delays 1,10,30,60,120 --json
```

The [follow-up experiment](SIGHT-AND-STEERING.md#enroll-before-looking-at-outcomes) enrolled 102 first sightings before we knew which would lead to a meal. It compared each animal with and without the grain’s sensory contribution and with and without changes to its controller acquired during life. A useful reflex and an improvement acquired during life are different findings.
