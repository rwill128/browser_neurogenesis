# Can the first meal help the group find more food?

[Compare the same learners one at a time](MEAL-LESSONS.md#one-animal-at-a-time) to separate the effect of an animal’s reward from changes to its neighbors.

**With ordinary feedback the group earned less loose food in all three unperturbed worlds during the common follow-up. The direction reversed under one change to the currents.** Many animals changed course before their own meal, so these results describe the group intervention. They cannot tell us whether a particular animal benefits from learning about its meal.

## One reward per animal

In three 8× Archipelagos under rules 134, we enrolled 234 animals at tick 3,600, before checking later meals. We used the [opening roster](../scripts/replay-trace-cohort.mjs) of stable recurrent controllers with outputs, a mobile eating cell, a mobile jet or swimmer and nonzero chemical receptor density. Each also had to learn from energy change. Eyes, prior diet, available reserve space and eventual survival played no part in selection.

We ran two complete versions of each world. In one, all rewards were ordinary. In the other, the [replay](../scripts/replay-meal-cohort.mjs) summed all payments from loose food on each enrolled animal’s **first paid tick** during ticks 3,601–3,840. This included plankton and detritus. At the next settlement, after gathering the real sensory inputs, we subtracted that sum from the scalar reward by temporarily raising the prior energy reference. The normal settlement immediately advances that reference to actual reserves. The controller keeps the actual food, intake signals, energy measurements, earlier experiences and forecast made before the meal. Prediction errors and subsequent training can change. Later payments earn ordinary rewards.

We require the same pending action, controller and layout. If the animal dies or that sample disappears, the replay reports the missed settlement and never substitutes a later one. All first paid ticks here settled. Animals without a payment during the window stay in the roster.

## Use the same follow-up for everyone

The primary outcome is gross loose food received on ticks **3,841–4,200**, including zeros and meals on the final tick of life. We also repeated the comparison after applying a [single water impulse](../scripts/current-pulse.mjs) at the end of tick 3,840. The two signs reverse the same pair of periodic shears, with nominal root mean square speed 10 world units per second. These are sensitivity checks on the same histories.

| Seed | Enrolled | First paid, ordinary / withheld | Original water | Positive shear | Negative shear |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3911 | 40 | 20 / 20 | 4,458 / 4,665 | 3,541 / 4,144 | 5,518 / 4,997 |
| 6727 | 110 | 37 / 36 | 6,651 / 6,832 | 5,592 / 6,772 | 6,764 / 6,756 |
| 8219 | 84 | 40 / 40 | 5,880 / 6,442 | 6,509 / 6,289 | 5,721 / 5,824 |
| Total | 234 | 97 / 96 | 16,989 / 17,939 | 15,642 / 17,204 | 18,003 / 17,577 |

Each pair lists ordinary first and withheld second. Totals use unrounded values. In original water, jet, swimmer and muscle costs during follow-up totaled 2,171 versus 2,212. At tick 4,200, 216 versus 217 opening animals survived. Across all 600 ticks, 74 versus 72 distinct offspring of enrolled parents entered the world, including seedlings that could have been conceived before enrollment.

A different clock gives a different answer. Counting every later tick **after each animal’s own first paid tick**, even inside the treatment window, gives 20,855 versus 20,539 in original water. Less than 0.01 in either branch came from repeat bites on those first particles. The start times, membership and time available for this comparison depend on events after enrollment. Across the entire 600 ticks, including initial payments and animals first paid after the window, gross receipts were 28,996 versus 29,041.

## Why individual comparisons are difficult

The animals shared water, particles and neighbors. During the initial window 95 animals ate in both worlds, two only in the ordinary world, one only in the withheld world and 136 in neither. Of 96 animals whose first meal was withheld from reward, 52 already differed in a fresh thrust command before or on their own payment tick, before that reward could be changed. That count includes arbitrarily small differences.

In original water, 34,910 of 147,310 matched fresh thrust commands differed by at least 0.05 in body-relative effort vector distance. Even among the 138 animals whose own rewards were never changed in that branch, 94 had at least one such difference. We checked the keyed random draws and matched commands by actuator identity and tick while both animals lived. Another 107 unpaired commands were excluded. These repeated decisions are dependent. The experiment cannot distinguish an animal’s own learning from consequences of other animals changing their movement, feeding or reproduction.

## Reproduce

Use the [native setup](HEADLESS.md) and an empty output directory. Repeat for each seed, using its untreated tick-4,200 digest below.

```sh
seed=3911
end=e9a5b304534fd6f9eed9c4bd71aa6bc1e8b9db4ca0faed1f3749f06d722d32ee
node scripts/audit-surfaces.mjs --native-gpu --rules 134 --scale 8 --seed "$seed" --ticks 3600 --save "$seed.ngz"
node scripts/replay-meal-cohort.mjs --native-gpu --resume "$seed.ngz" \
  --window 240 --ticks 600 --shear --expect "$end" > "$seed.meals.json"
node --test node-harness/tests/replayMealCohort.test.mjs
```

| Seed | Untreated end digest |
| --- | --- |
| 3911 | `e9a5b304534fd6f9eed9c4bd71aa6bc1e8b9db4ca0faed1f3749f06d722d32ee` |
| 6727 | `fb725abecc3de697d733f221a7e7c6aaae2b4c7d4fb924f0e60fcbd55274fda3` |
| 8219 | `cb46f7610650420487642942114600306eccf0f2702a6a1812c450334be1359e` |

The output groups results by flow and branch. Use `totals.post.loose` for the common window and `totals.later` for individually timed receipts. `spent` sums node and muscle bills including movement. Transfers, automatic investments and predation losses are reported separately. Each subject’s `first` records the meal and its settlement or is null when unpaid in the window. Each withheld row’s `comparison` measures matched commands.

All nine instrumented ordinary runs reproduced their uninstrumented end digests. Each intervention matched the ordinary world through the first paid tick of the cohort. Both shear repeats matched the corresponding pre-impulse world. The three original openings and untreated ends also matched the earlier chemical sensing audit. Hardware and floating-point differences can affect native runs.
