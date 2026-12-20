# Can a change in posture change a decision?

At tick 2,602 in Archipelago seed 4093, eye 4 on #541 saw a food particle 17 units away. Mouth 7 was still 39.4 units from it. The swimmer fired at nearly full effort. **Muting the recent change in target position turned that command by 120°.** The mint arrow shows the actual request. The coral arrow at the swimmer shows the push the body received.

![A seven-cell animal with an eye and mouth at opposite ends. The swimmer points down and right in body coordinates. The muted command points up and right.](images/position-memory.jpg)

How much of that response had the animal learned recently? A second comparison kept the eyes, sensory history, recurrent state and random draw intact. We restored only the direct connections from target position to the strengths they had 202 ticks earlier. The commands differed by **90.50°**. This animal had one eye, no mixed links and no inherited changes to these weights. We chose the frame for its large turn. Of its 80 fresh thrust decisions with a visible target during the study, 16 changed by at least 5% of full thrust in the earlier-weight comparison.

## What the animal can inherit

[Rules 113](BODY-MAP.md) already gave the recurrent controller the positions of its cells and a projection of what each eye saw. On three 8× saves, none of the 437 eyes on animals with brains and motors had a route from the projected position into [sensory history](SENSORY-HISTORY.md). Removing the projected positions never moved a fresh thrust command by 5% in 31,691 decisions with a target in view.

Rules 114 add two independent options to the inherited sensory connections.

* **Posture** follows the forward and lateral position of each tissue in the animal's own frame.
* **Target position** follows the sensory projection from each eye. It includes signal strength. Dimming, disappearance or a different object coming into view can all change the reading.

In rules 114 the first controller sampled one of eight sensory families or none. [Rules 139](SENSORY-FAMILIES.md) let nine families vary independently. A mutation can toggle any one family, so combinations can accumulate. New direct weights start at zero. The existing learning rule can change them and a descendant can receive a fraction of matching changes. Position belongs to a particular tissue. The projection also depends on eye type. Mixed connections can wait for a later growth stage to supply their missing inputs. More connections increase maintenance. No food direction, approach reward, tracking identity or preferred effector was added to the living simulation.

## Reading the comparisons

In a new world open **Find an organism → Learning**. Choose **Target position changed thrust** or **Posture changed thrust**. Pause and open **Organism → Body map**. Only fresh jet and swimmer samples count. A motor can keep pushing water between samples.

* **Actual** and **Muted** use the same neural state and random draw. Muted removes the selected family's response after adaptation and normalization and recomputes the mixed signals. Other direct readings stay fixed. The eye comparison covers all eyes, including those outside the diagram's highlighted sighting.
* Each comparison shows the motor with the greatest change in requested thrust. The threshold is a vector difference of 0.05 on a scale where full effort has length one. Opposite full commands differ by two. A resting motor has no bearing. Jets push opposite their exhaust.
* **Motor recoil** measures physical impulses, including held commands. The body can turn even if two pushes nearly cancel. For example, at tick 2,465 in seed 6101, muting posture changed jet 4 on #568 by 172°. The actual combined push was just 0.20 units/s.

The earlier-weight experiment leaves all mixed terms in place and restores only direct coefficients for the selected family. It requires the same controller, circuit and wiring throughout. The separate raw-input comparison zeros the coordinates before the neural pass. The latter can simulate disappearance and affect more than one pathway.

| Three 8× runs, ticks 2,401–2,640 | Target position | Posture |
|---|---:|---:|
| Fresh decisions in the raw-input comparison | 30,635 | 50,303 |
| Changed by at least 0.05 with that input zeroed | 1,432 | 4,621 |
| Decisions with the corresponding stable history connections | 2,047 | 6,080 |
| Changed by at least 0.05 with earlier direct weights | 613 | 2,136 |

The eye counts require a target in view. Each body contributes at most one decision per family per tick. The three populations diverged from rules 113. These measurements describe command sensitivity within each scene. They do not measure fitness.

## Can learning use the positions?

The [detached controller test](../node-harness/mapLearning.mjs) rewards the lateral component of a swimmer command toward the side of the target relative to the mouth. This artificial reward exists only in the test. No food, propulsion or fluid dynamics are simulated there. A second cell moves opposite the mouth to keep the centroid fixed, so sensing either tissue can solve the posture task.

We trained 64 matched controllers for 1,200 choices each. Each held-out comparison used 128 pairs of scenes with new orientations and stronger flow distractions. Both members start with the same neural memory and exploration draw. A positive score means the command changed in the rewarded direction. The older optical signals remained available in both conditions. The second condition enables both new pathways alongside sight, a combination available through mutation.

| Mean signed command | Sight | Sight, target position and posture |
|---|---:|---:|
| Move the mouth and its opposite cell | 0.001 | 0.272 |
| Move the target | 0.288 | 0.255 |
| Reverse which is farther to the same side | 0.020 | 0.058 |
| Mean of the first two tasks | 0.144 | 0.263 |
| Same mean with feedback delayed five ticks | 0.036 | 0.097 |
| Same mean with shuffled training feedback | −0.007 | −0.011 |

