# A jet that stayed idle through two meals

In an 8× Archipelago at tick 9,600, #1500 had three mouths, a jet, a particle eye, two neurons and a fang. It had received 184.66 energy from loose particles over its 1,017 ticks of life. Its lifetime receipts from seeds, prey and light were all zero.

![Animal 1500 takes its first meal of the recording as the plankton moves past its mouth.](images/idle-jet.jpg)

At tick 9,604 a plankton particle delivered 54.70 energy. The same particle reached a mouth at **exactly the same tick in all 21 interventions**, including the ones that suppressed loose-food vision. At tick 9,770 a second particle supplied another 57.34 in ordinary play. In each encounter the food closed more than the full initial gap minus the final separation. The mouth's displacement widened that gap by 0.25 and 0.88 units respectively.

The controller sampled jet effort 180 times over those 180 ticks. Every draw was nonpositive. The [actuator](../sim-server/public/full-sim/js/classes/commandFeedback.mjs) maps those values to zero effort. The body still moved 10.0 units along its path. The replay cannot tell us whether inactivity was advantageous over a lifetime or how the animal got to that location before the experiment.

## Choose by intake

We continued the same three [worlds](FOOD-SIGHTINGS.md) through tick 9,601. There are three ways to select a cohort in the [replay tool](../scripts/audit-acquisition.mjs). They apply at the earlier snapshot, again at the fork and at the first input. No future catch is required.

- **Exclusive** requires positive intake of plankton or remains and zero income from light, seeds or prey.
- **Majority** requires more energy from plankton and remains than from all other sources combined. It includes the exclusive eaters.
- **No solar**, the original test, requires zero lifetime photosynthesis. A newborn still using its starting reserve qualifies, as does an animal that only ate prey. This is the default for reproducing earlier studies.

All three use lifetime gross income. The eating ledger includes seed payments by fangs and mouths. We subtract these before measuring loose food. Starting reserves and energy that parents supplied at birth are outside this measure.

| Seed | Living at 9,360 | Exclusive | Eligible | Enrolled at 9,601 | Majority | Eligible | Enrolled at 9,601 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 465 | 12 | 9 | 6 | 36 | 25 | 20 |
| 6101 | 392 | 0 | 0 | 0 | 53 | 29 | 18 |
| 8123 | 628 | 1 | 0 | 0 | 44 | 14 | 7 |

**Eligible** adds a controller, a particle eye, a mobile mouth and a mobile jet or swimmer. **Enrolled** also requires survival through the 240-tick training period with the same wiring, at least one recurrent update and an identifiable loose particle at the first input after the fork. Only three of the 45 majority animals had their qualifying eye at depth 0.82 or deeper. None of those three were exclusive. Each screen gave the same initial and ending digest as the original selection on its world.

All six enrolled exclusive eaters had different direct parents but all their recorded ancestry traced to the same starting animal. They were in generations three and four. Treat them as six relatives in **one** ecosystem. We did not impose a fixed role on any descendant.

## What a second sample showed earlier

With the original no-solar screen at tick 2,160, 14 candidates led to 10 enrollments at tick 2,401. Six ate loose food during the following 180 ticks. One died. Only #706 ate the particle under observation. It caught that particle at tick 2,429 in ordinary play and all 21 branches. The particle's displacement closed 35.59 units and the mouth's widened the gap by 1.62.

Across the ten animals, later weights yielded 74.5 energy with accurate directions, 74.0 scrambled and 77.7 with loose-food vision blank. The corresponding means with earlier weights were 73.7, 71.7 and 82.7. Some of these same animals appeared at tick 601, so these are repeated observations. A near tie in the mean still permits large differences in individual animals.

## Six related animals

