# Can an animal pull another into a bite?

**Yes in an isolated mechanical test. The open worlds show feeding while attached, with mixed evidence that animals benefit from pulling.** The strongest example of simultaneous feeding through opposing fangs involved an animal biting its own parent. None of the controls establishes that selection favored a jaw.

![In Tidelands at tick 5521, the red fang on the left animal bites the turquoise swimmer held by its foot](grip-bite-220.jpg)

Seed 17, tick 5,521. The gold label marks #220. Its first cell, a foot, has held swimmer 10 on #351 since tick 5,347. Fang 8 just took 56.37 energy from that same swimmer. Both animals are descendants of #78.

## What a mutation can change

New worlds use rules 200. Existing saves retain their original mechanics. Each site carries four independently mutable numbers, even when it has no fang. The gains are shared within a repeated organ instruction. A reflected copy reverses the angular gains. Independent sites can diverge.

* Reach scales the fully supported outer radius of a feeding fang from 0.7 to 2 times the previous length. Width still comes from a separate gene. Travel costs local energy. Long teeth put more leverage on the socket. Thorns remain rigid.
* A linkage translates the existing extension command into a turn about the inherited resting angle. Genetic rhythms and neural actions can both drive it. A separate signed gain turns the socket in response to local touch. Total displacement is limited to 1.2 radians either way. A longer extended fang takes more time and energy to turn through the same angle.
* A cell can increase or suppress tension on its adjoining muscle springs when touched. Both ends contribute. Neither the command nor the grip itself teleports the partner. Movement requires local reserves, tension, spring forces and a bond that survives pulling. Either animal can respond. Resting contact, loaded tissue and a slack grip feel different. A socket can also sense a weaker touch through one intact joint.
* A moving tip contributes to the closing speed at the actual point of contact. The load is limited by available energy and support. The solver still tests the final pose and can miss a target swept past within a tick. Filter webs retain their passive cutting model.

No part of this controller reads the identity, relative position or nutritional value of a potential victim. The existing sensory and kin responses still operate. There is no new hunting state or reward. The linkage shares the extension command, so voluntary turning and extension are coupled. Touch can reinforce or oppose that movement.

In **Organism → Fang mechanics**, compare the gold tip with the dashed resting direction. **Find an organism → Fangs facing each other** follows the moving tips. Facing is a geometric observation and can occur without a bite.

## How often did an attachment coincide with feeding?

Chrome, WebGPU, parallel flow and two drift workers, adaptive rhythms, 4× Tidelands, 176 starting organisms per world. The observation window totaled 90,000 ticks under rules 200. No restocking, steering or imposed encounters. The last three rows repeat the first three seeds with their earlier mechanics.

| Rules | Seed | Ticks | Grips by fang bearers | Fed during grip | Holder → partner pairs that fed | Switchable grips that fed | Two opposing fangs paid on same tick |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 200 | 1321 | 12,000 | 436 | 33 | 25 | 4 | 0 |
| 200 | 41 | 12,000 | 110 | 2 | 2 | 0 | 0 |
| 200 | 502223776 | 12,000 | 64 | 2 | 2 | 0 | 0 |
| 200 | 17 | 18,000 | 467 | 17 | 14 | 1 | 9 |
| 200 | 77 | 18,000 | 44 | 6 | 5 | 0 | 0 |
| 200 | 3107 | 18,000 | 63 | 0 | 0 | 0 | 0 |
| 199 | 1321 | 12,000 | 647 | 86 | 48 | 2 | 37 |
| 199 | 41 | 12,000 | 23 | 3 | 2 | 1 | 0 |
| 199 | 502223776 | 12,000 | 86 | 6 | 5 | 1 | 0 |

The holder is the side that made the stronger adhesion offer. A grip enters the count when its holder has a living feeding fang, even a retracted one. Positive transfers from the same partner count only on later ticks with the same bond still intact. This includes feeding through an existing wound. Several simultaneous bonds can qualify for a single meal. Each withdrawal counts once in the energy ledger. A switchable site requires a closed latch. Other adhesive sites can stick passively. The last column counts pairs of distinct feeding fangs more than 120° apart drawing from one animal on the same tick, whether attached or free.

Across the new worlds 60 of 1,184 bonds qualified, involving 48 directed pairs. Fifteen of those bonds had some positive work on a muscle attached to the gripping cell before or during a payment. Five had a switchable gripper. These counts are screening measures. They say little about the direction of the impulse or whether the food was already in reach.

**The matched seeds gave no evidence of a general increase.** With the earlier rules 95 of 756 bonds qualified, compared with 37 of 610 in the same three seeds with the new rules. One world dominates the difference. Three seeds cannot isolate selection, differing population sizes or the effect of early chance events. Opposing fangs already occurred under the earlier rules.

## What changed the outcome?

In a mechanical test, a stationary supported fang and a cell started 3.35 units apart. The maximum separation at contact was 3.2. A contracting arm pulled the other cell into range through a real clasp. A slack arm and a contracting arm with an open gripper both failed. The test uses actual point integration, tension, clasp impulses, fang contact and energy accounting. The placement and fixed support are deliberate controls.

In open worlds, each replay began from the same complete pre-contact save. All treatments included the opening contact. Changes started immediately afterward and affected the living holder or pair, leaving the inherited plan alone. Only the first row ran unmodified. Late outcomes can include changes in neighbors, expenditure and the other animal's behavior.

