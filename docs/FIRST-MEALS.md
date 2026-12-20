# What helped a young animal feed in deep water?

[Watch the parent and offspring at the same age](offshore-pair.html). Both had four mouths, three photosynthetic cells, a particle eye and a jet in the same arrangement of 13 cells. The parent ate 14 grains of plankton. The offspring ate two. How much of that difference came from their surroundings, movement or learning?

In 8× Archipelago 9241, #922 sprouted in deep water at tick 4,079 and gave birth to #1021 at tick 4,978. At the first feeding pass, twelve grains were already within three mouth diameters of one of the parent’s mouths. The offspring had none that close. Over their first 600 ticks the counts rose to 40 and three. Only one of the twelve initial grains ever paid the parent. Both animals eventually ran out of energy.

In the replay, choose **Child’s first** and switch between **Before movement** and **At feeding**. At age 79 the child collected 67.09 energy. The eye had seen that grain 44 ticks earlier. By the time the brain chose its action on the feeding tick, the grain already touched the receiving mouth. That was true of all 16 catches in this pair. The dashed circle counts grains near the center of the animal. The [larger study](OFFSHORE-FORAGING.md) measures gaps from individual mouth rims at feeding instead.

## Follow the first meals of any animal

In a new world choose **Ecosystem → Find an organism → Feeding → First meals · compare a parent**. Follow a match or open **First meals** on any individual at least 60 ticks old. The second search, **First meals · born in deep water**, includes both sprouted seeds and direct births at or below the 82% depth contour.

![The two feeding histories in Chrome, with the offspring’s first catch selected at age 79](images/first-meals-1021.jpg)

The upper slider sets a common age in steps of 60 ticks, up to age 600. Tap a track or use the lower slider to inspect one tick. The arrows jump between feeding ticks in either animal’s life. The reserve comparison includes all energy sources. Upkeep covers body, coating, brain, sensory tissue, movement and other organs. Reproduction, investment and losses also change reserves.

* **Mouth signal** comes from the actual inputs before movement. Dark teal indicates a sample, bright teal a positive reading. “Near” means the strongest reading came from the extended fringe. “Overlap” means a particle already touched a mouth. An unsampled tick gives no information about nearby food.
* **Motor wake** means a jet or swimmer actually pushed water. The animal can also drift with the current.
* **Touch** records contact with plankton or remains during the later feeding pass. A full animal may receive nothing.
* **Ate** records a positive energy transfer on that pass. Light, seeds and energy taken from other animals are separate.

A track counts each tick once across all organs. The signal and the meal can involve different mouths or particles. A single grain can pay repeatedly. For example, #801 received 72 transfers on 68 ticks from just 17 grains. The detailed replay and the audit track particle identity separately from the in-app history.

## Did the jet or the learning help?

We replayed the same three selected births from the [jet experiment](OFFSHORE-MOTION.md) under rules 137. Each column gives energy from loose food through age 600. None of these arms received seed energy. Each intervention changed only the selected animal, with all other organisms, water and feedback still active.

| World and animal | Ordinary | Jet blocked | Later policy updates undone | Food trace muted | Trace averaged across cells |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4621 #801 | 825.93 | 77.36 | 587.93 | 878.38 | 826.02 |
| 9241 #922 | 1,055.26 | 470.50 | 993.01 | 622.53 | 1,055.25 |
| 9241 #1021 | 107.86 | 19.67 | 145.66 | 107.84 | 107.85 |

**Movement mattered even though food drifted toward the mouth.** In the five [observed lives](OFFSHORE-FORAGING.md), moving particles contributed more than moving mouths to all 53 measurable final approaches. Blocking the jet reduced intake in each of the three replays above. A jet can reposition the mouth earlier or move water and food. Turning the child’s jet around actually increased its intake to 124.24.

