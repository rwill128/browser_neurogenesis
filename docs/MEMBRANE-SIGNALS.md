# A motor response inherited through pollen

**[Follow the first ten ticks of #779](membrane-family.html)**. Select the swimmer in the dotted ring. The two columns compare what happened at the decision tick when the animal received the real readings and when every sensing membrane received their average. Play shows recorded poses leading up to the decision. The arrows show the separate results of rerunning that decision.

![Newly sprouted animal 779 in the recording at tick 2707. Cell 2 has a signal of 0.452.](images/membrane-779.jpg)

In 8× Archipelago 5417, #123 had a direct child, #724, at tick 1,367. Pollen from #123 left at 2,191 and reached #724 at 2,538. The resulting seed sprouted at 2,697. Its offspring #779 inherited its controller from the pollen donor. The donor had started with zero weights on its membrane history connections.

At tick 2,707, the young animal had nine previous samples and **zero learning updates**. All 187 of its membrane history weights were nonzero and still at their inherited values. We changed just this set of weights and the spatial distribution of the signals, separately, in six continuations from the preceding tick.

| Swimmer 12 on #779 | Local readings | Same average |
| --- | ---: | ---: |
| Actual effort | At rest | 91.2% |
| Restored to inherited weights | At rest | 91.2% |
| Membrane history weights set to zero | 87.8% | 87.8% |

The 91.2% command changed body velocity by (0.643, −1.514) world units per second before drag and collisions. The learned weights transmitted by pollen changed an action before the offspring had updated them. The experiment leaves open whether resting helped the animal, and whether the donor had used that swimmer the same way. We picked the strongest contrast among its first ten decisions after identifying this family.

## What a cell can measure

In **Organism → Membrane signals**, select a cell. The pose and readings are from the sensory sample before uptake. They can precede the animal's visible position. An eye keeps its visual inputs. Each other living cell uses a spare input for the local rate of nutrient exchange, compressed as `rate / (1 + rate)`. The rate combines dissolved nutrients, depth and the membrane's inherited properties and current acclimation. A dry tile gives zero. Other cells can compete for the same water before payment. This reading predicts neither the final intake nor the bill.

The brain also retains its existing nutrient measurement. It receives no compass bearing to better water. The new input keeps the network width and random draw count unchanged. In new worlds from rules 128 onward, a tenth of the initial history choices use membrane responses. Later mutations can combine them with other senses. History, interactions between signals, metabolic costs and learning use the same mechanisms as other receptors. Offspring can receive a fraction of changed weights on matching sensory and motor sites. Running memory and eligibility traces start afresh. The display sample is separate from the simulation state.

## How often did the signal change a command?

Across three 8× Archipelagos, seeds 9533, 5417 and 7243, we tested the strongest fresh propulsion response per eligible decision from ticks 3,001 to 4,200. For each decision with spatial contrast we held the body, memory, motor noise and world fixed and replaced only the membrane readings with their mean. A shift of 0.05 in the normalized effort vector was the reporting threshold.

| History wiring | Animals | Decisions | Shifts of at least 0.05 | Animals with a shift |
| --- | ---: | ---: | ---: | ---: |
| Includes membrane history | 55 | 32,286 | 12,189 | 52 |
| Other wiring | 491 | 281,008 | 0 | 0 |
| All | 546 | 313,294 | 12,189 | 52 |

With the animal's center at depth 0.82 or greater, 462 of 20,161 decisions passed the threshold. Just four individuals supplied those responses. The wiring groups also differ in ancestry and experience. Counting their repeated decisions does not give an independent sample of 313,294 animals.

We selected unusually large effects for the [family replay](membrane-family.html). At tick 3,587 the two commanded directions of jet 15 on #123 differed by 179.5°. Restoring its initial membrane history weights reduced that to 0.036°. On #724, jet 3 differed by 178.8° at tick 3,784 and 4.3° after restoring its inherited weights. At tick 3,993, swimmer 12 on #779 fired on local input and rested on averaged input. With its membrane history weights off it rested in both trials. Each comparison changes one decision, keeping other learned weights and the animal's prior memory intact. None reconstructs a different childhood.

## Did the animals find better water?

We chose four animals per world at tick 3,000 before comparing outcomes. Each had a recurrent controller, propulsion and more income from feeding than light. We ranked by depth band and then by signal range. All twelve selected animals were offshore. In each intervention only one animal received the mean in place of its individual readings for up to 1,200 ticks. Other animals could react normally. The untouched worlds and the three observed controls reproduced the same end digests.

Four animals experienced a higher average nutrient concentration with local sensing and three had a lower average cost of cellular work over shared living ticks. Three survived longer, three less, five died on the same tick and one lived to the cutoff in both worlds. At 120, 600 and 1,200 ticks, each condition had 10, 5 and 1 survivors. Only #740 in seed 7243 reproduced in this group, once in each condition. It earned 1,576.5 from loose food with local readings versus 1,170.7 with the mean, despite encountering less concentrated water on average. **These trials show no consistent survival gain or evidence of reliable navigation to richer water.**

## A second family offshore

Through tick 9,600 the three worlds produced 49 direct offshore births after tick 3,000. Of those with enough follow-up, 19 of 39 stayed offshore continuously for 600 ticks and 6 of 32 for 1,200 ticks. All six longer stays were in seed 5417. At the endpoint 101 animals lived offshore. Only 16 of 235 visits of at least 600 ticks covered upkeep from intake.

A separate line in 5417 produced three generations born offshore. Each started with 11 cells including four mouths and stayed offshore until death. A separate check of charges at the actual birth sites found enough water and provisions for all three births.

| Animal | Birth → death | Intake | Upkeep | From plankton | Mean nutrients |
| --- | --- | ---: | ---: | ---: | ---: |
| #989 | 5,560 → 8,412 | 1,642.9 | 1,449.7 | 1,462.3 | 0.490 |
| Its child #1165 | 7,050 → 8,634 | 982.8 | 857.7 | 953.6 | 0.483 |
| Its grandchild #1248 | 7,638 → 8,503 | 164.1 | 575.9 | 150.0 | 0.209 |

The grandchild had no offspring. This is evidence for a short chain of local reproduction. The plankton column excludes 127.67 energy from remains eaten by #989. [Compare all four mouths in five replays](FOUR-MOUTHS.md) and [follow the family as the water changes](four-mouths.html).

## Reproduce the comparisons

Use native WebGPU for these runs. Keep the explicit rules version to recover the same family. Repeat the second block with seeds 9533 and 7243 for the other worlds.

```sh
node scripts/audit-surfaces.mjs --rules 128 --scale 8 --seed 5417 --native-gpu --ticks 2697 --save sprout.ngz
node scripts/replay-membrane-turn.mjs --resume sprout.ngz --id 779 --cell 12 --tick 2707 --native-gpu
```

```sh
node scripts/audit-surfaces.mjs --rules 128 --scale 8 --seed 5417 --native-gpu --ticks 3000 --save start.ngz
node scripts/audit-membrane-decisions.mjs --resume start.ngz --ticks 1200 --native-gpu
node scripts/replay-membrane-sense.mjs --resume start.ngz --ticks 1200 --limit 4 --native-gpu
node scripts/audit-offshore-limits.mjs --resume start.ngz --native-gpu --ticks 6600 --check-tick 7200
node scripts/audit-birth-debit.mjs --resume start.ngz --native-gpu --ticks 6600 --check-tick 7200
```

For the later turns in 5417, use the single-decision command with start.ngz and the animal, cell and tick in the text. The native suite passed all 2,311 tests. In six interleaved 8× trials per version on seed 4093, median throughput with the food and motor observers active was 48.3 ticks/s for rules 127 and 46.3 for 128. Each trial warmed up for 60 ticks and timed 240. Within each version all final digests agreed. Other simulations ran concurrently, so the timing difference includes contention and changes in the simulated population.
