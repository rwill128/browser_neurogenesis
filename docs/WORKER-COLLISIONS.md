# Worker collision detection and spatial indexing

The [checkpoint 495 comparison](WORKER-BODIES.md) identified a cost in copying state and validating work done on other cores. This pass measured against [495](https://github.com/rwill128/browser_neurogenesis/commit/784ec8c8b01b4cc236c54845918030bc73bea73a) using the same reconstructed 4× Archipelago save. It starts at tick 1,920 with 189 organisms, 2,618 cells and 3,301 springs, under rules 204 and Adaptive rhythms. Seed 1467904446 reproduces the scene with one birth and one death fewer than the user's screenshot.

## The rendered replay

Each launch of Chrome 159.0.8154.113 ran two visible passes of the same save. The build order was 495, 496, 496, 495, 496, 495, 495, 496. Each pass used 250 warmup ticks and 600 measured ticks, starting the measurement at 2,170. The viewer was 1,721 × 963 CSS pixels at device scale 2 with 4× speed selected. Four creature workers shared the world and a fifth worker handled WebGPU water. The display cadence and level of detail were unchanged.

| Rendering on | 495 | 496 |
| --- | ---: | ---: |
| Median ticks/s | 102.53 | 102.32 |
| Total ticks / total seconds | 95.09 | 81.67 |
| Mean ms per tick | 10.52 | 12.24 |
| Simulation step, ms | 9.07 | 10.25 |
| Remaining water wait, ms | 0.42 | 0.48 |
| Snapshot preparation per tick, ms | 0.91 | 1.37 |
| Display snapshots per second | 25.73 | 24.91 |

The median reached **42.6% of 240 ticks/s**. The target allows 4.17 ms for everything. Even the synchronous simulation step alone averaged 10.25 ms. That step includes the host's own work, job submission, validation and local fallbacks. GPU work overlaps it. The water wait counts only time still outstanding when the step returned. Snapshot frequency measures how often the simulation supplied a new view, independently of the browser's drawing rate.

Individual passes in order, in ticks/s

- 495 ran at 91.67, 102.51, 102.55, 106.88, 101.32, 103.44, 65.85, 103.75.
- 496 ran at 100.66, 105.58, 98.68, 102.77, 101.87, 112.01, 32.91, 104.73.

The machine had other applications running. Variation across launches limits conclusions about small differences. All 16 runs ended with the same 16,769,416-byte save at tick 2,770, SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`. Each measured window had 31 births, 32 deaths, no physics removals and 190 living organisms at the end.

### Alternating every 40 ticks

One 32.91 ticks/s run had a large effect on total elapsed time. The uninterrupted runs show no reliable improvement in the typical rate and a 14.1% decline in pooled throughput. I kept all the runs and did a second test to bring the observation times closer together.

Two isolated visible Chrome viewers replayed the same interval. After warmup both stopped at tick 2,170. Each advanced 40 ticks at a time while the other waited, switching which build went first on each block. A local timing harness excluded the deliberate pauses and kept the time spent preparing frames. Both viewers finished at 2,770 before saving. Four passes per build gave 60 pairs of blocks with matching tick ranges. All eight saves matched the uninterrupted runs.

| Rendered blocks | 495 | 496 |
| --- | ---: | ---: |
| Median block rate, ticks/s | 101.99 | 108.00 |
| Total ticks / active seconds | 82.73 | 85.86 |

496 was faster in 49 of 60 pairs. The median of the individual paired speed changes was +3.59%. These blocks share a running world, so they are correlated. Pausing also changes scheduling. This suggests a small benefit on matched work. It does not establish a sustained speedup during ordinary playback.

### How much ran on workers

The counters include warmup. The search worker finished in time 6,782 times, missed 17 deadlines and overflowed 0 times. In those completed searches, the coordinator used worker results for 178,706 of 410,416 overlapping body pairs (43.5%). This included 125,786 individual contacts. A pair can contain multiple contacts or none. All pairs on missed ticks were handled locally.

Workers supplied both metabolism and motion for 1,054,602 turns covering 14,511,218 of 18,460,710 sampled cells. They cleared the span and length checks on 1,054,602 turns. Sight and particle drift shared 27,411,904 opening particle positions. The feeding grid consumed 27,367,023 worker bin assignments.

## Where the work moved

Each motion worker now computes swept bounds during its existing write of the solved cell positions. It checks the span and length limits during the point and spring passes. If any spring might need correction, the ordinary live check still runs after feeding. A body with an accepted metabolic result no longer has to send the same motor and spring commands back for comparison. The live turn still checks external loads, previous positions, pins and joint counts. Changes to any of those can require a fresh local solve.

The last worker to receive a motion job runs a spatial search over completed poses using the same periodic binning, swept disk and moving strut tests as the coordinator. It reads only fully published meshes. Each pair gets a compact numerical result, including clear pairs. For a contact this includes the two cell or spring indices, direction, strike fraction, normal, reach and unused part of the step.

The coordinator still enumerates overlaps in live order. It checks each candidate mesh against the opening and final geometry once before using results, and resolves impulses, damage and grips exactly once. A missing pair, changed pose or new limb gets a local contact test. A late or overfull batch gets a complete local search. Worker output cannot be reused until its writers finish. Set `PARALLEL_COLLISIONS` to false on the simulation config to isolate the search in a controlled run.

Other changes reduce the cost of the shared parts of the turn.

- The food sight worker publishes bucket numbers for the feeding grid. If the grid gets there first it computes them directly. Eyes, mouths and drifting particles still use the same opening poses. New arrivals are packed separately.
- Workers retain lists of cells and joints by function. An ordinary undamaged resident cell in open water sends four values for the tissue calculation. Controllers, injuries, shell work, cold starts and specialized organs can require additional values. The arena retains worst-case capacity.
- Each owner registers its nutrient requests as a group and reuses the metabolic calculation for each cell. Competition, new demands, renewal and branch loss still settle against actual local stocks.
- Rock buckets stay in order while membership is unchanged. A short sweep through a tile with one possible rock can reject a clear path with one exact test. Multi-rock contacts and crossings near a seam keep the ordered search.

## Why some motion stays local

In an instrumented 350-tick pass, 4,340 bodies had a different incoming force by the time their turn arrived. Ten had a different joint count. One cause is the push or pull that a neighbor can apply after motion jobs have launched. Ignoring that difference would discard part of the interaction. A second prototype started collision detection two thirds of the way through the ordered turns and copied corrected local poses back into shared memory. Worker coverage increased from roughly 44% to 57% of candidate pairs. It required another message and more coordinate writes. There was no clear improvement in rendered throughput, so the earlier dispatch stayed.

## Remaining costs

In a separate host CPU profile of 600 ticks with four creature workers and no viewer, the median synchronous step took 7.37 ms. The largest individual functions by self time were the end of each creature's turn (3.25% of active samples), updating the spatial grid (3.16%) and packing particle drift (2.65%). Collision detection in the coordinator's collisions module took 1.29%. These samples omit work on other threads.

The next experiment should measure an alternative to rebuilding the same point and food buckets for every consumer. Keep particle positions, velocities and bin membership in persistent shared arrays. Let workers update only the entries that change bins. Check the cost of applying bites, deaths, births and observer snapshots to that representation. Preserve the encounter order for mouths competing for the same particle and keep the live checks for a hit that changes a later animal's movement.

## Controls and reproduction

A separate four-creature-worker comparison used the same WebGPU solver without the viewer. The Archipelago replay used 220 warmup and 800 measured ticks, and 4× Tidelands used 150 and 480. Both alternated 40-tick blocks. These runs used a private copy of `bench-restored-worlds.mjs` with four drift workers and five total workers in its assertions. Both pairs produced identical saves with zero physics or unknown removals.

| Seed | Tick range including warmup | 495 ticks/s | 496 ticks/s | Final population | Cells | Springs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1467904446 | 1,920–2,940 | 102.30 | 123.09 | 190 | 2,775 | 3,516 |
| 17 | 12,000–12,630 | 27.74 | 28.51 | 477 | 5,840 | 8,048 |

The save and reload control ran 48 ticks on either side of the save with two creature workers. The serial spring and worker spring paths both reported 6,918 powered turns and 1,289.01284 cumulative exhaust, with matching positions, population and energy totals at each check. The full Node suite passed 4,551 tests and skipped 46. The separate WebGPU-enabled group passed all 121 tests. Dedicated tests exercise swept disks, moving struts, reversed contacts across a seam, stale starting and ending coordinates, growth, pending work, capacity overflow and late publication.

Local evidence in `artifacts/perf496` includes `results-base.jsonl`, `results-ship.jsonl`, `paired.json`, `tides.json`, `motion.json` the alternating block data in `blocks.jsonl` and `blocks2.jsonl`, and the separately recorded viewer run in `archipelago-496.mp4`. The recording is excluded from timing.

To repeat the viewer comparison, use the same benchmark script in both checkouts. Run two passes per Chrome launch with `--order on,on` and alternate checkout order. Keep the view visible. The private save has SHA-256 `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/{sweepSampling,reefSearch,particlePacking,bodyImpacts,benchRestoredWorlds,meshSampling,cellSampling,localExchange,mapCompute,nutrientSites,owner*,parallel*}.test.mjs
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
```
