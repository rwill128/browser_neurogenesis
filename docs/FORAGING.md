# Are these animals steering toward food?

**Learning changed how much one animal ate. The benefit survived unreliable directions.** In an 8× Archipelago, #1822 used its motors more often and collected more plankton with its acquired neural weights than with the weights it received at birth. Accurate bearings did not consistently help it. Elsewhere in the same family, interfering with food bearings often reduced intake. This leaves several possibilities open, including movement that sweeps more water, an inherited response, short episodes of pursuit and changes in the room available to store a meal.

This study follows [three generations and their descendants](LEARNING-REPLAY.md) in one ordinary ocean under rules 103, seed 1321. Every continuation runs the full world, including the other animals, drifting food and the native WebGPU fluid solver. No change to reward, motor output, food availability or feeding rules ships with the experiment. Interventions run in a separate process.

## Did they see the food before touching it?

At ticks 9,600 and 19,200, enroll every living animal with prior eating, zero lifetime photosynthetic earnings, a particle eye, a mouth, a mobile jet or swimmer and a working recurrent controller. All ten had zero recorded predation and seed intake on entry. One additional animal with zero photosynthetic income, #3394, had eaten only seeds and lacked a mouth and eyes. Follow each enrolled individual for 1,200 ticks or until death, even when it earns nothing.

| Start | Subjects | Plankton seen | Plankton eaten | Seen before contact | Median lead to first intake | Positive bites |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 9,600 | 3 | 56 | 28 | 22 | 46.5 ticks | 67 |
| 19,200 | 7 | 134 | 55 | 42 | 68 ticks | 254 |

Count each animal and plankton pair once, even when two eyes see the object or the mouth takes many small bites. For example, #3358 took 216 bites from 17 plankton. Plankton here means loose particles other than detritus. Partially grazed particles count. Neither seeds nor prey contribute to these totals.

The [encounter audit](../scripts/audit-particle-encounters.mjs) matches a ray by the exact accepted bearing and range across the world joins, rejects ambiguous matches and tracks the live object to its first positive transfer. Both windows had zero unresolved readings. A sighting must precede the first observed contact by at least one tick. Earlier history outside the window is unknown. All 64 previously seen targets were outside mouth reach at first sight. In 52 of those cases the mouth accounted for more of the decrease in separation than the plankton did, averaging over both orders of moving the endpoints. Currents, flexing and collisions can all move a mouth.

## Did a particular meal require a sighting?

For each of the eight plankton from which #966 took energy during the first window, rewind to the tick before its earliest sighting in that window. Change only the neural reading for **that object** whenever it wins the optical search. Blanking gives the normal empty reading without promoting a second target. The object stays in the water. A separate control suppresses direct motor recoil from the beginning of that replay, retaining accurate vision. Each cell below gives the first tick of energy gain from that exact plankton. A dash means no gain by the end of that trial.

| Particle walkKey | Start | Steps | Normal | Hidden | Reversed | No direct thrust |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 7131083201787549 | 9754 | 60 | 9781 | 9780 | 9782 | 9772 |
| 4389398148615208 | 9717 | 146 | 9833 | 9770 | — | — |
| 656130409428258 | 9897 | 63 | 9930 | 9931 | 9933 | 9923 |
| 4590131591857540 | 9833 | 157 | 9960 | 9962 | — | — |
| 3651384341881364 | 9939 | 76 | 9985 | 9991 | — | — |
| 4473670177747206 | 9930 | 122 | 10022 | 10017 | 10017 | 9960 |
| 226799501466132 | 10070 | 54 | 10094 | 10094 | 10094 | 10094 |
| 4197920882294663 | 10325 | 78 | 10373 | 10373 | 10373 | 10373 |

Hiding one target at a time preserved all eight meals. Three came earlier, three later and two on the same tick. Reversing its bearing cost three meals within the observation windows. A misleading signal can have a different effect from silence. The first trial ran 33 ticks beyond its ordinary first bite. The remaining seven ran 30 ticks beyond it. This selection includes only ordinary successes. It cannot estimate how many additional or replacement meals an animal would get without sight.

## Was movement useful across all encounters?

Starting again at the two enrollment ticks, fork the world separately for each animal for 600 ticks. Keep learning active. Compare its ordinary trajectory with these interventions across the entire interval.

- **Reverse** rotates every visible loose-particle direction by 180 degrees during the neural reading.
- **Scramble** picks a fresh uniform rotation every 12 ticks and applies the same rotation to all its loose-particle eyes. Bearing and both projections change together. Detection, range, pigment and attenuation stay intact. Both rotations can create physically inconsistent input.
- **Blank** withholds the full visual reading of every loose particle. This additional test was chosen after the direction trials. All three interventions leave seed images, local chemistry, nutrient readings, touch and physical food contacts intact.
- **No direct thrust** removes the subject's direct jet and swimmer recoil while retaining its wakes, motor costs, muscle activity and all other forces. This artificial control breaks momentum balance. It isolates one force and cannot represent passive drift.

