# Keeping GPU bodies from tangling

In a 4× Archipelago save at tick 24,576, 448 of 766 organisms had a spring crossing another body’s spring. Several creatures could drift together with their arms threaded through one another. Both panels below started from that save at the same camera position. The frame is 300 ticks later.

![The original solver leaves knots of limbs in the left panel. On the right the branches of separate bodies can move past one another.](images/gpu-contacts-300.jpg)

## What was going wrong

The swept contact solver already handles impacts between cells and between a cell and a shaft. Two long shafts can cross in the middle with all four ends clear. A bud can also appear on the far side of another creature with its new link running right through it.

I checked 18 starting populations at 4×, 8× and 16×. None of the 15,840 starting bodies had a link crossing another organism. In two fresh 4× runs on checkpoint 528 I found 35 new pair crossings in the first 1,024 ticks per world. Motion left 18 still crossed after contact resolution, contact correction introduced one, and growth introduced 16.

In a separate diagnostic I captured the state immediately before movement and replayed individual ticks. Among 654 new pairs that crossed during motion in two crowded worlds, 282 remained crossed after contact resolution. Suppressing the instantaneous fluid velocity left 284. Suppressing motor action left 234. Zeroing incoming velocities left 24. This measures a single step with the same starting poses. Currents can still affect how often two creatures meet over a lifetime. The fix keeps the existing currents, thrust and impact velocities.

## What changed

- Each tick the GPU indexes the midpoints of living shafts in periodic bins. A long link still has one entry. On the first pass the longer shaft queries each pair. Its length bounds the search.
- A strict crossing requires both endpoints of each shaft to straddle the other shaft’s line. For a new crossing, the previous pose supplies the incoming side. If the pair was already entangled, corrections use the direction between mass centers when available so several crossed links can push in concert.
- The GPU averages the inverse-mass corrections for each body, then translates its cells together. This preserves joint lengths and adds no second impact impulse. An anchored body stays fixed. Three further passes inspect links of bodies that received a correction. The last pass only addresses crossings absent from the opening pose. Search bounds account for shifts since indexing.
- Before constructing tissue the GPU checks the proposed cells and full link widths against living cells and shafts. Placement and inheritance share the code for locating endpoints after a split, prune or reconnection. A blocked bud can wait. A birth can try another site. A rejected construction consumes no construction energy.
- The midpoint bins and accumulated translations are scratch space. Version 2 GPU saves from checkpoint 528 load with their existing geometry. Corrections start when playback resumes.

## How much changed

Each observation counts a pair of different living organisms once even if several links cross. Contact at an endpoint, collinear overlap and self-crossings are excluded. An episode continues as long as that pair has at least one crossing at each observation. It can end through separation, loss of a link or death. The measurements below sample every tick for 1,024 ticks, averaging over the entire window after the initial snapshot. Each crowded save was replayed three times on each build. Fresh runs have two trials per build. GPU runs can diverge even from identical inputs.

| World and start | Mean pairs before | Mean pairs after | New episodes lasting ≥128 ticks before | After |
| --- | ---: | ---: | ---: | ---: |
| Archipelago 1467904446, saved at 24,576 | 622.89 | 27.63 | 3,234 | 3 |
| Tidelands 1321, saved at 24,576 | 940.05 | 32.50 | 2,337 | 2 |
| Archipelago, fresh | 5.14 | 0.013 | 22 | 0 |
| Tidelands, fresh | 4.52 | 0.007 | 18 | 0 |

The last two columns sum new episodes over the trials. They exclude opening pairs until they separate and cross again. Episodes still in progress at the end contribute only their observed duration. [Individual runs](data/gpu-crossings.csv) include the number of pairs present continuously since opening. Blank fields denote measurements added in later trials.

In the last replay of the old saves, all 571 opening Archipelago pairs and 961 of 965 opening Tidelands pairs stopped crossing while both organisms were alive. Four Tidelands pairs lost a member by their first clear observation. No pair stayed crossed continuously from opening to the end with the new solver in any of the six crowded replays.

**Brief crossings still happen.** In the crowded trials, the total count of new episodes actually rose from 14,041 to 17,354 in Archipelago and from 8,337 to 16,679 in Tidelands. A pair that repeatedly separates and recrosses contributes many starts. The bounded solver greatly reduced the time spent crossed. It cannot ensure zero penetration in a crowd, especially between two anchored organisms. Further work should target repeated contact at the same site and check for jitter, displacement against reefs and changes in feeding opportunities.

## Evolution after the change

Separate 4× runs with mutation at 10% started from scratch and ran to tick 24,576. The [shape census](GPU-BODY-PLANS.md) compares the inherited connections against every opening plan and scheduled stage.

| World | Living | Crossed pairs at 24,576 | New shapes still living | Carriers | Longest chain of unchanged transfers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Archipelago | 746 | 24 | 37 | 377 | 13 |
| Tidelands | 1,232 | 23 | 55 | 225 | 13 |

Tidelands reached the 1,232-body limit with 3,227 attempts blocked by capacity. Archipelago recorded zero capacity blocks. These are single runs per habitat. They show continued inheritance of new shapes, without establishing an advantage for any particular shape.

## Rendered throughput

Chrome 159 on Apple Metal, Archipelago 1467904446, 3,442 × 1,794 canvas. Timed playback had zero buffer maps, host buffer writes or copies to readback buffers. The separate crossing observer and paused inspection read completed snapshots.

| Scale | Timed ticks | Final bodies | Final live cells | Ticks/s before | Ticks/s after | Frames/s after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4× | 12,000 | 895 | 11,672 | 240.0 | 240.0 | 60.0 |
| 32× | 1,452 | 11,729 | 169,220 | 99.5 | 94.5 | 23.6 |

The smaller trial hit its playback target. The 32× trial measures early throughput only. The previous timings come from checkpoint 528. Final populations differed slightly.

## Reproduction

Use the same saved file on both builds for a paired trial. The observer accepts a separate build’s public directory via `BASIN_PUBLIC`. Omit the final argument for a fresh run. A sampling interval above one can hide short crossings and merge repeated events. Keep these diagnostic runs separate from timing runs.

```sh
node scripts/bench-gpu-crossings.mjs 1024 1467904446 archipelago 1 Archipelago.basin-gpu
node scripts/bench-gpu-crossings.mjs 1024 1321 tidelands 1 Tidelands.basin-gpu
node scripts/bench-gpu-morphology.mjs 24576 1467904446 archipelago 10 new-archipelago.basin-gpu
node scripts/bench-gpu-morphology.mjs 24576 1321 tidelands 10 new-tidelands.basin-gpu
node scripts/bench-resident-gpu.mjs 4 12000
node scripts/bench-resident-gpu.mjs 32 1450
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{Archive,Contacts,Crossings,Food,Graft,Life,Lifecycle,MeshCensus,Motion,Nursery,Preferences,Preview,Pursuit,Untangle}.test.mjs
node scripts/check-gpu-elastic.mjs
```
