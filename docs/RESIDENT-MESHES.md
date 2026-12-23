# Keeping moving bodies on workers

Checkpoint 477 changes the parallel engine in the Observatory. The same three helpers run by default. The two drift workers retain individual mechanical bodies between ticks. The water worker continues to run the fluid solver on WebGPU. New worlds use rules 193 and existing saves retain their own rules. The worker cache is disposable and does not enter a save.

## Ownership of a tick

1. Each worker keeps the actual points, springs, hinges and last integrated positions of each eligible body. Ownership follows the body and its mesh. A population slot can change occupants. A new plan gets a fresh offset, and compacting the shared buffer starts a new generation. A change of worker can use the shared result even if the new worker has never seen the body.
2. The main simulation checks the opening positions, previous positions, mass and joint counts before reusing the last result. A mismatch sends updated inputs. Water is sampled anew every tick, including when an animal has no new commands. If samples are still in flight, chemistry can read the grid directly and the engine looks again for the completed batch after sensing, before any body moves.
3. The world processes chemistry and vision. Eligible adaptive and genetic controllers decide and pay for their current motion in population order within each worker range. The world writes commands into shared memory and signals that range by worker number, generation and tick. The first worker can integrate while the world prepares commands for the second. Coasting animals can start earlier. Purely neural controllers decide at their ordinary turn and can use a prediction based on their held command if the final commands and capacities still match. These predictions run after the water batch is available.
4. The worker solves the original springs, body deformation, jet and swimmer recoil, grip on land and angular muscle work. A flexing joint starts with its pivot's local reserve after coating costs. The worker returns the remaining reserve and work along with the pose. The world publishes those results together. It deposits water and dye, updates recoil history, settles spring work, handles feeding and resolves growth and encounters.
5. Changed forces, cuts, growth, a missed deadline or a stability guard can send a body through the ordinary solver. The world keeps the decision and any cost it has already paid. A late worker cannot publish wakes, spend reserves or hold up the turn. The next batch cannot reuse the shared buffer until all writers finish.

The main thread still needs the integrated pose every tick for contacts and feeding. A worker can continue from the previous pose only when contacts, grips, growth and other changes leave it intact. The cache has no camera or distance cutoff. Work that changes a body or applies a new force can invalidate one prediction without evicting all the other animals.

## Browser measurements

