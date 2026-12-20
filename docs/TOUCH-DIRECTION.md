# Which side felt pressure?

**[Replay one decision by #1041](touch-1041.html)**. A light-collecting cell felt a small push. In the next tick the animal fired a jet, pushing itself left. We gave that cell the same pressure from the opposite side for just that decision. The jet pushed right. The pressure difference mattered much less when we restored a small set of connections to their values at development.

[![The organism view shows the pressure on chloroplast 5 and the exhaust of jet 2 in a recorded 8× Archipelago.](images/touch-1041.jpg)](touch-1041.html)

## What the animal can tell

[Fang width and friction](LOCAL-COATING.md#what-is-a-scrape) are properties of a physical encounter. An animal gets no message identifying a scrape, a puncture, a weak spot or an attacker. The fang can register feeding. Each cell can register contact and a measure of pressure. Net energy changes affect learning.

Starting in rules 126, cells other than eyes also sense **which way the contact came from**. A blow to the side of a leaf and a head-on collision with the same strength now give different inputs. This works for contact with rock, too. It does not identify the source.

* The [solver](../sim-server/public/full-sim/js/classes/pressureBearing.mjs) weights directions toward the contacting surfaces by the normal speed change at the tissue. A hit on a connecting strut distributes the load between its endpoints. A projecting fang and the cell it contacts see opposite directions. Tangential work supplies no direction of its own. Mere overlap or a resting touch can give a contact signal without an impact.
* The controller reads the two components along and across its body heading on the next sensory pass. Body impacts share the existing bounded pressure signal. A reef contributes its pressure toward the rock. When both contribute, their combined weight is scaled to the larger pressure. Equal opposite loads can cancel direction while leaving strong pressure.
* Non-eye cells use two previously silent visual channels. Eyes keep their visual signals and ordinary contact sensing. The new input connections start neutral in founders. The recurrent controller can learn from these values, and inherited contact memory can connect their history to individual outputs. Development follows tissue identities. Direct birth and pollen can both transmit some learned weights. The parent's current sensation is never copied into a child.
* In a new world, use **Find an organism → Learning → Touch direction changed thrust**. Open **Organism → Direction of touch**. The gold arc marks the side under pressure, the green outline the motor, both at decision time. The two dials show commands. A jet pushes opposite its exhaust. The reversed dial is a preview. Only the first command was applied. Older saves keep their own rules.

## What changed during a lifetime?

We chose the largest observed command difference in seed 9533. At tick 7,047, #1041 was a sixth-generation animal aged 1,311 ticks. It had undergone 131 core updates and 123 sensory history updates. Cell 5 reported 5.83% pressure. Jet 2 received an exhaust command at 358° in the ordinary run and 190° with the signal reversed.

Each [full replay](../scripts/replay-pressure-bearing.mjs) began with the same world at tick 7,046. The single decision used the same pose, pressure magnitude, other senses, hidden state and random draws. In the last two rows only, we temporarily restored the direct connections from cell 5's two pressure history inputs. Sixteen weights differed from the values received during development. Those earlier values can themselves include parental learning. All other connections kept their current values. Every branch continued with ordinary learning, fluid motion and other organisms through tick 7,200.

| One decision at 7,047 | Jet push x | Jet push y | Birth tick | Parent energy at 7,200 |
| --- | ---: | ---: | ---: | ---: |
| As felt | −2.482 | +0.078 | 7,150 | 322.87 |
| Direction reversed | +2.479 | +0.443 | 7,103 | 324.76 |
| Direction removed | +1.931 | −1.466 | — | 628.59 |
| Earlier connections, as felt | −0.042 | −2.374 | — | 628.48 |
| Earlier connections, reversed | −0.126 | −2.376 | 7,103 | 323.90 |

The angle between the first two pushes was **168.1°**. Between the last two it was **2.0°**. The animal's acquired connections accounted for much of the sensitivity of this particular command. A small first difference could still lead to a different birth time. A lower energy reading after reproduction includes the cost of provisioning an offspring. These short runs cannot establish a lifetime advantage.

**A fang example.** In the same world, #952 took 32.22 energy at fang 8. At tick 5,506 it sensed 14.1% pressure there. Reversing the direction changed jet 3's command by 31.38°. Restoring 12 direct weights reduced the difference to 0.046°. Over the next 120 ticks, ordinary and reversed runs earned 12.19 and 21.91 more energy from prey, respectively, and 63.37 and 54.28 from other food. They ended with almost identical reserves, 794.65 and 794.94. The observed response did not reliably secure more prey.

## How often did a command change?

Each 8× Archipelago started with 704 animals and native WebGPU flow. Every region ran for 7,200 ticks. From tick 3,001 onward the [observer](../scripts/audit-pressure-bearing.mjs) chose the strongest directional input before examining the action, reversed it in a separate evaluation and compared freshly sampled thrust vectors. Each observation counts the largest shift among those motors. The finder keeps a result for 180 ticks if the change is at least 0.05 in normalized thrust units. A full reversal at maximum thrust measures 2. This cutoff affects display and counting only.

| Seed | Comparisons | Shifts ≥ 0.05 | Animals with those shifts | Living at end | Births | Highest generation | Exclusive particle feeders alive |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 9533 | 109,559 | 2,226 | 31 | 413 | 551 | 9 | 38 |
| 5417 | 52,766 | 2,647 | 19 | 181 | 295 | 7 | 3 |
| 7243 | 73,761 | 199 | 18 | 350 | 565 | 10 | 1 |

Across the three worlds, 5,072 of 236,086 comparisons crossed the threshold (2.15%). An individual can contribute many observations. A shift measures sensitivity of a motor command. Other forces may cancel the push, and a movement may help or hurt. Exclusive feeders had positive lifetime particle intake and none from seeds, prey or light.

## Did the fang leave and return?

We revisited the [rules 125 openings](LOCAL-COATING.md#three-full-worlds) before attributing repeated feeding to steering. The [contact audit](../scripts/audit-return.mjs) follows the same material sectors of the same cell for up to 24 ticks. It starts a new history at the 3,000 tick save. It omits partial overlaps and repeats that cross the save boundary.

| Between opening and a later transfer to the original attacker | Transfers |
| --- | ---: |
| The fang selected that cell every tick | 8,392 |
| Selection broke, cell remained in reach | 269 |
| Cell left the posed tip's reach but stayed within maximum reach | 477 |
| Cell went beyond maximum reach | 39 |

**91.45%** of 9,177 repeat transfers followed uninterrupted selection. During those encounters pressure could drop to zero or the tip could touch a different patch of the same cell. Of the 785 transfers after interrupted selection, 325 were the first exact payment after a gap. The rest include repeated draws after contact resumed. Among 2,188 reused openings, 91 had a measured loss of reach before their first reuse. Two transfers went to a different animal at the same opening. Sharing a patch does not establish intentional targeting.

## Did feedback help the attacker?

A separate [rules 125 test](../scripts/replay-fang-feedback.mjs) enrolled 27 attackers with a recurrent controller and propulsion at their first loaded fang encounter during ticks 3,001–3,480. Only 12 initial contacts paid. For each animal we reran the next 120 ticks four ways. We muted only the named inputs at that same physical fang and excluded the opening tick from the totals. Learning, intake, shell costs and all other sensory channels continued.

| Input removed | Later contacts with same prey | Gross energy from that prey | Of which, original cell |
| --- | ---: | ---: | ---: |
| None | 937 | 775.70 | 613.51 |
| Touch and pressure | 972 | 861.90 | 612.52 |
| Intake | 962 | 864.68 | 613.48 |
| All three | 973 | 862.03 | 612.67 |

With ordinary touch, #749 in seed 9533 took 149.53 from #720 versus 93.81 without touch. Its extra income came from another cell. For #730 in seed 7243, the corresponding totals were 32.81 and 125.48. Median paired changes in contacts and gross energy were zero. Some encounters overlap and the totals include reciprocal opponents. There is **no general feeding advantage** here. This test predates the new directional signal.

## Does sensing the direction of a hit help?

Under rules 126, the [follow-up](../scripts/replay-bite-direction.mjs) enrolled the first loaded strike per propelled neural animal in each role between ticks 3,001 and 3,480. We selected on the load before counting any payment, whether or not the contact had already begun. We compared the next 120 ticks in the original world and a replay with only the contacted cell’s two directional inputs muted for one subject. Pressure strength, intake, contact mechanics, memory and learning continued normally. The intervention affects all sources of directional pressure at that cell during the window. Random motor draws were matched. The three ordinary simulations matched independent runs at tick 3,600.

| Subject | Enrolled | Exposed | Unchanged count on original cell | Gross energy taken through original fang from same prey, ordinary / muted |
| --- | ---: | ---: | ---: | ---: |
| Attacker | 34 | 34 | 32 | 843.290 / 831.795 |
| Defender | 33 | 27 | 31 | 822.731 / 823.621 |

The six unexposed defenders took hits on eyes. Their two channels carried visual information and were left alone. All six controls matched. Roles can overlap and the rows cannot be added together. Median paired changes in contact count and energy taken were zero for both roles. No defender's loss through the original fang changed by a full unit.

* In seed 9533, #767 hit #733 at tick 3,036. The same fang contacted the same cell on 35 later ticks. Muting the attacker gave 17 and muting the defender gave 13. Each version transferred about 25.04 energy.
* In seed 5417, #715 hit #739 at tick 3,208 for zero. Its next 120 ticks yielded 57.840 energy in 27 contacts with the original cell and 46.345 in 25 contacts with direction muted. We picked this case for having the largest gain. With three additional sets of paired motor draws, ordinary contact counts remained higher but both sides received zero every time.

An animal can react to the side of contact. These tests give little evidence that it reliably turns the response into food or protection. They do not show that an animal learned to recognize a particular attack.

## Reproduce

From the repository root, use the [native flow dependencies](../scripts/native-flow.mjs) and new output names. Repeat the survey and both earlier contact tests with 5417 and 7243. The two individual replays use 9533.

```sh
node scripts/audit-surfaces.mjs --rules 126 --scale 8 --seed 9533 --native-gpu --ticks 3000 --save touch.ngz
node scripts/replay-bite-direction.mjs --resume touch.ngz --native-gpu --search 480 --ticks 120
node scripts/audit-pressure-bearing.mjs --resume touch.ngz --native-gpu --ticks 4200
node scripts/replay-pressure-bearing.mjs --resume touch.ngz --native-gpu --id 1041 --tick 7047 --until 7200
node scripts/replay-pressure-bearing.mjs --resume touch.ngz --native-gpu --id 952 --tick 5506 --until 5626
node scripts/audit-surfaces.mjs --rules 125 --scale 8 --seed 9533 --native-gpu --ticks 3000 --save old.ngz > early.jsonl
node scripts/audit-surfaces.mjs --resume old.ngz --native-gpu --ticks 4200 > late.jsonl
node scripts/audit-return.mjs --seed 9533 --scale 8 --native-gpu --ticks 3000 --reference early.jsonl
node scripts/audit-return.mjs --resume old.ngz --native-gpu --ticks 4200 --reference late.jsonl
node scripts/replay-fang-feedback.mjs --resume old.ngz --native-gpu --search 480 --ticks 120
```

Uninterrupted rules 126 runs reproduced each saved digest at ticks 3,000 and 7,200. The direction observer reproduced all three final digests. The ordinary branches reproduced their respective untouched worlds. All six rules 125 contact windows matched their reference counts and digests.

For an early-world timing check, we ran two series of eight launches each, alternating the starting rule between series. Seed 4093, 8×, native flow, food and recoil histories, 60 warmup ticks and 240 timed ticks per launch. Across eight launches per rule, median throughput fell from 44.16 to 43.17 ticks/s. Median time per cell step rose from 3.596 to 3.679 µs. The median 95th percentile tick took 34.18 and 34.54 ms, respectively. The first launch of each series was unusually fast. The roughly 2% slowdown includes observation overhead and possible divergence of the ecosystems. It is a short local measurement.