| Seed 17, #220 holding #351 | First payment | Total from #351 through tick 5,780 |
| --- | ---: | ---: |
| Recorded world | 5,521 | 150.85 |
| Release the pair and prevent reattachment | 5,527 | 144.18 |
| Silence the foot's touch gain | 5,621 | 93.46 |
| Remove active tension on all six muscles at the foot | 5,641 | 88.45 |
| Fix the fangs at their resting angles | 5,741 | 84.57 |
| Reset reach to the old length | 5,742 | 34.02 |

The foot was adhesive, with no motorized latch. Its touch gain was negative. During the grip a muscle shortened by as much as 1.89 units. The held swimmer moved 4.75 units closer to the biting socket relative to its position at attachment. The small delay after releasing the pair makes simple hauling a weak explanation. The local response also affects how the whole animal moves.

The five-fang plan of #78 had expanded to six in #179. Its child #220 passed a six-fang plan to #255. The same controls on #255 against #276 gave 62.25 energy unmodified and 163.23 with sockets fixed. The family did not always benefit from turning.

Other examples show why timing and costs matter.

* In seed 41, #345 took 194.25 from sibling #360. Preventing continued attachment cut that to zero. The gripping site had no adjoining muscle.
* In seed 502223776, #544 was already feeding when a new grip formed with #547. It took 59.25 through fangs against 1.1 with the pair released. The recording also shows 39.08 flowing back through the grips by tick 11,755. These are gross flows, before other costs.
* In seed 77, #396 drew 313.77 from its child #434 while losing 423.70 to the child's fangs in the same window. Drawing more energy from a partner need not mean gaining overall.

## Did two fangs close around a victim?

In seed 17, generation-nine #1465 fed from two different cells of parent #1308 on the same tick twelve times during ticks 17,611–17,750. On nine ticks the axes differed by more than 120° and both pointed toward the opposite socket. The first such frame was tick 17,666. There was no animal grip in that frame. The two cells struck belonged to different parts of the parent's body.

| #1465 replay | Ticks with two paid inward-facing tips | Gross energy from parent |
| --- | ---: | ---: |
| Recorded world | 9 | 111.47 |
| Restore #78's touch turn of −1.08569 radians in place of −1.2 | 8 | 111.42 |
| Disable touch turning | 0 | 86.78 |
| Fix both angles and all other sockets at rest | 14 | 98.35 |
| Reset reach | 0 | 96.89 |

The angle test catches simultaneous use of two tips. It cannot establish a coordinated closing stroke. The stationary setting produced more qualifying ticks, and the inherited change in turning strength had very little effect on gross income here. Test whether descendants have a repeatable advantage against unrelated moving animals, while measuring the grip impulse along the approach to the fang, the energy cost, self-injury and offspring.

## Runtime and verification

In four fresh headless 4× Tidelands launches on Apple M5 Max, seed 1321, the order was 199, 200, 200, 199. After a 300-tick warm-up, 900 steps with parallel flow and two drift workers, awaiting WebGPU completion each tick, ran at 132.4, 129.1, 130.6 and 131.9 ticks/s. The two rule sets averaged about 300,300 and 295,200 cell updates/s. This short comparison includes differences in the evolving worlds and excludes rendering. It does not predict the speed of an old, dense population.

The full Node suite passed 4,442 tests with 46 skipped. A later focused run passed 49, including the additional arm reflection test. In an independent 4× check, serial and worker paths agreed on contact readings and the restored archive at ticks 36, 37, 47 and 421. The live and recorded tip checks agreed within 0.0002 world units.

## Reproduce the observations

Use a fresh output directory and the project's Chrome recording dependencies. The command below preserves a compressed save every 3,000 ticks. Each replay writes its own private pre-contact save and a directory of sampled poses and payments. Playback uses the same WebGPU world. The movie includes every tick through 5,633. The longer control interval continues through 5,780.

```sh
JAW_SAVES=1 node scripts/survey-jaw-grips.mjs artifacts/grips17 17 18000
node scripts/replay-jaw-grip.mjs artifacts/grips17 17 5347 5780 220 351 3000
JAW_PAIR=1 JAW_ANCESTRAL_TURN=-1.0856934908777476 node scripts/replay-jaw-grip.mjs artifacts/grips17 17 17611 17750 1465 1308 15000
node scripts/report-jaw-grips.mjs artifacts/grips17
node scripts/record-basin.mjs --resume artifacts/grips17/5346.ngz --camera follow --follow 220 --partner 351 --bites --span 82 --width 1280 --height 960 --seconds 12 --fps 24 --ticks-per-frame 1 --out artifacts/encounter.mp4
node --test node-harness/tests/{jawGenes,jawDrive,fangReach,tactileDrive,articulatedFangView,duplicateArm}.test.mjs
```

Verify the baseline before interpreting an intervention. The report compares recorded payments, including cell identity, to the original survey. #220 and #1465 matched exactly. The restored #255 encounter retained the same number of payments but totaled 62.25 versus 61.88 in the survey. The #255 comparison uses the restored branch. One attempt to recover a seed 1321 encounter from the beginning produced a different partner ID and was excluded. Retain the actual save when studying long runs.
