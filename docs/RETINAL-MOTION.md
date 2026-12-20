# Can an animal use a moving image?

In Sheltered Bay 14, particle feeder #238 has one food eye. At tick 2,621 its jet 15 asked for 98% thrust. Muting the motion signals in sight memory gave almost the same strength and a direction **106° away**. This comparison holds the pose and random draw fixed. The angles describe what the jet asked for. The body has other motors, inertia and drag.

![Animal 238 with the two possible directions for jet 15 in the Body map panel](images/retina-response.jpg)

To find another example in a new world, open **Find an organism → Learning → Retinal motion changed thrust**. The filter finds a new command whose thrust vector changes by at least 5% of full thrust. Pause and look at **Organism → Body map**. Both arrows use the animal’s frame, with forward up. For a jet the arrow points opposite the exhaust. The same search works in a recording.

## What eye 16 reported

The particle was in 1.03% light. The eye produced a 5.58% signal, above its detection threshold. The image moved away and counterclockwise in the animal’s frame. The readings below are bounded signals, with the strongest change across all eyes displayed under **Vision**.

![The same tick with the optical gain, light and signed motion inputs on the right](images/retina-reading.jpg)

Under rules 124, each eye gets two additional inputs computed from its [last two optical readings](../sim-server/public/full-sim/js/classes/retinalMotion.mjs). The first measures approach. The second measures sideways motion, positive clockwise. A body turn can move the image of a stationary object. The eye can also switch targets. Neither an object identifier nor an external velocity reaches the controller.

The eye recovers the two relative positions from signal, attenuated distance and bearing. This keeps a brightness change alone from moving the image. For image displacement of length d, the two components are scaled by the weaker signal divided by √(0.5² + d²) and multiplied by exp(−(d / 4)⁴). The two length scales are modeling choices in world units. A blank reading or a newly expressed eye starts with zero change.

The recurrent brain can learn from these inputs. Animals with sight memory can also learn connections from their recent changes to the motors. The added channels and connections have maintenance costs. New founder connections start at zero. Growth preserves corresponding wiring by organ and target type. Reproduction, including pollen transfer, can carry a share of acquired weights. The donor’s last view stays with the donor. Older worlds retain their own rules.

## How often does a new particle look like motion?

We followed every particle eye at controller sampling time across three 8× Archipelagos from tick 2,400 through 3,000. We checked all 112,774 inputs against a fresh calculation from the optical readings. An observer separately tracked the real particles. It could identify both objects in 82,840 consecutive pairs of loose food sightings. Blank, seed and unknown pairs are outside this comparison.

| Two consecutive sightings | Pairs | Signal power retained after damping large jumps | Magnitude ≥ 0.05 before | Magnitude ≥ 0.05 after |
| --- | ---: | ---: | ---: | ---: |
| Same particle | 79,448 | 98.37% | 58,907 | 58,780 |
| Different particle | 3,392 | 11.82% | 1,498 | 187 |

Power sums both squared components over all pairs. The cutoff is for reporting only. Nearby substitutions still matter. In seed 5417 at tick 2,418, eye 5 of #752 switched particles and produced a clockwise reading of +0.715.

## Which changes affected a motor?

Each comparison repeats a fresh jet or swimmer command with the same random draws and scores the motor whose thrust vector changed most. The finder mutes the motion part of adapted sight memory across all eyes, recalculates mixed inputs and keeps the recurrent output intact. The two offline checks below ask different questions. Both include all eye types and require at least one nonzero motion reading.

| Seed | Mute raw motion before the brain, changed ≥ 5% | Restore direct motion weights from tick 2,400, changed ≥ 5% |
| --- | ---: | ---: |
| 9533 | 296 / 28,863 | 203 / 541 |
| 5417 | 2,703 / 26,229 | 1,368 / 3,725 |
| 7243 | 257 / 12,861 | 50 / 1,315 |

The second test requires a matching circuit and wiring throughout. It keeps the current inputs, recurrent weights and mixed connections. A change here shows that updates during this animal’s life altered the command. Whether the change helped it eat is a separate question.

## Would they have eaten anyway?

At tick 7,200 we took every stable resident with a recurrent controller and outputs, a food eye, a mobile mouth and a mobile jet or swimmer whose recorded lifetime intake came entirely from loose food. Thirteen qualified in seed 9533, one in 5417 and none in 7243. We kept all 14 in the totals, including three deaths. Only 11 experienced a nonzero change while seeing loose food, all in seed 9533.

