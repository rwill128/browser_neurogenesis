# Did the animal swim to the food?

**At tick 640, animal #686 ate the same plankton particle it saw 39 ticks earlier. The particle's movement accounted for the entire reduction in distance.** The mouth's displacement added 0.68 units to the gap while the plankton's closed 6.95. The first bite supplied 47.61 energy.

![Animal 686 in an 8× Archipelago. The open circles show positions at first sight and the solid dots show the meal.](images/loose-food.jpg)

Sixty ticks later, the same animal caught another particle. This time the mouth closed 10.89 units and the food closed 7.52. At first sight the light reaching the eye was just 2.9% of full light. Its [response](DIM-VISION.md) was 5.8%, above the detection threshold. A current can carry a mouth too. To test whether a sighting mattered, we have to change what the controller receives and repeat the encounter.

## Follow a catch

1. In a new world, open **Ecosystem → Find an organism → Feeding → Ate food seen earlier**. The search finds living animals that have taken energy from at least one previously seen particle since observation started. A match can be an old catch.
2. Follow a match. In **Organism → Loose food**, compare particles seen with those eaten on a later tick. Same-tick and unseen meals have their own rows. The diagram shows the latest catch with an earlier sighting. The photoresponse and energy amount refer to the first sighting and first positive bite on that particle.
3. In a recording, seek back before the bite. The counts and diagram return to what was known then. Old recordings without the extra measurements hide this filter. Loading a simulation save starts a new observation window. Check **Since** before comparing two counts.

The [observer](../sim-server/public/observatory/foodHistory.mjs) follows plankton and remains. The eye must actually return that object on a controller step after light, dye, rocks and competing seeds are considered. Each animal counts a given object once, even with multiple eyes or partial meals. Sightings stop counting for that object at first payment. A missed particle stays in the denominator even after it disappears. Touch at a full reserve earns nothing. The animal receives no particle identifiers, extra reward or instruction to move.

The diagram uses the mouth that took the first bite. It shows the two endpoints in map orientation, at one scale. Dashed segments connect samples. They omit the intervening trajectory. Compute the change in center distance with the mouth moving first, then with the particle moving first. Average the contributions from those two orders using shortest periodic separations. Positive means closer. The diagram is omitted if the mouth developed later or if the shortest displacements cannot be shown together across a join.

## Compare earlier and later weights

The [follow-up with six relatives](PARTICLE-DIETS.md) checks actual exclusive particle diets later in these same worlds.

In each of three 8× Archipelagos with 704 starting animals we chose candidates **before** observing whether they ate. We saved their neural parameters at tick 360. Eligible animals had a recurrent controller with outputs, a particle eye, a movable mouth, a movable jet or swimmer and zero lifetime intake from sunlight. Prey and seeds were possible sources of energy. This screen does not require a pure plankton diet.

Of 73 candidates, 32 retained the same controller and wiring through tick 600 and met the eligibility and training checks. At the next controller input 15 saw an identifiable loose particle. All 15 were included. The first qualifying eye in body order defined the particle to follow. None were ambiguous. This sample can include food already seen or within reach. An input does not guarantee a fresh motor command.

| World seed | Candidates at 360 | Ready at 600 | Enrolled at 601 | Caught that particle in ordinary play |
| --- | ---: | ---: | ---: | ---: |
| 4093 | 26 | 12 | 5 | 1 |
| 6101 | 17 | 6 | 1 | 0 |
| 8123 | 30 | 14 | 9 | 2 |

All 15 sightings were plankton. Three were below 3% incident light. None of the eyes were at offshore depth (0.82 or deeper). The result says little about hunting in the deep ocean. Every animal had 24 recurrent training updates. Between 909 and 3,574 individual coefficients had changed.

### What changed in the replay?

