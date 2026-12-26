# Can a GPU lineage live entirely on bites?

At checkpoint 530 a Tidelands lineage produced 12 successive parents with no mouth or chloroplast anywhere in their inherited plans. That includes every dormant growth stage. The observed strategy was often to feed on neighbors while remaining in a dense group. Evidence for a sustained advantage from chasing distant prey is still weak.

![The paused GPU finder highlights organism 582, showing its eight red fangs and a mint pulse on a tooth that gained energy.](images/gpu-fang-feeding.jpg)

## Watch a meal

Open the [4× GPU Tidelands](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=tidelands&seed=1321&speed=4), let it run and pause. Choose **Find fang feeders**. Cycle with the arrows. The surrounding animals dim so the selected body is clear. Specialist plans come first, then animals with alternative food sources. Each group sorts by most recent successful withdrawal.

Mint contracts into a feeding fang. Orange marks drained tissue. Blue shows a coating absorbing a blow. Pink marks self-injury. Feedback lasts 36 ticks and follows the affected cell. When marks coincide the most recent one takes precedence, with self-injury first on ties. Opening a save clears these short-lived marks and recorded meal times. Advance at least one tick to see fresh evidence. Slots are reusable and a fresh run can have different descendants even with the same seed.

## What changed

- The GPU constructs a fang's axis from its current supporting joints. Target selection ignores folded, unpowered and unextended teeth. Turning uses the projected axis. The actual strike still has to clear other tissue and rocks. An obstructed tooth can still waste an approach.
- A fang touching its owner's tissue no longer spends energy powering a strike into itself. A hard impact can still penetrate its owner's coating and injure it. Thorns earn no energy.
- A tooth can feed into the remaining capacity of its entire body. Concurrent teeth must reserve room and can only collect what they actually withdraw. A pierced link draws from its endpoints. Recoil and attack costs remain local. A heritable fraction of intake can become stored provisions to cover a nursery mineral shortfall. The amount stored comes out of liquid income.
- A mutation can copy an existing feeding role to one other site, all copies of another role, or all other feeding sites. The odds within this operator are 25%, 25% and 50%. Each distinct role has the same chance to supply the new tissue. A large patch of chloroplasts has no extra votes. Geometry, mass, timing and supporting joints stay in place. The operator uses one quarter of variant draws that previously skipped mesh edits. The default mutation setting remains 10%.
- This permits specialization without creating a predesigned hunter. It also makes loss of a feeding role hard to reverse. This operator cannot recover an organ type after its last copy disappears. Track this bias before interpreting the prevalence of specialists as fitness.

## Birth evidence

All five runs started with zero specialists. Each had a paired control in which fangs still wounded prey, paid the strike cost and recoiled, but received no credit. Worlds ran on Apple hardware in Chrome 159, with genetic rhythms and no population floors. Each 4× world ran 24,576 ticks. The 8× world ran 16,384. The same seed at different sizes is a scale check.

| Habitat | Seed | Specialists born | Fed | Became parents | Children produced | Children that reproduced | Longest chain of parents |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tidelands 4× | 1321 | 150 | 146 | 70 | 133 | 61 | 12 |
| Archipelago 4× | 1467904446 | 50 | 50 | 23 | 42 | 18 | 4 |
| Tidelands 4× | 502223776 | 11 | 9 | 3 | 3 | 0 | 1 |
| Archipelago 4× | 1351 | 15 | 8 | 2 | 3 | 0 | 1 |
| Tidelands 8× | 1321 | 47 | 41 | 14 | 24 | 7 | 3 |

Across the five feeding runs 112 of 273 specialists reproduced. They produced 205 children. All 205 also had specialist plans. None of the 41 control specialists reproduced. Disabling all credits also changes prey availability and the number of specialists born. These totals show feasibility, with no estimate of a per-animal causal effect. Many Tidelands births were blocked by allocation limits, including 29,435 attempts in the first run. Counts include retries. Birth timing and the observation cutoff also affect how many children can reproduce.

For each confirmed birth the parent received a real bite credit. Its liquid reserves after birth plus all grants paid to its children so far exceeded its entire opening endowment by more than a rounding allowance. This gives a conservative lower bound on income required even if upkeep and construction were free. For instance, #582 started with 429, gave #753 another 429 and still held 571.32 at tick 4,696. Its 1,114.73 in gross bite transfers exceeded that minimum. The [parent and child records](data/gpu-fang-generations.csv) cover each longest chain. The [whole-world counts](data/gpu-fang-feeding.csv) include controls and deaths.

