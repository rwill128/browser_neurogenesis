# Feeding and collision geometry on creature workers

Checkpoint 498 reached **128.23 ticks/s** with rendering on in the 4× Archipelago replay. [Checkpoint 497](https://github.com/rwill128/browser_neurogenesis/commit/7b7c7d443a224843ab200565d0d0fcce66dc631a) reached **127.29 ticks/s** in the same session. The difference in medians was **+0.74%**. The new median covers **53.4% of 240**. A typical tick still takes 7.80 ms against a budget of 4.17 ms.

## What moves to the worker

The worker uses the solved soft body while it still has the live point and spring objects for its draft.

- It searches the same particle lists used for sight. It checks the disks of mouth cells and exposed portions of feeding springs, including periodic seams and occlusion by another cell. It computes the position along each spring and the squared distance to the grain.
- It accumulates the center, swept rectangle and maximum displacement plus contact radius while publishing the final positions. The coordinator can use the center to sample live dye and the rectangle to prepare collisions before the separate pair search finishes.
- It reuses link counts, the ordered list of rigid springs and the elastic step count for an unchanged mesh and step size. Every substep still evaluates forces and moves the points. The length checks cover both the usual hard limit and optional lethal stretch. An ambiguous span, potential clamp or lethal stretch goes through ordinary live checks.

There is still a single ordered turn for each animal. A search cannot spend energy or eat a particle. Node mouths settle first, then springs, in the original bucket order. Earlier mouths can deplete or shrink a grain. The coordinator checks the current radius, available energy, local tissue activity and chemistry before payment. Seed intake, growth, individual collision responses and side effects stay in the live world. The coordinator still copies accepted positions and velocities into the world once. Other creatures, the inspector and saved worlds all use that pose.

### Failure cases

Each eligible mesh with mouths reserves room for 12 contacts. A thirteenth contact discards the entire proposal and triggers the complete search. This bounds scratch space without limiting feeding. If the opening index is unavailable or a particle exceeds the supported radius, the coordinator searches the grid itself. A late worker holds a read lease on the index until it finishes, so the next tick cannot overwrite its inputs. A missed deadline always leaves a full local update available.

The first prototype rejected all collision bounds in the viewer because it treated display recorders as possible interventions. The final path recognizes the built-in read-only recorders. Custom feeding callbacks, structural edits, active development and invalidated poses keep the live fallback. Collision pairs still require a match against the actual point and spring geometry.

## Rendered comparison

The private Archipelago save reproduces seed 1467904446 at tick 1,920 with 189 organisms, 2,618 cells and 3,301 springs. It has one fewer birth and death than the screenshot. The viewer used Adaptive rhythms, rules 204, 4× speed, WebGPU water and four creature helpers. Chrome 159.0.8154.113 ran in an isolated headless session with a visible tab, 1,721 × 963 CSS pixels and device scale 2. The simulation and viewer kept their normal schedules.

Each launch reloaded the same save twice. The launch order was 497, 498, 498, 497, 498, 497, 497, 498. Every pass warmed up for 250 ticks and timed ticks 2,170 through 2,770. Each had 31 births and 32 deaths in the measurement window, no physics removals and 190 survivors. All 16 final uncompressed saves were 16,769,416 bytes with SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`.

| Rendering on | 497 | 498 |
| --- | ---: | ---: |
| Median ticks/s | 127.29 | 128.23 |
| Total ticks / total seconds | 127.39 | 129.21 |
| Median simulation step, ms | 6.828 | 6.751 |
| Median remaining water wait, ms | 0.418 | 0.413 |
| Median display preparation per tick, ms | 0.530 | 0.518 |
| Display snapshots/s, pooled | 26.94 | 26.95 |

The time columns use medians of the eight per-pass averages. The viewer can redraw a snapshot more than once.

- 497 ran at 118.86, 128.40, 124.58, 131.63, 124.54, 132.86, 126.17 and 133.46 ticks/s.
- 498 ran at 127.92, 133.58, 128.55, 135.34, 127.85, 134.94, 120.15 and 126.77 ticks/s.

The computer was in use. During an earlier prototype check 497 itself ran at 21.57 and 20.59 ticks/s, with display preparation alone averaging 10.05 ms per tick. That check used a different candidate and is separate from the balanced comparison. Comparing the new figure to the 105.59 ticks/s in the previous report would greatly exaggerate the improvement.

Across the eight 498 passes including warmup, 1,047,125 accepted worker solves passed stability checks. Workers searched 901,089 meshes with mouths and returned 47,986 candidate node contacts and 50,557 candidate spring contacts. These are potential contacts before stock and activity checks. Another 145,940 checked bodies had no mouths. Only 96 checked solves needed a live feeding search. The viewer used 965,958 worker bounding boxes (92.25% of checked solves). When the pair search finished in time, the coordinator could reuse worker results for 174,924 of 407,559 pair lookups (42.92%). A body with reusable bounds can meet another body whose movement had to be solved locally.

## Matched intervals and controls

Two private Chrome viewers alternated 40-tick intervals over the same 600 ticks. Both used normal rendering. The runs swapped which build went first and excluded deliberate waits. Four passes per build gave 60 matched intervals. Each version won 30 intervals. The median paired change was +0.10%. All eight saves matched the uninterrupted replay.

| Rendered intervals | 497 | 498 |
| --- | ---: | ---: |
| Median interval rate, ticks/s | 119.25 | 119.28 |
| Total ticks / active seconds | 116.90 | 118.07 |

These tests show no clear speed advantage. Neighboring intervals share a running world, and pausing the two viewers changes scheduling. The worker coverage counts establish which work moved, while total elapsed time measures how much that matters to a user.

The following controls alternated 40 ticks per build without the viewer, retaining WebGPU water and four creature workers. Archipelago ran 220 warmup and 800 measured ticks. Tidelands ran 150 and 480. Each pair ended in the same saved state with no physics or unknown removals. The larger Tidelands population ran about 2% slower in this one comparison. That result needs replication before extrapolating to a crowded world.

| World | Ticks including warmup | 497 ticks/s | 498 ticks/s | Final organisms | Cells | Springs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 4× Archipelago 1467904446 | 1,920–2,940 | 143.99 | 146.21 | 190 | 2,775 | 3,516 |
| 4× Tidelands 17 | 12,000–12,630 | 51.19 | 50.15 | 477 | 5,840 | 8,048 |

A separate 8.6-second recording at 18% zoom showed the initial bite involving #8 and #207, a later bite between #114 and #206, and a three-point grip between #175 and #179 near the end. It recorded 88 frames and reached the same final save. Capturing frames costs time, so the recording is excluded from the speed comparisons.

## What still sets the pace

Two additional rendered passes per build measured the coordinator with `--phases`. The table reports means per tick. Work on other threads can overlap these intervals, and the instrumentation itself can change timing.

| Coordinator work, ms/tick | 497 | 498 |
| --- | ---: | ---: |
| Cell dispatch | 0.203 | 0.203 |
| Sight and particle preparation | 0.213 | 0.220 |
| Contact grid | 0.444 | 0.445 |
| Motion setup | 0.971 | 0.957 |
| Ordered body turns and births | 2.452 | 2.323 |
| Contacts and filters | 1.038 | 1.043 |

The observed 0.129 ms decrease in body turns is small next to the 3.63 ms that still needs to come out of a typical tick. Motion setup, body turns and contacts alone take 4.32 ms. The water wait and packaging the view account for less than 1 ms together in the uninterrupted runs. Eliminating both would still leave the 240 ticks/s target out of reach.

In those uninterrupted runs worker-owned solves covered 78.06% of sampled cell updates, compared with 78.33% in 497. About 5.12% of proposed budgets arrived late. Another 6.49% of accepted budgets still required movement to be solved locally. The next experiment should separate bodies with changing anatomy from bodies invalidated by an earlier force or grip. Measure how frequently a local solve forces an otherwise reusable collision pair to be searched again. The expense of packing commands, settling budgets, applying wakes and copying positions back remains even when every worker finishes on time.

## Verification

A 142-test run with WebGPU enabled passed. The Archipelago and Tidelands tests attach the ordinary viewer recorders, withhold a motion job until after the live fallback, release the delayed grid readers and then reverse population order. They compare energy and poses with serial runs. Focused tests also cover shared food, seam crossings, the last short bin, a folded feeding spring, overflow, changed spring topology and a change of step size.

The motion check ran 48 ticks, saved and reloaded, then ran another 48. The control and the worker run agreed on the opening, midpoint and ending census including current and previous coordinates, as well as total powered activity and exhaust. No private worlds or recording files are part of this commit.

## Reproduction

Use the private save from [checkpoint 492](HEADLESS-CHROME.md), SHA-256 `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. The benchmark runs a private browser and checks display state and full saves. Run the diagnostics separately from the main comparison.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on --phases
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node --test node-harness/tests/{workerMeals,workerLinkFeeding,ownerMotion,meshSampling,sweepSampling}.test.mjs
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
```