The [experiment](../scripts/audit-acquisition.mjs) starts each branch from the same tick-600 world. The first unaltered eye reading must match in every branch. Only the selected individual receives an intervention. All bodies, fluid, contacts, growth, learning history, hidden states and neighbors start intact. Each branch runs through tick 780, even if the animal dies.

- **Ordinary play** continues learning with the original motor noise. Every instrumented run must reproduce the unobserved final whole-world digest.
- **Later** starts with tick-600 weights. **Earlier** restores the same animal's tick-360 weights, retaining its tick-600 memory and physical state. In both, the trainer still runs. We undo new parameter writes before the next action. Growth can still change the wiring.
- **Accurate** supplies the real loose-food readings. **Scrambled** rotates those bearings together by a new random angle every 12 ticks, preserving relative angles, distance, intensity and color. **Blank** removes all loose-food images from the brain. Seeds, body vision, water and food physics remain available. These interventions affect every visible loose particle, so they cannot isolate attention to one target.
- **No recoil** suppresses only direct jet and swimmer reaction on this animal. Energy costs, wakes, muscles, contact, current and other movement remain.
- We repeat all seven conditions with three matched motor noise keys per animal. One key is the original world seed. Only the selected animal's exploration key changes. The 45 trials per row represent 15 individuals in three worlds. They are correlated.

### Results

In ordinary play **12 of 15** ate loose food, **three** ate the enrolled particle and **two** died. Gross intake below includes all plankton and remains before movement costs. It excludes seeds, prey and light. Every miss and death stays in the comparison.

| Weights | Loose-food input | Mean intake | Ate any / 45 | Ate enrolled particle / 45 | Died / 45 |
| --- | --- | ---: | ---: | ---: | ---: |
| Later | Accurate | 109.8 | 34 | 10 | 5 |
| Later | Scrambled | 116.2 | 34 | 11 | 5 |
| Later | Blank | 98.4 | 31 | 8 | 6 |
| Earlier | Accurate | 119.2 | 32 | 6 | 6 |
| Earlier | Scrambled | 121.7 | 31 | 8 | 6 |
| Earlier | Blank | 121.5 | 30 | 9 | 6 |
| Later | Accurate, no recoil | 108.6 | 33 | 12 | 6 |

With accurate input, seven individuals gained more using later weights, seven gained less and one tied. The average change was −9.4 energy. If the recent learning specifically improved use of bearings, we would expect a larger gain with accurate bearings than with scrambled ones. That difference averaged −3.9 with a median of +0.3. **These animals give no clear evidence of learning to steer toward food as a group.** The +11.4 advantage of later accurate over later blank could include detection or range information.

One animal, #209, changed its wiring at tick 645 in every branch. All five of its catches of the enrolled particle came later. Repeating the comparison without #209 gave −6.4 for later minus earlier and −5.7 for the directional comparison. We retained it in the main results because growth after enrollment is an outcome.

### Individual results

The catch column gives the tick in ordinary play. A dash means the animal never received energy from that particular particle during the window. All remaining numbers are gross loose-food intake. Each intervention column is the mean of three repeats.