56 of 64 improved on the two-task mean, a paired change of +0.119 with standard error 0.014. Muting the trained direct posture weights reduced the posture score to 0.001. The target-only difference was −0.034 with standard error 0.023. There is no clear gain on that task. Rapid posture fluctuations deserve more investigation. A coherent rotation of 0.001 radians moved 1,046 of 6,647 posture-enabled commands by at least 0.05. Moving the readings 1% toward the previous tick did so in zero of 6,612 eligible comparisons.

## Did they catch the object they saw?

The three 8× worlds started with 704 animals each. At tick 2,400 they held 83, 118 and 103. We screened before seeing the outcomes. The [first-sighting protocol](ONSET.md) enrolled 28 animals that had obtained a majority of their energy intake from loose particles, including 12 that had obtained all of it that way. They needed a mouth, a particle eye, a living jet or swimmer, stable wiring and a learning update. Four caught the tracked particle in the ordinary continuation. Only #541 carried target-position memory. None carried posture memory.

For each animal we branched just before the first sighting and simulated the complete world for 180 ticks under three matched sets of motor draws. Counts are trial outcomes, with repeated observations of the same animals.

| Frozen controller and intervention | Caught that particle / 84 | Ate any loose food / 84 | Total loose food energy |
|---|---:|---:|---:|
| Weights at the sighting | 14 | 58 | 6,696 |
| Weights from tick 2,400 | 14 | 56 | 6,076 |
| Later weights, scrambled particle bearings | 14 | 58 | 6,565 |
| Later weights, blank particle vision | 14 | 58 | 6,719 |
| Later weights, no jet or swimmer recoil | 14 | 49 | 5,404 |

Every catch with the later weights also occurred on the same draw with blank particle vision and with recoil suppressed. Catch times could change. Two animals in seed 6101, #87 and #102, accounted for more than the entire net energy difference between earlier and later weights. They retained nearly all their extra intake with blank particle vision. Movement can change which particles a mouth encounters without any demonstrated pursuit.

A separate screen across **all diets** enrolled the same #541 and seven additional animals carrying posture memory. None of the seven took the tracked particle in the ordinary continuation or any branch. They did eat other food on 14 of 21 accurate later-policy trials. One animal with target memory is insufficient to estimate its ecological value.

In the unmodified runs 34 of 35 animals could still see the original particle at their first fresh thrust choice. #541 was the exception. At tick 2,649 a new particle appeared while the swimmer was holding an earlier command. At tick 2,650 the eye saw a nearer one. This later encounter involved different food from the illustration. A useful next experiment is to track switches between nearby objects, holding scene and movement fixed, before changing the optics or the reward.

## Reproduce

Use the [native runner](HEADLESS.md). Repeat the world steps for seeds 4093, 6101 and 8123. Replace the watched ID with 568 and 614 respectively. The optional watch output reports world angles in radians. For a jet, add half a turn for the direction of thrust.

```sh
node scripts/audit-surfaces.mjs --rules 114 --seed 4093 --scale 8 --native-gpu --ticks 2400 --save 4093.ngz
node scripts/audit-body-map.mjs --resume 4093.ngz --native-gpu --ticks 240
node scripts/audit-body-map.mjs --resume 4093.ngz --native-gpu --ticks 240 --earlier-links --watch 541
node scripts/audit-onset.mjs --resume 4093.ngz --native-gpu --out first-4093 --film
node scripts/summarize-acquisition.mjs first-4093/*.jsonl
node scripts/audit-onset.mjs --resume 4093.ngz --native-gpu --diet any --memory image --screen
node scripts/audit-onset.mjs --resume 4093.ngz --native-gpu --diet any --memory pose --screen
node node-harness/mapLearning.mjs --rules 113 --start 500 --seeds 64 --ticks 1200 --held 128 --rays --json
node node-harness/mapLearning.mjs --rules 114 --start 500 --seeds 64 --ticks 1200 --held 128 --rays --json
```

Replace `--screen` with `--out` and an unused directory to run all qualifying animals. Use `--delay 5` for delayed feedback. For the illustrated frame, resume the tick 2,400 save with `scripts/audit-surfaces.mjs` and pass `--native-gpu --ticks 202 --record example.ngv --record-every 1`. Open the last sample and select 541.

All three earlier-link audits and three 41-frame recordings reproduced the full world digests at tick 2,640. The three older rules 113 saves reproduced their archived decision totals and digests. An alternating 114, 113, 113, 114 timing run in seed 4093 used 60 warmup and 240 timed ticks with both observation histories active. Rules 114 ran at 77.3 and 76.1 ticks/s versus 78.3 and 77.0 under rules 113. These short runs include slightly different populations and exclude the browser display.