## Was it useful to pursue prey?

In the first Tidelands save, #582 fed on 237 of 240 recorded ticks. Its [energy ledger](data/gpu-fang-582.csv) lists the reserves and every payer at each tick. It took 711.38 units from #2369 and 412.49 from #2802, both its own descendants. Two other neighbors supplied 362.98. A large number of credits can come from close relatives exchanging the same energy repeatedly.

I replayed the four 4× saves for another 1,200 ticks, once normally and once with prey sensing disabled in the opening specialist cohort. Other animals kept their senses. The changed response can be inherited. Each successful bite records both lifetime IDs and the exact transfer. In Tidelands 1321, 83% of specialists' gross income involved partners that also bit them during this window. In Archipelago 1467904446 the share was 85%. Neither fraction measures energy kept.

In the normal Tidelands replay, 84 opening specialists including #582 shared the same original ancestor. They took 8,071 units from outside that ancestry and lost 1,926 to it. That leaves 6,145 units before attack, maintenance and other costs, excluding all exchanges within that ancestry. The wider group, including its mixed feeders, received 20,681 from outside and lost 7,578. All payers could be assigned in this run. Ancestry here is a conservative accounting boundary. It does not define species or the kin reflex.

The [replay data](data/gpu-fang-replay.csv) compare the same starting animals in each arm. Among the 59 specialists with an active prey response in Tidelands 1321, energy taken minus energy lost to bites was 31,480 with sensing and 25,293 without. In Archipelago 1467904446 it was 25,832 vs 25,687. The smaller Tidelands group did slightly worse with sensing and the other Archipelago group had no active prey response. These are single windows with substantial run-to-run variation. They do not establish pursuit as the cause of reproduction.

The replay marks a pair as separated if its nearest live cell centers were at least 20 units apart at the beginning of the 30-tick interval containing its first payment. Long shafts can already overlap. The aimed count requires the same prey in the hunter's target memory at that sample. Currents, prey motion and incidental impacts can all close the gap. A stronger test would compare short repeated forks before contact and separate the hunter's own displacement from prey motion and drift.

## Rendered performance

[Rendered trials](data/gpu-fang-performance.csv) used Archipelago seed 1467904446 at 4× speed, a 3,442 × 1,794 canvas and Apple Metal. The 4× world ran for 12,000 timed ticks and 32× for about 1,450. The user paused a second simulation between runs.

| World | Other simulation | Ticks/s | Frames/s | Final population |
| --- | --- | ---: | ---: | ---: |
| 4× | Running | 215.5 | 36.4 | 636 |
| 4× | Paused | 240.0 | 60.0 | 828 |
| 32× | Running | 49.7 | 24.9 | 11,971 |
| 32× | Paused | 84.5 | 26.6 | 11,980 |

With the other simulation paused, checkpoint 529 reached 89.5 ticks/s at 32×. Checkpoint 530 ran 5.6% slower in the paired measurement and ended with 173,886 active cells versus 168,908. These timings include the ecological changes in workload. The benchmark recorded zero GPU maps, host buffer writes or copies to readback buffers during steady playback with a fixed camera. Pauses, file transfers, camera changes and research diagnostics are separate.

## Repeat the checks

```sh
BASIN_SAVE=tidelands.basin-gpu node scripts/bench-gpu-hunters.mjs 24576 1321 tidelands paired 4
node scripts/bench-gpu-pursuit-replay.mjs tidelands.basin-gpu 1200
node scripts/bench-gpu-hunters.mjs 16384 1321 tidelands paired 8
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{FangFinder,FangMeals,FangView,Hunters,TissueRole,Pursuit,Contacts,Preview,Archive}.test.mjs
node scripts/bench-resident-gpu.mjs 4 12000
node scripts/bench-resident-gpu.mjs 32 1450
```

The audit records a GPU sample at every eight-tick lifecycle visit and retains each retiring slot's final account. It reads samples in batches for research. Normal play does not enable those accounts. The finder requests one snapshot per list on demand at a pause. Subsequent selections use cached metadata and redraw the selected GPU ranges directly.