| Condition | Sum of plankton energy | Distinct animal–particle pairs | Animals earning more under normal sight and propulsion |
| --- | ---: | ---: | ---: |
| Normal | 2,433.09 | 43 | — |
| Reverse | 2,163.73 | 36 | 7 of 10 |
| Scramble | 1,628.92 | 24 | 8 of 10 |
| Blank | 2,465.06 | 40 | 6 of 10 |
| No direct thrust | 1,627.64 | 24 | 8 of 10 |

Scrambling cut total intake by 33%. Removing the loose-particle images entirely left total intake 1.3% higher than normal, even though six of ten animals did better with normal sight. For example, #3423 survived the full window on ordinary input but died with either scrambled or missing images. In contrast, #3403 gained 528 energy with blank readings and only 305 with ordinary input. A control that supplies misleading directions can exaggerate how much the animals need sight.

The first three were #966, #1354 and #1509. All three gained more with real directions than scrambled ones. Five of the seven later animals (#2816, #2868, #3151, #3358, #3403, #3423 and #3546) did too. But #966 ate more with reversed bearings, and #3546 earned zero from plankton in the ordinary window. Deaths count, including #1509 in all five versions. These totals sum individual tests. They are neither simultaneous world totals nor independent family samples. Favorable outcomes can reflect inherited wiring, previous learning or different opportunities along diverging paths.

## What did one animal learn during its own lifetime?

Recover #1822, a direct child of #1354, at tick 10,790 before its first decision. The actual starting weights include changes transmitted by its parent. Save the same individual at six later ages. Its twelve cells, controller and wiring were stable throughout that interval. Compare the acquired coefficients with the coefficients at birth in the **same experienced animal**. This preserves its body, reserve, initial recurrent activity, memory, previous commands and surroundings. It does not simulate an entire life without learning.

Hold both sets of coefficients fixed for 240 ticks. Continue the recurrent, local and temporal computations, exploration, feedback, physical actions and energy accounting. Repeat each condition with four matched motor noise streams per age, including the original stream. Only the subject receives a new exploration key. This gives 24 matched comparisons from **one** animal. The normal and scrambled comparisons were specified before the batch. Both blank conditions are a follow-up. All trials ran to their endpoints with the subject alive.

Mean plankton energy per 240 ticks. Each age starts from a separate unmodified save.

| Age | Acquired, normal | Acquired, scrambled | Acquired, blank | Birth, normal | Birth, scrambled | Birth, blank |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 600 | 388.83 | 406.01 | 367.75 | 187.16 | 258.88 | 203.72 |
| 1,200 | 406.06 | 424.77 | 386.78 | 379.95 | 359.45 | 394.81 |
| 1,800 | 440.86 | 434.94 | 444.89 | 327.87 | 353.33 | 327.43 |
| 2,400 | 554.52 | 591.73 | 584.27 | 201.34 | 136.47 | 73.65 |
| 3,000 | 53.98 | 51.32 | 53.45 | 41.06 | 40.26 | 31.88 |
| 3,600 | 50.72 | 52.68 | 37.83 | 48.67 | 36.02 | 46.88 |
| **Mean** | **315.83** | **326.91** | **312.49** | **197.68** | **197.40** | **179.73** |

The acquired weights yielded more energy than the birth weights in 17 of 24 comparisons with accurate vision, and also in 17 of 24 with all loose-particle images withheld. With acquired weights, #1822 gained an average of 3.34 less energy with blank images. It ate from seven different plankton on average with the images withheld, compared with 6.83 under normal sight. The subject could still use other inputs and its prior history.

With acquired weights, accurate directions beat scrambled directions in 11 of 24 comparisons. With birth weights the result was 12 of 24. The mean advantage of accurate directions changed from +0.27 to −11.08 energy, a difference of −11.36. The direction trials give no consistent evidence that learning improved visual aiming.

With normal sight, acquired weights increased mean applied recoil events from 162 to 357 and path length from 49.9 to 63.7 world units. The extra motor expense averaged 2.11 energy and gross plankton gain increased by 118.15. Mean final reserve went from 1,015 to 1,045 and the transfer to offspring from 78 to 160. Roughly half of the total intake difference came from the four trials at age 2,400. Both versions passed 468 energy to offspring in each of those four pairs. The last three starting reserves were already above 1,180 of 1,200. Reproduction opens space for another meal, so intake alone cannot separate encounter rate from storage room or establish a lifetime fitness benefit.

[Individual results](data/foraging-103.csv) include the 50 online comparisons and 144 fixed-weight continuations. Energy and path are rounded to six decimals. Empty death ticks mean the animal survived the window. The unmodified online runs used solely to check the six later saves are omitted. Resampling decisions from the same life does not produce 24 independent tests of evolution.

## Did the next stroke point toward food?

