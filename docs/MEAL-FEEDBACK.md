# Which mouth fed?

In Archipelago 8123, mouth 14 on #690 took in 41.55 units at tick 2,432. On the next tick the animal fired jet 12 almost straight down, pushing itself up. Give the very same signal to mouth 11 for one decision and the jet points almost straight up.

![The actual and alternate commands for jet 12, with the meal and decision one tick apart](images/meal-feedback.jpg)

**Find an organism → Feeding → Intake changed a command** looks back 180 ticks. In **Organism → Intake signal**, the left dial shows what the animal asked a motor to do. The right dial shows the strongest difference on that decision if we move the signal to the preceding organ of the same kind in cell order, wrapping around. With just one mouth or fang of its kind, we silence that input. Only the actual command goes into the live world.

A reading must come from a single feeding cell that gained energy. The comparison holds the brain, memory, other inputs and random draw fixed. It uses newly sampled commands, skipping motors on cooldown. It measures the distance between two vectors whose lengths are requested effort from 0 to 1. A difference of at least 0.05 qualifies for the finder. Cell numbers refer to the time of the decision. Tissue can grow or disappear afterward.

## What an animal learns from a bite

At tick 2,437 in the same world, fang 7 on #372 hit a light collector on #294. The [contact solver](FANG-LOADS.md) measured a rounded tip 1.674 units wide closing at 0.127 units per tick with 0.325 units per tick of sideways slip. Stopping the approach dissipated 0.00205 units of mechanical work. Clearing the remaining coating required 0.00347. With friction the total was 0.00579, enough for the bite to take **29.90 energy**. Without friction, 3.77% of a full layer would have remained. The displayed 96.26 is the sum of multiple bites.

![Animal 372 striking animal 294. The diagram shows the rounded projection and the two measured work contributions.](images/bite-372.jpg)

We read the input vectors just before the two actual decisions on tick 2,438. The inspection left the complete world digest unchanged through tick 2,640.

| Input | Attacker, fang 7 | Defender, cell 2 |
| --- | ---: | ---: |
| Local touch | 1 | 1 |
| Local contact pressure | 0.130 | 0.105 |
| Animal's energy change, scaled | +0.963 | −0.999 |
| Local intake | 0.968 | No feeding organ |

The brains receive no attack label, tip diameter, friction breakdown or opponent ID. **Recent bites** provides those measurements and identities to the observer. In this recording each cell has a single coating amount. [Rules 125](LOCAL-COATING.md) introduced wear at specific points on the rim and [rules 126](TOUCH-DIRECTION.md) added direction to the pressure signal. A core contact has no projecting tip. Its arrow measures relative sideways motion of the cell centers and the solver applies no friction there.

## What changed in rules 116

The simulation already separated touch from changes in whole-body energy. Either a full mouth or an unsuccessful bite can register touch with no meal. A controller could also spend more on movement than it just ate. Now a feeding cell reports the sum of energy actually taken through that cell on the previous tick. Mouths can take plankton and remains, fangs can take living reserves, and either can take compatible seeds. The input gives no category, identity or direction. The [response curve](../sim-server/public/full-sim/js/classes/uptake.mjs) is amount divided by one plus amount. One unit gives half response, so large meals are hard to tell apart.

The reading lasts one step. A brain that skips a sample can miss it. The new channel uses the otherwise silent eye proximity slot of a mouth or fang. Its distinct name follows the tissue through growth, learning and inheritance. Founder connections start at zero. The recurrent network can learn these weights, and animals with the contact memory gene can also learn from changes in intake. No extra reward or motor instruction is attached. The normal cost of expressed memory applies.

Saves retain a pending reading. Dormant seeds, pollen and unbuilt tissues cannot carry a parent's last meal as a new sensation. Older worlds retain their original rules. Exact feeding amounts are in the selected animal's detail. The finder adds one bit per animal in a frame with history.

## Did the jet really push?

We [replayed one decision](../scripts/replay-uptake.mjs) in three complete worlds. All continued to learn normally. Only #690's incoming meal signal at tick 2,433 differed. The impulse columns give jet 12's contribution to velocity in world units per second before drag and collisions. Positive y points down. Intake is subsequent gross food from ticks 2,433–2,640, including any seeds and living prey.

| Reading | Angle from original | Push x | Push y | Intake | Final reserve |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mouth 14 | 0° | −0.043 | −1.026 | 375.86 | 1,748.44 |
| Mouth 11 | 179.55° | +0.050 | +1.022 | 420.34 | 1,783.89 |
| Silenced | 130.43° | −0.805 | +0.746 | 336.49 | 906.55 |

