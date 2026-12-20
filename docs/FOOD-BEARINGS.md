# Did the animal catch the particle it saw?

In 8× Archipelago 9461, eye 12 of #804 saw a plankton grain at tick 2,596. Mouth 8 was nearest, with 12.48 units of water between their edges. A different cell, **mouth 5**, collected 29.01 energy at tick 2,647. We ran the world again, reversing the direction reported to the brain on all four ticks when the eye saw that grain. Mouth 5 still caught it at the same time.

[Open the recorded comparison](bearing-804.html) in a browser. Choose **First sight**, then **First meal** to jump 51 ticks. In the preceding frame the grain and mouth already overlap. The next feeding pass records the transfer.

![Two recorded paths at tick 2647. A white ring labeled M5 identifies the mouth that took the grain in each copy.](images/bearing-804.jpg)

## Try it on a live animal

Select an animal with a mouth, a particle eye and an active controller. Choose **Run an experiment → Two futures → Reverse one food bearing**. Both copies start at the same paused tick and simulate the entire world. Each keeps its own water, other animals, learning and movement. The two views use a common scale.

- The first new loose particle the animal sees clear of its own mouths becomes the target. Here “new” means unseen and untouched by this animal since the split. If multiple eyes report different eligible particles in one tick, cell order breaks the tie. A mouth that is already full can still qualify.
- The dotted gold line joins the eye and food at the instant of sight. The short arrow shows the reported direction. In the second copy every eye looking at that particular particle reports the opposite direction. Other targets, the true distance and the brightness remain available. The brain also computes apparent motion and the position relative to its body from the changed reading. A later motion estimate can therefore change even after the intervention ends.
- The gold ring follows the real particle after motion. Both copies follow that same object even after it leaves sight. A flash marks any loose meal. The white ring with a mouth number identifies a transfer from the tracked particle. The two buttons count energy from that particle alone, including partial meals. The graph includes every loose meal over the full trial.

Observation starts on the sighting tick and lasts up to 60 ticks. The animal can lose the grain to a neighbor, the grain can disappear, or the animal can die. A late sighting can leave fewer than 60 ticks before the trial ends. Both copies continue to the chosen end or the animal’s death. No eligible sighting means both worlds run unchanged.

## What changed across five 8× worlds?

| Starting group | Pairs | No eligible sighting | Tracked | Ate with true direction | Ate with reversed direction | Pairs with a different catch outcome |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| At birth | 9 | 0 | 9 | 1 | 1 | 0 |
| At least 600 ticks old | 29 | 8 | 21 | 4 | 4 | 0 |

Across the 30 matched encounters, the same five animals ate the target in both copies. Four caught it on the same tick. In world 9241, #496 ate at 4,273 with the true direction and at 4,275 with the reversal. In both copies 21 windows elapsed without a catch, a competitor finished one particle, another particle disappeared and two trials ended with the target still present after only 38 and 30 ticks of observation.

Motion could still differ. In world 8053 the closest gap for #722 was 1.23 units with the true direction and 2.11 with the reversal. Different mouths came closest. Across all 30 cases, the true direction closed more distance by over 0.05 units in three and the reversal did so in two. Overlap counts as zero remaining clearance. We measure the nearest attached mouth after each completed step before contact and again at first contact before the particle shrinks. A smaller gap can arise from motion of either endpoint.

**This sample gives no clear advantage to accurate bearings for catching the chosen grain.** A changed reading can influence another meal. For #163 in world 9461 the second copy gained 30.8 more energy from loose food, yet both missed the target. These paired runs do not isolate learning. They also share habitats and ancestry, and #731 in world 8053 appears at two ages. There were 37 distinct animals.

## Reproduce the observations

The [recorded rows](food-bearings.csv) include every arm, even without a sighting. Ticks are absolute. The signed gap retains overlap as a negative number for inspection. An empty field means no measurement. The [script](../scripts/compare-food-bearings.mjs) checks each pair’s starting world digest and exact first sighting before the two paths can diverge.

Use the [native WebGPU setup](HEADLESS.md). The [birth enrollment](PAIRED-TRIALS.md#reproduce-the-cohort) uses rules 138. Older animals come from three of those same saves and two rules 137 worlds at tick 4,200. In each save we take up to three animals in ascending ID order in each group, with and without a visual history connection. Eligible animals have a recurrent controller with outputs, an attached mouth, a particle eye and a mobile jet or swimmer. The controller can hold a previous command. Enrollment does not require an action or a later meal.

```sh
node scripts/enroll-foragers.mjs admissions > enrollment.jsonl
node scripts/compare-food-bearings.mjs admissions admissions enrollment.jsonl > young.jsonl
for seed in 4621 9241; do
  node scripts/audit-surfaces.mjs --native-gpu --rules 137 --scale 8 --seed "$seed" --ticks 4200 --save "$seed-4200.ngz"
done
node scripts/compare-food-bearings.mjs older 4621-4200.ngz 9241-4200.ngz \
  admissions/6113-741.ngz admissions/8053-779.ngz admissions/9461-804.ngz > older.jsonl
```

To replay #804 from the beginning, load `admissions/9461-804.ngz`, select #804 and use the 120-tick comparison. The [automated controls](../node-harness/tests/auditBearingPursuit.test.mjs) also compare the actual network input against an independent calculation in a world where three eyes see the chosen grain and a fourth sees a different one.
