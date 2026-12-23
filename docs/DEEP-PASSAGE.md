# Can a hunter reach another feeding ground?

Checkpoint 478 starts new worlds on rules 194. Earlier saves keep their original rules. The default remains 8× Tidelands with adaptive rhythms and parallel workers.

## What changes in the water

Previously, scarcity multiplied the cost of nearly everything a cell did. At the minimum nutrient reading of 0.1, a perfectly depth-matched cell with zero affinity paid 10 times the reference rate before recycling. A surface specialist at maximum depth could pay 24.37 times. Those two examples now pay 1.45 and 3.53 times. Pressure tolerance, acclimation, activity and recycling still matter. An animal without food spends its reserves and can starve.

Between 47% and 82% depth the same smooth transition used for plankton production phases in two changes. Each tissue samples its current tile.

- For supply below 1, the scarcity multiplier transitions from `1 / supply` to `1 + 0.5 * (1 - supply)`. Both pay the full pressure penalty. Supply still depends on inherited affinity. Rich water, material delivery, sensed nutrients, digestion and the cost of opening a seed keep their previous equations.
- Usable light falls to zero for cells, green link midpoints and folded seed collectors. The light map and eyes still register ambient illumination. A long body can have a shallow, productive limb while its center is offshore.

At 82% depth and deeper, stored food cannot authorize direct reproduction. Both the parent's center and the placement site must pass, including alternate sites. The parent inspector shows when depth blocks direct birth. Pollen release and reception use the individual cell's tile. Pollen can drift through deep water. A viable seed can keep its stored work, travel or wait for the bed to rise. It cannot germinate there. Pressure damage to seed casings and seed eating still apply. A dark, shallow site can support a birth if the existing requirements are satisfied.

## Matched releases

Run `node scripts/check-deep-passage.mjs` for both versions. These CPU tests move the 32 fanged founders with the greatest starting reserve fractions to clear, dark offshore sites once. They keep their stock, velocities and orientation. The script checks paired openings and runs the full world. A feeding fang excludes thorns. Possessing a fang alone says nothing about the animal's diet.

| Seed 1321, 4× | Rules | Alive | Still alive with fangs | Median ticks alive, censored | Median reach | Arrived at a bank | Ate prey on a bank after arrival |
|---|---|---:|---:|---:|---:|---:|---:|
| Tidelands, 1,200 ticks | 193 | 2 | 2 | 528.5 | 17.4 | 3 | 0 |
| Tidelands, 1,200 ticks | 194 | 31 | 31 | 1,200 | 38.3 | 7 | 3 |
| Same Tidelands, 4,800 ticks | 193 | 0 | 0 | 528.5 | 17.4 | 3 | 0 |
| Same Tidelands, 4,800 ticks | 194 | 3 | 2 | 1,736.5 | 63.1 | 8 | 4 |
| Archipelago, 1,200 ticks | 193 | 6 | 6 | 604 | 18.9 | 0 | 0 |
| Archipelago, 1,200 ticks | 194 | 29 | 28 | 1,200 | 61.3 | 0 | 0 |

Use `--ticks 4800` or `--habitat archipelago` for the other rows. Reach is the maximum displacement from entry over any one continuous deep visit while retaining fangs. It includes current drift and posture changes. The median opening distance to the nearest major bank was 117.9 world units in Tidelands and 185.8 in Archipelago. A visit after release is an arrival from open water. None of these 32-animal trials produced a complete trip between two different banks. Collectors actually at or beyond the cutoff received zero solar energy in every new-rule trial.