We replayed 360 ticks of each full world. For each animal we also started two separate worlds at the same checkpoint, changing only that animal’s raw motion inputs on eyes currently seeing loose food. In one we set both components to zero, in the other we reversed both signs. We kept distance, bearing, learning, movement costs, currents and all other organisms active. The same keyed draws were used for corresponding decisions. Subsequent encounters could diverge.

| Signal | Particles eaten | Loose food energy | Motor cost | Alive at end |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 24 | 1,660.25 | 148.66 | 11 |
| Muted | 20 | 1,443.77 | 153.22 | 11 |
| Reversed | 26 | 1,690.62 | 161.91 | 11 |

Each particle counts once per animal if it paid energy, including food the animal never saw. Ordinary vision beat muting on count for three animals, lost for one and tied for ten. It beat reversal for one, lost for three and tied for ten. **#1033 accounted for 133.72 of the 216.48 extra energy over muting**, yet it ate five particles with reversed motion, four normally and one with motion muted.

This is weak evidence for successful pursuit. The next test should enroll before the outcome, follow the particular grain that triggered a response and repeat the same encounter with several sets of motor draws. The [earlier first-contact study](BEFORE-CONTACT.md) shows why it matters how much of the gap was closed by the food itself.

## Reproduction and cost

Use the [native WebGPU setup](../README.md). Repeat with 5417 and 7243 in fresh directories. All three restored reference runs agreed with uninterrupted simulation at tick 7,560. Both motor checks and the identity audit agreed with the reference at tick 3,000.

```sh
node scripts/audit-surfaces.mjs --rules 124 --scale 8 --seed 9533 --native-gpu --ticks 2400 --save early.ngz
node scripts/audit-retinal-motion.mjs --resume early.ngz --native-gpu --ticks 600
node scripts/audit-body-map.mjs --resume early.ngz --native-gpu --ticks 600
node scripts/audit-body-map.mjs --resume early.ngz --native-gpu --ticks 600 --earlier-links
node scripts/audit-surfaces.mjs --rules 124 --scale 8 --seed 9533 --native-gpu --ticks 7200 --save late.ngz
node scripts/replay-retina.mjs --resume late.ngz --native-gpu --ticks 360
```

In four interleaved 8× native WebGPU starts per version with seed 4093, food and recoil history active, we measured 240 ticks after 60 warm-up ticks. Median throughput was 64.12 ticks/s under rules 123 and 64.87 under rules 124. Median 95th-percentile tick times were 26.44 and 27.06 ms. The four digests agreed within each version. These short runs cover the opening population only. The two rulesets diverge, so small timing differences cannot isolate the cost of vision.

## Following exactly one particle

In the next comparison, a particle had to be new to the animal during observation. Any earlier sight, payment or unpaid touch disqualified that grain. We used a 240-tick history from tick 2,400 and a 241-tick enrollment window. Three particle-only animals in seed 9533 and five in seed 7243 qualified. None qualified in 5417. The original continuation of each 8× world matched its reference digest at tick 3,000.

We changed motion only when the same physical eye and controller saw the enrolled particle on consecutive ticks and retained its prior reading. First detections, switches, other particles and position signals remained intact. Each animal had three matched sets of motor draws. Each set covered continued learning with normal, muted and inverted retinal motion, plus frozen coefficients from first sight or tick 2,400, each with and without this motion signal. We followed each fork for 120 ticks. There were 168 full-world continuations and eight distinct enrollment events. The same world and relatives can contribute multiple events.

Only **#5 in seed 7243** caught its enrolled grain, and only on the original motor draw. At tick 2,668 the closest mouth was 13.395 units clear. At tick 2,735 another mouth took 32.32 energy in all three continuing-learning cases. The frozen versions all missed. The nearest completed-step gaps with weights from first sight were 0.595 units normally and 0.594 with motion muted. With weights from tick 2,400 they were 1.925 and 1.995. The other seven animals missed their chosen grains on all three draws, though some ate other food.

Continuing to update the policy affected one capture. Reversing or muting that grain’s motion changed no capture outcomes on these draws. Across the 24 matched comparisons, the ordinary and muted runs differed in closest pre-payment clearance by at most 0.053 units. Six runs per condition ended in the animal’s death. This experiment provides little evidence of pursuit using these particular motion channels.

Repeat with each rules 124 early save above. Add `--expect` and the digest from the corresponding tick 3,000 audit to check the unmodified continuation.

```sh
node scripts/first-sight.mjs --resume early.ngz --native-gpu --diet exclusive --retinal --history 240 --search 241 --ticks 120 --draws 3
```