A separate exploratory measurement checks the immediate response before other events can change the trajectory. During #1822's first 1,200 ticks, select the visible plankton with the smallest gap to a free mouth among those clear of all cells. Require a fresh jet or swimmer decision. Repeat that decision with the same state and standardized motor noise, rotating only the selected image in every eye that saw it. Run the actual propulsion calculation on private buffers and compare its unmodified impulse and torque with the living subject. All 577 checks matched.

The [per-decision measurements](data/foraging-strokes-103.csv) project the net impulse onto the direction from mouth to plankton. For each row subtract the mean at 90, 180 and 270 degrees from the unrotated projection. A positive difference can also mean a weaker push away. The birth columns substitute the original coefficients on the same experienced state. These alternate strokes never feed back into the world.

| Ticks after admission | Decisions | Different targets | Mean difference with current weights | Mean difference with birth weights |
| --- | ---: | ---: | ---: | ---: |
| 1–600 | 311 | 12 | +0.111 | +0.004 |
| 601–1,200 | 266 | 20 | −0.037 | −0.032 |
| Entire interval | 577 | 31 | +0.043 | −0.012 |

One target spans both periods. The overall advantage was less than 1% of mean impulse magnitude (4.72). The early advantage is an interesting lead, but it reversed. These correlated observations cannot demonstrate sustained pursuit, capture or a benefit to descendants.

## Reproduce or try another animal

Use Node 24 and the [headless runner](HEADLESS.md) with the same solver as the input file. This run used native Dawn. Hardware and runtime differences can change the history. From the repository root on this checkpoint, make the two census saves.

```sh
node scripts/run-world.mjs --habitat archipelago --seed 1321 --scale 8 --native-gpu \
  --ticks 19200 --checkpoint-every 9600 --keep 0 --out ./coast --no-stdin
```

Use the reported files for `WORLD-9600.ngz` and `WORLD-19200.ngz`. Validate the ordinary continuation before interpreting identities.

```sh
node scripts/audit-particle-encounters.mjs --resume WORLD-9600.ngz --native-gpu \
  --id 966 --id 1354 --id 1509 --ticks 1200 \
  --expect ebc0b42638a43b736919ba60784f52f12fe82eea4986e5cdf542fa3723e728b3 > early.json
node scripts/audit-particle-encounters.mjs --resume WORLD-19200.ngz --native-gpu \
  --id 2816 --id 2868 --id 3151 --id 3358 --id 3403 --id 3423 --id 3546 --ticks 1200 \
  --expect 0b2f8630ba4697cab3ef7e252881d2632c5bce733a5bf07943a9ba76e4cd0f27 > late.json
node scripts/replay-particle.mjs --resume WORLD-9600.ngz --native-gpu \
  --id 966 --particle 4389398148615208 --start 9717 --ticks 146 \
  --record-dir ./encounter --every 10 > encounter.json
node scripts/replay-foraging.mjs --resume WORLD-9600.ngz --native-gpu \
  --id 966 --ticks 600 > online-966.jsonl
```

The [single-particle replay](../scripts/replay-particle.mjs) requires one live particle with the requested key at the start. It logs the selected body and particle every tick. Positions are post-step. The `seen` array records optical hits before blanking and integration. To inspect a larger area, open the six optional `.ngv` recordings one at a time in **Worlds → Open recording**. They cover the same time span. Each includes the first payment if it occurs, as well as regular samples and endpoints. Leave off both recording flags to skip the movies.

For #1822, advance the original 9,600 save another 1,190 ticks. Use that final file as `BIRTH.ngz`. Resume it for 3,600 additional ticks with `--checkpoint-every 600 --keep 0` to save all six ages. Repeat the last command at each age.

```sh
node scripts/run-world.mjs --resume WORLD-9600.ngz --native-gpu --out ./birth \
  --ticks 1190 --checkpoint-every 0 --no-stdin
node scripts/run-world.mjs --resume BIRTH.ngz --native-gpu --out ./ages \
  --ticks 3600 --checkpoint-every 600 --keep 0 --no-stdin
node scripts/replay-foraging.mjs --resume WORLD-11390.ngz --native-gpu \
  --birth BIRTH.ngz --id 1822 --ticks 240 --repeats 4 > age-600.jsonl
```

The [foraging comparison](../scripts/replay-foraging.mjs) first requires the unmodified admission trajectory to reproduce the entire later checkpoint and rejects a replaced controller or layout. It checks that each instrumented ordinary result matches its untouched counterpart, validates the keyed Gaussian draws and reconciles all loose-particle and seed energy against the animal's eating counter. Run one comparison at a time per Node process. The scripts temporarily instrument shared prototypes and restore them on exit.

Next, compare equally active movement with and without timely sensory feedback. Enroll unrelated families before seeing outcomes, including animals that never reach a second meal. Track unpaid contacts, spare storage, current-relative approach and intake before and after reproduction separately. A body that swims broadly enough to encounter more food can prosper without pursuing any one particle.