Each row starts with the age at the fork, positive jet commands and applied impulses in the ordinary 180 ticks. All six took 180 fresh effort samples. A positive command can be too small to produce a stroke or encounter water already moving too fast. **Catch** is the first tick when the enrolled particle paid energy in ordinary play. The remaining columns measure gross intake from all loose food. The [seven interventions](FOOD-SIGHTINGS.md#what-changed-in-the-replay) are each averaged over three paired exploration keys.

| Animal | Age | Positive | Impulses | Catch | Ordinary | Later | Scrambled | Blank | Earlier | Earlier scrambled | Earlier blank | Later without recoil |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1456 | 1275 | 109 | 109 | 9669 | 25.6 | 8.7 | 8.7 | 0.0 | 20.0 | 20.0 | 29.0 | 0.0 |
| 1500 | 1017 | 0 | 0 | 9604 | 112.0 | 112.0 | 112.0 | 112.0 | 112.0 | 112.0 | 112.0 | 112.0 |
| 1516 | 905 | 0 | 0 | – | 25.9 | 25.7 | 25.7 | 25.7 | 25.7 | 25.7 | 25.7 | 25.7 |
| 1569 | 629 | 0 | 0 | – | 91.1 | 91.1 | 91.1 | 91.1 | 91.1 | 91.1 | 91.1 | 91.1 |
| 1584 | 550 | 99 | 97 | – | 111.0 | 152.6 | 152.2 | 152.7 | 38.3 | 38.3 | 38.3 | 213.3 |
| 1585 | 544 | 57 | 55 | – | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |

Five ate in ordinary play. Two caught the enrolled particle. All six survived and kept the same wiring through every branch. Three never issued a positive jet command during ordinary play. Each of those three caught food. The six used different motor policies despite their shared ancestry and similar anatomy.

**Animal #1584 accounts for the entire positive average effect of later weights.** It took 168.91, 114.11 and 174.92 energy with accurate images and later weights, compared with 0, 58.83 and 56.11 with the earlier weights. Yet removing loose-food images still yielded 168.98, 114.11 and 174.91 with the later weights. The animal collected even more with jet recoil suppressed. Each trial started with the same hidden state, so a memory of earlier sightings is still possible.

The six averaged 65.0 with later weights and accurate input, 64.9 scrambled and 63.6 with blank images. Earlier weights gave 47.9, 47.9 and 49.4. Subtracting the learning effect with scrambled bearings from the effect with accurate bearings gave just +0.1 across the six. These results support a change in how one animal acquired food. They give little evidence of improved directional pursuit.

One follow-up is to separate which part of an animal's history makes its motor commands useful. Start before the food is visible, preserve its location and water, and compare changes in past sensory input as well as current input. Test animals from independent lines and habitats. An animal can benefit from staying still in flowing water. The goal is to understand which movements and sensory signals matter without paying an extra reward for moving or approaching a target.

## Reproduce

Use the [native GPU runner](HEADLESS.md). The screen advances the training interval and one input tick. It skips the individual interventions. A header with an empty cohort is a valid result.

```sh
for s in 4093 6101 8123
do
  node scripts/audit-surfaces.mjs --rules 111 --native-gpu --scale 8 --seed "$s" --ticks 2160 --save "$s-2160.ngz" > "$s-early.jsonl"
  node scripts/audit-acquisition.mjs --native-gpu --resume "$s-2160.ngz" --history 240 --ticks 180 --repeats 3 > "$s-second.jsonl"
  node scripts/audit-surfaces.mjs --native-gpu --resume "$s-2160.ngz" --ticks 7200 --save "$s-9360.ngz" > "$s-late.jsonl"
  for diet in exclusive majority
  do
    node scripts/audit-acquisition.mjs --native-gpu --resume "$s-9360.ngz" --history 240 --screen --diet "$diet" > "$s-$diet.json"
  done
done
node scripts/audit-acquisition.mjs --native-gpu --resume 4093-9360.ngz --history 240 --ticks 180 --repeats 3 --diet exclusive > six.jsonl
```

The header records ancestry and intake through enrollment. For each subsequent line, compare `target.thrustDraws` and `target.positiveThrust` with `impulses`. The first two count samples for jet and swimmer effort across the entire observation window. A held command is not another sample. The last counts direct strokes applied to the animal. A direction sample alone never counts as a stroke. `target.caught` follows the specific particle identified at enrollment.

All six instrumented ordinary continuations agreed with the unobserved world at tick 9,780. The [digest](../scripts/replay-world.mjs) was `c0053a81b6e092c32dd2f464410454efabbad7ea9b3741565cc838dcd5094a73`. The three diet screens also agreed on the world state after the first input in each world. After adding the command counters we repeated #1500's ordinary run and all seven branches at the original exploration key. All eight ending digests matched their earlier counterparts.

To watch both meals, open the following recording and follow **1500**. Pause at 9,604 and 9,770.

```sh
node scripts/audit-surfaces.mjs --native-gpu --resume 4093-9360.ngz --ticks 240 --save meals-start.ngz
node scripts/audit-surfaces.mjs --native-gpu --resume meals-start.ngz --ticks 180 --record meals.ngv --record-every 2
```
