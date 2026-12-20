# Did #681 need to see its meal?

**A push from the swimmer helped. The animal still ate at the same tick when we hid all loose food from its eyes.** In seed 8123, #681 had already obtained 727.95 energy from loose particles and 397.42 from light. It had one mouth, a swimmer and an eye on different parts of its nine-cell body. Its network made 24 updates in the preceding 240 ticks.

![At tick 2688 the gold plankton reaches the green mouth in two replays. In the third replay, suppressing the push on the animal leaves the mouth higher on the map.](images/particle-681.jpg)

In the first two views the same particle paid 45.17 energy at tick 2,688. In the third it passed the body. The closest recorded gap between the two rims was 1.23 world units at tick 2,692. Suppressing recoil in that branch left the motor costs, discharge into the water, currents and other movement in place. Each world still responded to whatever happened next.

## Three sets of motor draws

These are short forks of one encounter. All start at tick 2,640. Each row uses the same sequence of random draws for corresponding decisions across its columns. Outcomes are the first tick at which the animal took energy from the selected particle, or a miss through tick 2,820.

| Draws | Later weights | Loose food hidden | Directions scrambled | Recoil removed | Earlier weights |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 2,688 | 2,688 | 2,688 | Miss | 2,685 |
| Second | 2,687 | 2,687 | 2,686 | Miss | 2,685 |
| Third | Miss | Miss | Miss | Miss | Miss |

The unchanged world with learning still active caught this particle at tick 2,687. In all five columns above, subsequent training writes to the focal animal were withheld. Only the last column restores the parameters from tick 2,400. Sensor history, recurrent memory and held commands at the fork are common to all columns. This tests a particular interval of training. A previous sighting could have influenced the common starting state.

## How we chose the sample

Three ordinary rules 112 Archipelagos at 8× started with 704 organisms each. The [enrollment procedure](../scripts/audit-acquisition.mjs) was fixed before looking at meal outcomes. At ticks 2,400 and 2,640, eligible animals had obtained more energy from plankton and remains than from sunlight, seeds and prey combined. They needed a recurrent controller with outputs, a particle eye, a mobile mouth and a mobile swimmer or jet. They had to keep their wiring and receive at least one learning update in the interval.

At the input on tick 2,641 the first eye in body order reporting identifiable loose food determined which object to follow. All 22 such objects were plankton. This can include an object the animal had already seen. It differs from the [first-sighting comparison](FOOD-BEARING.md) in the live viewer. Two other animals met the earlier criteria but lacked a qualifying sighting on that tick.

| Seed | Alive at 2,400 | Majority diet | Eligible at 2,400 | Ready at 2,640 | Enrolled | Of which exclusively loose food |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4093 | 83 | 15 | 5 | 5 | 4 | 3 |
| 6101 | 110 | 26 | 14 | 9 | 8 | 1 |
| 8123 | 101 | 28 | 13 | 10 | 10 | 3 |

Each animal contributed an ordinary continuation and seven interventions with three sets of motor draws, giving 484 continuations. We repeated the exclusive screen separately. All seven animals were also in the broader study. They are counted once. Subjects can share ancestry, neighboring water and even the same particle. There are 22 animals in three worlds, far fewer independent observations than branches.

## What changed across the sample?

Every unmodified continuation matched its complete reference world at tick 2,820. In those runs, **three of 22** ate the selected particle and **15 of 22** ate some loose food. The table counts the 66 paired trials per intervention. Gross receipts include later bites on the same particle. Costs cover only jets and swimmers.

| Intervention | Selected particle caught | Ate any loose food | Loose food energy | Motor cost |
| --- | ---: | ---: | ---: | ---: |
| Later weights | 8 | 48 | 5,281.15 | 281.51 |
| Earlier weights | 9 | 51 | 5,795.43 | 256.80 |
| Later, directions scrambled | 8 | 50 | 5,289.43 | 282.20 |
| Earlier, directions scrambled | 9 | 52 | 5,703.87 | 256.86 |
| Later, loose food hidden | 9 | 50 | 5,361.20 | 280.24 |
| Earlier, loose food hidden | 8 | 51 | 6,063.90 | 254.15 |
| Later, recoil removed | 6 | 49 | 5,716.18 | 281.96 |

* All eight later-weight catches also occurred with the earlier weights, scrambled directions and blank loose-food vision. One additional earlier-weight catch came from #744 in seed 6101. Across the 57 paired misses the later weights got closer 17 times and farther away 22 times, with 18 ties. The average difference in minimum gap was +0.011 world units.
* #769 in seed 6101 and #760 in seed 8123 supplied six of those eight catches. They caught the particle within five ticks even with recoil suppressed. #681 supplied the remaining two. We chose it for the illustration after seeing these outcomes.
* **None of the seven exclusive eaters caught its selected particle** in any branch. Twelve of 21 later-weight trials and 14 of 21 earlier-weight trials ate some other loose food. Three deaths in each arm came from the same animal. We kept deaths, changes in wiring and disappearance of a target in the denominator.

The [analysis](../scripts/summarize-acquisition.mjs) checks the starting world, keys, complete sets of interventions, unmodified ending hashes, receipt totals and frame continuity. Gaps use the nearest mouth and shortest periodic separation. For two misses, each minimum uses only ticks for which both worlds still show a living mouth and the particle. Frames show end poses. A negative rim gap alone cannot establish a bite.

**We have no consistent evidence here that recent learning improved visual interception.** A useful next comparison would begin before a new particle comes into view and measure how often an animal has enough time and control to change the outcome. Keep passive transport, starting memory and the effect of motor recoil separate.

## Reproduce the result

Use the [native runner](HEADLESS.md) and fresh output paths. The standalone page draws recorded positions after each full-world step. Its three synchronized views omit unrelated geometry. Select **Start** to see the approach, **Jump to encounter** to return to the first payment or closest miss in the left view, and **Motor draws** to switch trials. The right view always uses later weights.

```sh
for s in 4093 6101 8123; do
  node scripts/audit-surfaces.mjs --native-gpu --rules 112 --scale 8 --seed "$s" --ticks 2400 --save "$s.ngz"
  for diet in majority exclusive; do
    node scripts/audit-acquisition.mjs --native-gpu --resume "$s.ngz" --history 240 --diet "$diet" --ticks 180 --repeats 3 --film > "$s-$diet.jsonl"
  done
done
node scripts/summarize-acquisition.mjs 4093-majority.jsonl 6101-majority.jsonl 8123-majority.jsonl
node scripts/summarize-acquisition.mjs --only 681 --html 8123-majority.jsonl > comparison.html
```