- With `--release 0 --ticks 1800`, the 47 original fanged Tidelands animals stayed in their natural starting places. In each version 35 entered deep water. Survivors rose from 7 to 15. Visits to a bank after deep exposure rose from 4 to 9. No animal in this group ate prey on a bank following a visit.
- In the longer release, #27 reached bank 3 at tick 519 and gained 123.73 energy from prey on the bank. It entered deep water again at tick 994 and reached 187.25 units from entry before exhausting its reserves at tick 1,910.
- With `--seed 502223776 --fed --release 1`, a separate trial branches the same in-memory save after #142 gained 46.46 from prey. That animal had one swimmer and two jets. It exhausted its reserves after 212 offshore steps under 193. It survived all 1,200 under 194 and also gained 15.17 from loose food. Maximum displacement rose from 6.31 to 14.31 units. The nearest bank was 396.43 units away. The first seed, 1321, had no qualifying free swimmer in the 2,400-tick search window.

## Unassisted travel

Run `node scripts/survey-predation.mjs --travel --habitat tidelands --scale 4 --rules 194 --seed 1321 --ticks 9000 --interval 3000` and repeat for rules 193 and seeds 1322 and 1323. Chrome ran the whole world with WebGPU water and three workers. No placement changes. Read the last cumulative travel counts for each run. A bank is a large connected patch of the original resource maps, independent of later resource changes and the presence of prey. One animal can make repeated trips. The tracker follows that individual continuously through deep water until it reaches a bank, dies or the run ends.

| Across the three runs | Departures reaching deep water | Returns to same bank | Arrivals at different bank | Departures after eating prey | Crossings after eating prey |
|---|---:|---:|---:|---:|---:|
| 193 | 87 | 22 | 0 | 7 | 0 |
| 194 | 136 | 38 | 3 | 8 | 0 |

In seed 1321, #213 entered deep water at tick 3,719 and reached bank 2 at 5,066 after visiting bank 1. In seed 1322, #80 made the trip at ticks 7,131 to 7,872. These are examples of dispersal. They do not establish deliberate navigation or hunting. Unfinished trips include animals still away at the cutoff.

A separate Chrome replay reproduced #213's crossing times. Its center remained in deep water for 1,223 ticks. The animal reached the second bank with 110 of 1,100 energy. It had three mouths, five photosynthetic cells and no fangs or propulsion cells on arrival. Food and light in the figure include both shelf approaches. The path follows the actual center, including drifting, every five ticks and at each boundary transition. The body drawing uses measured positions and links at arrival.

![Route, energy history and anatomy of organism 213](images/deep-passage-213.png)

## Energy over 18,000 ticks

A separate survey used the same command without `--travel` and with `--ticks 18000`. Sum the intake differences across every interval, including animals that died. Divide prey intake by the total of all three sources. Combine the absolute totals before calculating the pooled share.

| Tidelands 4× | Final population 193 | Final population 194 | Energy from prey 193 | Energy from prey 194 |
|---|---:|---:|---:|---:|
| 1321 | 249 | 365 | 0.244% | 0.189% |
| 1322 | 442 | 338 | 0.088% | 0.061% |
| 1323 | 178 | 234 | 0.038% | 0.216% |
| Pooled | 869 | 937 | 0.143% | 0.152% |

The apparent increase depends on one seed. Photosynthesis still supplied 83.1% of energy in the new runs. Across all six runs, the survey recorded no birth with a living primary parent that had earned more from prey than all other sources combined at the time of observation. This parent check misses absent parents and does not assess pollen donors. No claim of sustained specialist predation follows from the longer survival.

The next comparison should separate current drift from propulsion. Branch the same post-meal animal with its usual motor outputs and with thrust suppressed. Measure displacement toward another occupied patch, reserve loss, prey on arrival and subsequent offspring. Preserve the original controllers and feeding rules in the ordinary world.

## Verification

The general suite passed 4,342 tests with 46 optional skips. A separate Chrome WebGPU run passed 56 tests with one optional native WebGPU skip. The native module was absent. Two tests isolating red dye now place their lit collectors on a shallow shelf. Each of rules 193 and 194 also reproduced its own complete saved state at tick 240 after a reload at tick 140. Local recordings and run logs are under `artifacts/resident478/`.