There is evidence of **lifetime learning** in this animal. It was generation zero and had undergone 243 updates. In a separate preview we kept its real sensory input, running memory and current weights elsewhere. Restoring only the direct connections from intake history to their birth values turned the jet command by 99.74°. Restoring only the intake weights of the recurrent core turned it by 0.06°. The strongest response in the sample was selected after observing it. The displaced signal led to more subsequent intake in this replay. This example cannot establish a useful foraging strategy.

## How common was the effect?

Three native WebGPU 8× Archipelagos ran with 704 initial animals each. We [checked every positive feeding sample](../scripts/audit-uptake.mjs) at ticks 2,401–2,640. There were 546 positive cell readings across 542 decisions, plus 798 touches on feeding organs without intake. An unchanged preview matched the controller's raw outputs at every tested decision.

| Seed | Mouth readings | Fang readings | Changes ≥0.05 / fresh decisions with signal silenced | Changes ≥0.05 / fresh decisions with signals rotated |
| --- | ---: | ---: | ---: | ---: |
| 4093 | 81 | 17 | 0 / 78 | 0 / 65 |
| 6101 | 195 | 97 | 0 / 201 | 0 / 147 |
| 8123 | 96 | 62 | 11 / 99 | 14 / 81 |

Rotation preserves all values within each organ kind, even for simultaneous meals. We exclude unchanged permutations. All the large effects came from one seed.

Before observing this interval we enrolled 33 animals with a particle eye, mobile mouth, propulsion, active controller and more than half of lifetime income from loose food. Eleven had eaten exclusively loose food. For each animal we repeated the complete interval three times, altering only that animal on applicable ticks. Eighteen experienced a silenced input and fifteen experienced a changed permutation.

| Condition | Changed samples | Loose food | Motor cost | Deaths |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 0 | 2,552.98 | 176.42 | 3 |
| Silenced | 128 | 2,546.04 | 176.61 | 3 |
| Rotated | 121 | 2,552.98 | 177.18 | 3 |

The ordinary runs gained 6.94 more than the silenced runs. Animal #733 alone gained 6.99 more and took three particles in either case. The totals give no reliable evidence of improved food seeking. The [separate test with #749](DIRECTIONAL-EYES.md#how-much-did-animal-749-eat) shows why following a single particle can also mislead.

The [follow-up on #733](FOOD-STOCK.md#why-change-the-food) traces most of the difference to one particle crossing a nutrient boundary just before capture.

## Longer runs and cost

At tick 9,600 the populations in seeds 4093, 6101 and 8123 were 414, 587 and 423, versus 327, 537 and 525 under rules 115. From ticks 2,401–9,600 the new runs had 1,992 direct births and 488 sprouts including 68 in another region. Of 2,167 births with 600 ticks of follow-up, 2,014 survived to that age. Loose food and prey income both rose in 4093 and fell in the other two worlds. These diverging populations are ecological observations. They do not isolate any one neural effect.

In eight alternating runs of seed 4093 with food and recoil histories active, 60 warm-up ticks and 240 timed steps each, the pooled cost went from 2.190 to 2.204 microseconds per living cell-step. Throughput was 75.67 and 75.19 ticks per second. This small difference on one machine includes native water readback and excludes rendering. Repetitions of each version ended with identical digests. Three fresh rules 116 saves at tick 2,400 matched the original files byte for byte, as did the three archived rules 115 eye audits.

## Reproduction

Use a native GPU setup with the same solver for all branches. The film begins at tick 2,400. Inspect #690 in sample 34, then #372 or #294 in sample 38. The digest below is from the measured machine. Repeat the surface, uptake and continuation runs with 4093 and 6101 for the other seeds, omitting the 8123 digest and individual selection.

```sh
node scripts/audit-surfaces.mjs --rules 116 --seed 8123 --scale 8 --native-gpu --ticks 2400 --save shelf.ngz
node scripts/audit-surfaces.mjs --resume shelf.ngz --native-gpu --ticks 38 --record meals.ngv --record-every 1
node scripts/audit-uptake.mjs --resume shelf.ngz --native-gpu --ticks 240 --follow > meals.jsonl
node scripts/replay-uptake.mjs --resume shelf.ngz --native-gpu --ticks 240 --id 690 --tick 2433 --expect 58be78b678d19b51ad5b2b7bd0647720a1666c94e475f0b7d61c0abac7c6a706
node scripts/audit-surfaces.mjs --resume shelf.ngz --native-gpu --ticks 7200 --every 1200
```