Compared with [checkpoint 476](https://github.com/rwill128/browser_neurogenesis/commit/2cac9a39e1e62a22744716564c251588148b4e49) in separate Chrome processes on the same Mac. Both versions ran three workers and prepared a live display packet every two ticks. Each pair alternated five-tick blocks. The second pair reversed launch order. Throughput uses all timed ticks divided by their combined elapsed time. Coverage counts accepted cell updates including warmup. Resumed cells began the solve from the private pose on the same worker.

| World | Previous ticks/s | Updated ticks/s | Combined change | Physics on workers | Resumed cells |
| --- | --- | --- | ---: | --- | ---: |
| Fresh 8× Tidelands, seed 1321 | 31.56, 29.02 | 32.32, 32.74 | +7.6% | 1.1% → 84.1% | 61.0% |
| Overnight 4× Tidelands, seed 2302696150 | 10.26, 10.90 | 9.90, 10.94 | −1.7% | 40.6% → 83.6% | 60.9% |

On 8×, the median tick improved from 29.79 to 28.97 ms and from 28.22 to 27.26 ms. A long tail in the second reference run amplified the mean improvement. On the overnight save, median ticks went from 86.97 to 88.21 ms and from 86.86 to 86.66 ms. The first pair had 95th-percentile times of 203 and 231 ms. Other Chrome workloads remained active. These are short runs on a shared machine. There is no demonstrated throughput improvement on the crowded save in this comparison.

Both overnight comparisons reached tick 524,813 with byte-identical saves, 3,882 organisms, 12,702 cells and 10,931 links. Both 8× comparisons reached tick 420 with 553 organisms, 7,150 cells and 9,063 links. Total energy differed by 0.00136 out of 336,435.20. Neither world lost bodies to instability or unknown causes.

The new ordering can change evolution. In a control build that retained the earlier decisions and discarded every worker solve, the entire tick-420 save matched the updated build. This isolates the difference from checkpoint 476 to the timing of the update phases in this example. Saving the same initial seed across versions does not guarantee a matching future.

A separate 16× run used the same seed with 60 warmup and 120 timed ticks. It went from 8.11 to 8.21 ticks/s. Worker coverage rose from 1.6% to 84.2%. Both worlds finished with 2,773 organisms, 35,349 cells and 45,074 links, no unexplained removals and about 0.001 energy difference. A single pair does not establish a speedup at this size.

## Live viewer

These are separate runs of the actual browser viewer at 4× speed, each loading the overnight world and warming up for 45 ticks. The first pair ran the updated build first with drawing on and then off. The second reversed build order and ran with drawing off and then on. Rates include browser scheduling and 110 display packets per visible run. The hidden drawing control kept the simulation in Chrome. It did not hand the world to the separate background runner.

| Drawing | Previous ticks/s | Updated ticks/s |
| --- | --- | --- |
| On | 9.45, 9.03 | 4.49, 8.77 |
| Off | 11.11, 13.03 | 4.80, 12.07 |

The updated viewer was slower in all four comparisons. The first updated run spent 3.76 s preparing frames, compared with 1.75 s in the reference. The repeat spent 2.03 and 1.99 s respectively. The first run with drawing off was also unusually slow. The cause is unresolved. Retain these observations as a regression risk even though the interleaved benchmark was much closer. All eight saves matched exactly at tick 524,783 with 3,891 living organisms, 95 births and 118 deaths during the measured interval.

## Measuring active motion

The separate motion check observes the exhaust that actually entered the water after tissue power, current and terrain checks. It counts a body once per tick even if several motors fired. Both branches use parallel water, drift, sunlight and vision. One disables spring integration on workers. Both open the live view observers and save and reload midway in memory. The table covers both halves.

| World | Body updates | Pushing water | Pushing on workers | Using a retained mesh | Continuing the same pose on the same worker |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh, 160 ticks | 112,559 | 32,412 | 24,074 | 23,925 | 19,154 |
| Overnight, 70 ticks | 273,419 | 2,549 | 1,300 | 1,263 | 316 |

The two branches agreed on jet and swimmer discharge counts, total exhaust magnitude, energy and summed current and previous coordinates at the end of each check. Neither branch lost organisms to numerical instability. The low share of active strokes in the overnight run limits the benefit available from accelerating propulsion alone. These counts say nothing about how often a stroke led an animal to food.

The [motion tests](../node-harness/tests/meshSampling.test.mjs) also compare individual coordinates, ordered fluid deposits, powers and work against a serial twin. They include a late hinge command with a living foot, a growing coating and an emitting reservoir, and a changed jet direction with the inspector reading recoil. Changing body identity in the same population slot, rebuilding after a cut, and a late return across multiple launches exercise cache invalidation.

In a neural 4× Archipelago, an early version sometimes missed the entire water batch while attempting motor predictions. Moving them to the second pass and checking water again after sensing reduced missed batches from 46 of 75 to 1 of 75 in three 25-tick runs with a stir and a food addition. The Chrome regression also compares intermediate saves with the original solver.

## Remaining work in the crowded world

In a separate V8 profile of the overnight save during development, the main thread spent 11.2% of samples inside the energy budget, 5.9% in the initial spatial index and 5.4% updating contact bounds after motion. The physical update, including accepting worker predictions, accounted for 5.9%. These fractions include callees. The profile used 30 warmup and 100 measured steps without drawing. Only 0.85% of wall time was spent waiting for water after each synchronous step.

The next experiment should test whether the worker can return the swept box of each moving body along with its final pose. Keep actual mouth and seed contact on the world thread. Compare total time against the existing single pass, especially for two- and three-cell animals where returning four extra bounds may cost more than computing them in place. A second candidate is caching the stable part of tissue upkeep on the same plan. Light, fluid chemistry, damage, wounds and actual local reserves still change each tick.

## Reproducing the comparisons

Use a clean second checkout of checkpoint 476 in `../previous` on a machine with hardware WebGPU and Playwright Core. Set `SAVE` to the original overnight checkpoint. The scripts read the source file, and all intermediate saves stay in private test processes. Reverse the checkout order for a second pair. The benchmark option to allow divergence still hashes both final saves.

```sh
node scripts/bench-restored-worlds.mjs --parallel --allow-divergence --pack-every 2 \
  --warmup 130 --ticks 290 --block 5 --seed 1321 --scale 8 --rules 193 ../previous .
node scripts/bench-restored-worlds.mjs --parallel --allow-divergence --pack-every 2 \
  --warmup 50 --ticks 135 --block 5 "$SAVE" ../previous .
node scripts/bench-restored-worlds.mjs --parallel --allow-divergence --pack-every 2 \
  --warmup 60 --ticks 120 --block 5 --seed 1321 --scale 16 --rules 193 ../previous .
node scripts/check-worker-motion.mjs --scale 8 --seed 1321 --ticks 80
node scripts/check-worker-motion.mjs "$SAVE" --ticks 35
node scripts/bench-rendering.mjs --speed 4 --warm 45 --ticks 110 --order on,off "$SAVE" 524628
node --test node-harness/tests/meshSampling.test.mjs node-harness/tests/cellSampling.test.mjs
```