**The learning result is mixed.** We kept the first training batch in both runs. For one animal we then undid changes to the controller’s parameters and update counters after each later batch. Recurrent state, forecasts, eligibility and sensory feedback kept evolving. We checked the exploration draws for corresponding motors. With later updates, #801 ate on 68 ticks instead of eight. #922 ate on 14 in both cases and #1021 on two instead of three. For all three animals, performing the instrumentation while retaining the updates reproduced the original whole-world digest.

**There is little evidence here of following a chemical gradient.** Muting all the selected animal’s chemical food readings hurt #922, but replacing them with their spatial mean changed its income by less than 0.01. These controls leave eyes and mouth fringes intact. The three cases were selected after observing their lives. Each has only one sequence of exploratory actions. To test whether a controller reliably steers toward food, repeat the comparisons with other motor draws and enroll new births before seeing which ones eat.

## Storage and checks

Rules 138 add observation only. The simulation keeps six flags per tick for the first 600 ticks, packed five ticks to a word, and six cumulative readings every 60 ticks. At admission a child copies only the completed seconds from before that tick for each living parent, including a pollen donor. Copies survive a parent’s death. They contain no earlier generations. A seed whose parent died before it opened cannot recover that history. Older saves and recordings retain their original rules.

In two full 8× WebGPU worlds, 4621 and 9241, the states at ticks 2,400 and 6,000 matched rules 137 after removing only the new observations and normalizing the rule number. A 24× run of 4517 began with 6,336 animals and 65,035 cells. Saving at tick 240 and continuing the restored and original worlds independently yielded the same digest at tick 300. We checked 2,291 animal records in ten saves and 4,143 inspector entries in a 15-sample recording, including seeks across birth and the first complete second. Chrome also opened the comparison from a local file with networking disabled.

In six alternating pairs of 8× openings of world 4093, median native WebGPU throughput went from 41.46 to 40.47 ticks/s with the new history. Median 95th-percentile step time went from 34.99 to 36.28 ms. Each trial warmed up for 60 ticks, then timed 240 with a display packet every third tick. Median time to prepare a packet was 7.53 and 7.54 ms. An earlier set of six pairs before reusing the mouth reading measured 42.07 and 41.61 ticks/s. All twelve runs per rule set ended with a consistent digest. These timings exclude browser rendering and do not estimate performance in a mature colony.

## Repeat the comparisons

Use the [native WebGPU setup](HEADLESS.md) and run from the checkout in a directory with no preexisting output files of these names. See the [motion tests](OFFSHORE-MOTION.md#reproduce) for the blocked and rotated jets, and the [foraging audit](OFFSHORE-FORAGING.md) for all 1,249 births across six runs, including early deaths.

```sh
compare_birth() {
  node scripts/audit-surfaces.mjs --native-gpu --rules 137 --scale 8 --seed "$1" \
    --ticks "$3" --save "$2.birth.ngz"
  node scripts/replay-learning.mjs --native-gpu --resume "$2.birth.ngz" --id "$2" \
    --ticks 600 > "$2.learning.json"
  node scripts/replay-food-trace.mjs --native-gpu --resume "$2.birth.ngz" --id "$2" \
    --ticks 600 --expect "$4" > "$2.trace.json"
}
compare_birth 4621 801 3330 02ac2f44ac7d877c40d109a7411a20d0a4bdba3d89062ca4089127775131f4c0
compare_birth 9241 922 4079 5cd81efbcef08767d97b25a5cb0a1984e42c9fbfa060248a6ce2eed39a75d569
compare_birth 9241 1021 4978 3e61c71620d0701e1110b353934c083c0907e3c1cd4534ba9f219be8697d72e8
node --test node-harness/tests/firstMeals.test.mjs
```

For an inspectable save with the same family, run the following and open the result in the Observatory. Select #1021, then **First meals**.

```sh
node scripts/audit-surfaces.mjs --native-gpu --rules 138 --scale 8 --seed 9241 \
  --ticks 5600 --save family.ngz
```
