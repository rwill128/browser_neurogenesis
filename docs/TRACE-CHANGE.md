# One swimmer, one fading trail

[Follow #744 after it eats](MEAL-LESSONS.md) to see how much of the next push depends on the reward from that catch.

[Play five paths past one grain](trace-744.html). Choose **Sensor inputs** at tick 3,894. All nine cells that can sense the food trace are reading less than usual. Select **Motion** and jump to **Meal**. On the left, mouth 5 of #744 collects 11.65 energy. On the right, the same grain drifts past it.

Only one decision differed at the start. We withheld the nine changes in chemical response from #744 for that sample. Every cell still reported its current level. The animal had no eye tuned to loose food. The rest of the 8× ocean kept running in each replay.

We picked this animal after looking for meals preceded by large changes in movement commands. **Across 234 animals we found no consistent feeding benefit from the new sense.** This example shows how a catch can depend on a signal. Whether the swimmer learned to seek food is still open.

## See a cell adapt

In a new world, choose **Food trace → Find change**. Look under **Organism → Membrane signals → Change**. Select a cell to compare its current response with its own recent baseline. Mint means above baseline and orange means below. The diagram uses the pose when the brain sampled the cell, before motion. Hollow circles mark eyes.

![At tick 3,894 the selected mouth on animal 744 reports a large decline from its baseline.](images/trace-change-744.jpg)

**Find change** cycles through up to twelve bodies with a measured absolute change of at least 0.01. **Find response** asks a different question. It compares a command with the one the same brain would issue if every non-eye cell reported the same average level. This comparison leaves the changes at their measured values.

A [trail left by particles](FOOD-TRACE.md) can linger after a meal. In an [audit of the water](TRACE-FIELD.md) under rules 133, a measurable slope pointed into the half-plane of the nearest grain 76% of the time. Counting only the first eligible sample of each encounter reduced that to 60%. The water can remember where a grain used to be. In an [earlier test of 63 first sightings](TRACE-PURSUIT.md), all six catches and 57 misses held up even when we hid the grain from the eyes and averaged the chemical readings across each animal.

Under rules 134 each non-eye cell reports two numbers to the brain.

* **Level** is the current receptor response, after the effects of saturation, coating and [where the cell samples the water](RECEPTOR-PLACEMENT.md).
* **Change** is the difference from the cell’s recent baseline divided by the sum of the two readings plus 0.04. The small constant damps fluctuations in nearly clear water. A reading can change because the cell moved or turned, a coating wore away or the water changed. A negative value can persist while the level is already rising again.

The [baseline](../sim-server/public/full-sim/js/classes/traceAdaptation.mjs) starts at the first reading, so new tissue reports zero change. After each neural observation it moves partway toward the current response. The distance to a constant response halves in 1 to 128 samples, set by an inherited value. Opening an inspector or replaying a frame cannot advance it. The half-life can mutate, pass through a seed and come from either parent. A newborn starts with its own exposure history.

The recurrent brain uses a previously silent input on non-eye cells. Eyes keep that input for blue. We kept the usual random initial weights into the recurrent network for change. Consequently even an inexperienced controller can respond after its first sample. An animal with chemical history can also learn separate direct and combined responses to level and change. Those connections start at zero unless inherited. The existing receptor and neural upkeep apply. There is no extra charge for a longer baseline, preferred motor direction or reward for approaching food.

## Which movement mattered?

The inherited half-life on #744 was 64.8 samples. Mouth 2 reported 0.015 against a baseline of 0.101, a change of −0.548. The first requested pushes of swimmer 6 in the two runs were **164.9° apart**. That angle measures the two commands. The whole animal did not turn through 165°.

| Intervention at tick 3,894 only | First push | Mouth 5 and grain 1,966 |
| --- | ---: | --- |
| Ordinary | −39.5° | Ate at 3,938 |
| Withhold change | 155.7° | Missed by 0.134 units |
| Copy only the physical push from the previous row | 155.7° | Ate at 3,938 |
| Restore initial sensory-history links | −163.4° | Ate at 3,937 |
| Restore those links and withhold change | −171.5° | Ate at 3,937 |

Restoring the weights received at development for one decision left recurrent learning in place. The two pushes then differed by only 8.1°. Acquired connections explain much of the difference in the opening commands. **The first push alone was insufficient to explain the miss.** In the third row, the animal retained its own neural command and feedback even as the physical stroke changed.

We copied longer sequences of physical commands from the second run. Each comparison started from the same save. All neural choices, energy costs, learning, other animals, loose food and currents continued to evolve. With one through seven substitutions the animal caught the grain at 3,938. With eight, 16, 32 or 44 it missed through 3,950.

After seven identical substitutions, the two controllers sampled the same eighth command at **tick 3,901**. Applying that command at 74.3% effort led to a meal 37 ticks later. Replacing it with the other run’s eighth command at 38.6% effort and a slightly different angle led to a closest gap of 0.195 units. These gaps are minima at completed ticks. We count food only from the actual payment event.

Both brains registered the outcome at 3,939. Net energy feedback was +11.079 in the catch and −0.552 in the miss. Neither controller reset or changed layout. Across three intervening updates the earlier choice retained a nominal discount weight of 0.959236 raised to the 37th power, or **0.214**. The [recurrent](../sim-server/public/full-sim/js/classes/recurrentLearning.mjs) and [sensory-history](../sim-server/public/full-sim/js/classes/temporal.mjs) learners applied the batch containing the meal at 3,941. This establishes a path for delayed feedback. It tells us neither the share of the reward attributable to the stroke nor whether the update helped on another encounter.

We changed the water once after the opening decision in six more comparisons. With the same periodic shear at signed strengths −20, −10, −5, +5, +10 and +20 world units per second, both versions caught the grain at −5 and +20. Both missed in all four other flows. The difference in the original water was fragile.

## What happened to the other animals?

Each 8× Archipelago started with 704 animals. At tick 3,600 we enrolled every stable animal with a recurrent brain and outputs, chemical sensitivity, a mobile mouth and a mobile swimmer or jet. Seeds 3911, 6727 and 8219 contributed 40, 110 and 84 animals. Of the 234, 22 had eaten exclusively loose particles and 39 had chemical history enabled. No later catch was required.

For 600 ticks we varied the two readings independently in all enrolled animals together. We kept the actual tissue exposure, baseline updates, vision, older memories, learning and costs. The table shows energy received from loose food. The two altered flows used opposite signs of a single [periodic shear](../scripts/current-pulse.mjs) of 10 world units per second RMS before the first tick.

| Water | Both signals | Level only | Change only | Neither |
| --- | ---: | ---: | ---: | ---: |
| Original | 28,996.43 | 28,922.42 | 29,173.55 | 27,478.36 |
| Positive shear | 29,022.09 | 29,742.79 | 30,549.02 | 30,222.66 |
| Negative shear | 29,118.79 | 31,238.36 | 30,649.14 | 31,358.26 |

Compared with level alone, adding change raised ordinary intake in 68 animals, lowered it in 81 and left 85 tied within 10⁻⁸. The median difference was zero in each flow. In ordinary water the 74.01 extra intake accompanied 98.41 more spent on motion. There were 216 survivors with both readings and 215 with level alone. Other income, maintenance, growth and investment in offspring also affect reserves. These animals compete with each other. The rows represent three shared worlds under different conditions, so 234 independent trials would overstate the evidence.

In the ordinary continuations, a separate comparison with identical motor draws found a shift of at least 0.05 in the strongest affected thrust vector on 8,783 of 90,951 fresh motor decisions. The observed and unobserved world states matched. A motor responding to a chemical change can just as readily swim away from a meal.

| Seed | Alive at 3,600 | Alive at 9,600 | Highest living generation at 9,600 |
| --- | ---: | ---: | ---: |
| 3911 | 71 | 241 | 9 |
| 6727 | 164 | 757 | 11 |
| 8219 | 164 | 836 | 10 |

Each final save loaded with its original state digest. At 24×, seed 8219 started with 6,336 animals and 65,023 cells. Saving at tick 420 and resuming through 480 reproduced the uninterrupted world exactly, with 2,274 animals and 24,510 cells. This checks early survival and continuity only.

Six alternating pairs on an 8× Archipelago, seed 4093, used native GPU water, 60 warmup ticks and 240 measured ticks with one viewer packet every three ticks. Median throughput fell from 51.92 to 50.72 ticks/s between checkpoints 314 and 315. Median 95th-percentile tick time rose from 29.99 to 30.54 ms and packet preparation from 6.36 to 6.48 ms. There were 1,529,646 and 1,529,498 cell updates respectively. Each version reproduced its own digest six times. This measures the whole step and packet preparation on one machine, excluding rendering.

## Repeat the comparisons

Use the [native GPU setup](HEADLESS.md) and the same backend throughout. The particle number is its one-based index in the opening save. The experiment follows that object even when other particles disappear. Different GPU arithmetic can change a long trajectory. Verify the starting world before interpreting individual IDs.

```sh
node scripts/audit-surfaces.mjs --rules 134 --seed 8219 --scale 8 --native-gpu --ticks 3600 --save 8219.ngz
node scripts/replay-trace-cohort.mjs --resume 8219.ngz --eligible --adaptation --ticks 600 \
  --pulse-sign both --native-gpu > 8219.json
node scripts/audit-surfaces.mjs --resume 8219.ngz --native-gpu --ticks 293 --save fork.ngz
node scripts/replay-trace-stroke.mjs --resume fork.ngz --native-gpu --id 744 --cell 6 \
  --ticks 120 --change --particle 1966 --film > paths.json
node scripts/replay-thrust-sequence.mjs --resume fork.ngz --id 744 --cell 6 --particle 1966 \
  --ticks 57 --native-gpu --prefixes 1,2,3,4,5,6,7,8,16,32,44 \
  --expect bbc7bdbac3b0bdbec5cf2b3fc8ff85b061336e12e68e6dad4c35a4a315a01d08 > strokes.json
```

Repeat the first two commands with seeds 3911 and 6727. For the water tests on #744 add e.g. `--pulse-rms=-5` to the stroke replay. It changes water after the opening decision. The cohort comparison changes it before the first decision.