| Seed | Animal | Catch | Ordinary | Later | Scrambled | Blank | Earlier | Earlier scrambled | Earlier blank | Later without recoil |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 102 | – | 48.2 | 16.1 | 17.5 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| 4093 | 158 | – | 74.6 | 85.0 | 67.4 | 63.7 | 138.5 | 193.0 | 189.1 | 39.1 |
| 4093 | 620 | – | 82.5 | 54.9 | 66.0 | 14.1 | 66.5 | 54.9 | 0.0 | 98.1 |
| 4093 | 686 | 640 | 154.0 | 74.0 | 105.6 | 90.5 | 73.1 | 98.1 | 120.7 | 55.8 |
| 4093 | 698 | – | 81.3 | 103.3 | 96.1 | 96.1 | 98.8 | 98.5 | 98.7 | 82.5 |
| 6101 | 165 | – | 297.5 | 180.0 | 164.8 | 164.7 | 48.0 | 48.0 | 48.0 | 80.7 |
| 8123 | 131 | 617 | 17.2 | 27.7 | 20.9 | 27.8 | 17.2 | 17.2 | 17.2 | 17.2 |
| 8123 | 209 | – | 575.1 | 502.3 | 501.4 | 496.5 | 552.7 | 573.7 | 574.0 | 572.5 |
| 8123 | 338 | – | 230.7 | 148.7 | 243.7 | 170.5 | 243.4 | 248.1 | 321.0 | 149.4 |
| 8123 | 344 | – | 0.0 | 85.5 | 85.2 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| 8123 | 505 | – | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| 8123 | 543 | – | 35.2 | 33.5 | 36.1 | 36.1 | 47.9 | 50.9 | 50.9 | 48.5 |
| 8123 | 571 | 679 | 46.0 | 96.5 | 79.4 | 79.4 | 62.4 | 48.1 | 62.3 | 95.3 |
| 8123 | 604 | – | 0.0 | 0.0 | 0.0 | 0.0 | 25.8 | 0.0 | 25.7 | 0.0 |
| 8123 | 626 | – | 180.2 | 239.5 | 258.5 | 236.4 | 413.5 | 394.3 | 315.5 | 390.1 |

Animal #165 gained 132 more energy with later weights and accurate bearings. With scrambled bearings it still gained 116.8 more. Animal #338 did much worse with accurate bearings than with scrambled ones. Considering only successful catches would miss most of the variation.

## Check the observer

The live finder adds one bit per animal to the activity data, rounded up to whole bytes. Only the selected animal needs the detailed history in a live frame. A recording keeps inspector details for all animals. Weak keys for animals, particles and mouths allow disposed objects to be collected. The observer adds no fields to the simulation save.

All three native WebGPU worlds reproduced the same state digests at ticks 600 and 780 with observation enabled. On seed 4093, four runs measuring steps 421–780 took 4.07, 3.76, 3.58 and 3.59 ms per step with observation off, on, on and off respectively. The 95th percentiles were 7.18, 6.75, 6.55 and 6.49 ms. This small check covers the observer alone, excluding display, recording and file I/O. Only 92 animals remained in this world at tick 780. It gives no precise cost estimate in a dense mature world.

## Reproduce

Use the [native GPU setup](HEADLESS.md) and new filenames. Each trial uses a separate full-world continuation. The first JSON line gives counts, the cohort and the unmodified starting and ending digests. Subsequent lines give one animal and intervention per line. Sum `plankton.energy` and `detritus.energy` for intake. Check `target.caught` for the exact enrolled particle. Group by animal and exploration key before comparing treatments. Pass `--only 686 --film` on seed 4093 for per-tick coordinates in the JSON output.

```sh
for s in 4093 6101 8123
do
  node scripts/audit-surfaces.mjs --native-gpu --rules 111 --scale 8 --seed "$s" --ticks 360 --save "$s-360.ngz" > "$s-start.jsonl"
  node scripts/audit-acquisition.mjs --native-gpu --resume "$s-360.ngz" --history 240 --ticks 180 --repeats 3 > "$s.jsonl"
done
```

To watch #686 in the Observatory, open this recording and enter **686**. Pause at ticks 640 and 700. Eye and feeding observations are made on every intervening step.

```sh
node scripts/audit-surfaces.mjs --native-gpu --resume 4093-360.ngz --ticks 240 --save first.ngz
node scripts/audit-surfaces.mjs --native-gpu --resume first.ngz --ticks 180 --record meal.ngv --record-every 4
```

For seed 4093 the last digest at tick 780 was `0a014c1a7db92dd6b2d6f3910173261fd9046f79af9400996eab453bfa1e574b`. Compare the [earlier individual study](FORAGING.md) and the [deep-water encounters](DIM-VISION.md#did-vision-help-with-a-meal) selected after a catch.
