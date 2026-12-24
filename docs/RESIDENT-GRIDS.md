# Shared spatial grids and particle storage

Checkpoint 497 reached a median **105.59 ticks/s** with rendering on in the 4× Archipelago replay. [Checkpoint 496](https://github.com/rwill128/browser_neurogenesis/commit/418ac183b493cfa6075e484fc298fa58650c7e2c) reached **103.16 ticks/s** in the same session. That puts the new build at **44% of 240**. A typical tick still needs to lose about 5.30 ms to fit inside 4.17 ms.

## Viewer results

The save starts at tick 1,920 with 189 organisms, 2,618 cells and 3,301 springs. This reconstruction of seed 1467904446 has one fewer birth and death than the screenshot. I used Adaptive rhythms, rules 204, the 4× speed setting, four helpers for creatures and particles and one for WebGPU water. Chrome 159.0.8154.113 rendered a 1,721 × 963 CSS pixel view at device scale 2 in a separate headless instance. The tab was visible to Chrome. Simulation and display cadence were unchanged.

Each Chrome launch replayed the save twice. The launch order was 496, 497, 497, 496, 497, 496, 496, 497. Every pass warmed up for 250 ticks and measured the next 600. All 16 finished with the same 16,769,416-byte uncompressed save at tick 2,770, SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`. Each measured window had 31 births, 32 deaths, no physics removals and 190 survivors.

| Rendering on | 496 | 497 |
| --- | ---: | ---: |
| Median ticks/s | 103.16 | 105.59 |
| Total ticks / total seconds | 62.41 | 97.40 |
| Median simulation step, ms | 8.521 | 8.267 |
| Median remaining water wait, ms | 0.390 | 0.354 |
| Median snapshot work per tick, ms | 0.757 | 0.754 |
| Display snapshots / second, pooled | 24.37 | 26.12 |

The medians use the per-pass averages. Water runs concurrently and the wait counts only the portion still outstanding when the simulation step returns. Snapshots count new views sent to the display. The browser can draw a view more than once.

Individual passes in ticks/s

- 496 ran at 102.07, 104.24, 105.11, 107.15, 27.97, 117.31, 30.70 and 76.36.
- 497 ran at 102.92, 113.77, 106.56, 112.71, 79.37, 71.66, 104.62 and 108.01.

The median rose 2.36%. The pooled figure is sensitive to two very slow baseline passes. The computer was in use throughout. I kept every run and would not attribute the pooled difference to these edits. I added a check for worker shutdown between the food search and grid publication after timing these passes. The subsequent tests include the check. All timed runs retained their workers. Two final uninterrupted checks with the guard in place ran at 97.90 and 106.79 ticks/s, both with the same save. They were separate from the balanced comparison.

## How much state was reused

Across the eight new viewer passes, including warmup, the workers processed 27,432,768 particle updates. They carried forward 26,164,296 existing motion records (95.38%). All batches completed. The host used the shared lists for 27,376,032 of 27,411,904 opening food positions. Of 45,693,100 incoming links in completed sight searches, 4,254,276 needed a write. The other 90.69% kept their existing predecessor or bucket head. This counts incoming links only. Removing a trailing entry can also require clearing the last pointer.

Of 27,200 particle jobs, 27,072 reused previously registered views. Of 13,600 sight jobs, 13,576 did so. Four sight batches missed the consumption deadline. The coordinator still reads current positions and validates particle records on every turn. Both phases still scale with population and food supply.

## Matched intervals and other worlds

Two isolated viewers alternated 40-tick stretches of the same save. Each waited while the other advanced and took turns going first. Only deliberate waits were excluded from timing. Both viewers rendered in each trial. Four passes per build gave 60 matched stretches. All eight saves matched the uninterrupted replay.

| Rendered intervals | 496 | 497 |
| --- | ---: | ---: |
| Median interval rate, ticks/s | 102.00 | 105.18 |
| Total ticks / active seconds | 100.96 | 102.34 |

497 was faster in 42 of 60 pairs. The median paired change was +1.87%. Adjacent intervals share a running world, and stopping changes the schedule. Both viewer tests suggest a small improvement. Neither shows a large jump in throughput.

I also compared the solvers without the viewer, still using WebGPU water and four creature workers, alternating every 40 ticks. Archipelago used 220 warmup and 800 measured ticks. Tidelands used 150 and 480. Both comparisons produced identical saves within their pairs, with no physics or unknown removals.

| 4× save | Ticks including warmup | 496 ticks/s | 497 ticks/s | Final organisms | Cells | Springs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Archipelago 1467904446 | 1,920–2,940 | 125.81 | 127.12 | 190 | 2,775 | 3,516 |
| Tidelands 17 | 12,000–12,630 | 45.17 | 47.60 | 477 | 5,840 | 8,048 |

The recording is a separate run excluded from timing. In the 18% overview the display advances from 189 to 190 organisms. The event list midway through the clip reports a bite between #114 and #206 and a grip between #205 and #193. The run ended with the same save as the timing trials.

## Where the time goes

The optional `--phases` probe times the coordinator at 13 boundaries during rendered playback. The following means come from two **additional** 600-tick passes per build. Worker tasks can overlap these intervals. The timings include ordinary variation in scheduling and load. Four more saves matched at tick 2,770.

| Coordinator work, ms/tick | 496 | 497 |
| --- | ---: | ---: |
| Sight dispatch and particle preparation | 0.353 | 0.261 |
| Contact grid including light collectors | 0.674 | 0.552 |
| Motion setup | 1.287 | 1.215 |
| Ordered body turns and births | 3.160 | 2.905 |
| Contacts and filters | 1.296 | 1.200 |

The two targeted phases together dropped from 1.027 to 0.813 ms. Even removing them entirely would leave the last three rows at 5.32 ms. That already exceeds the whole 4.17 ms budget, before chemistry, vision, water, cleanup and snapshots.

A separate 600-tick CPU profile of the coordinator without the viewer had a median synchronous step of 7.35 ms. Compared with the [496 profile](WORKER-COLLISIONS.md), the share of active samples spent directly in particle packing fell from 2.65% to 1.34%, and in the main grid update from 3.16% to 1.76%. The largest individual function was still the end of the creature turn at 3.61%. These percentages exclude other workers and callees, including the new food list helper.

The next experiment should keep each worker's solved cell and joint arrays available to the rest of the turn. Measure the time spent copying them back, expanding contact bounds, calculating feeding reach and checking stability. Start with organisms that have no competing food claims or incoming impulses. Recheck any shared food, movement, or collision against the live state in encounter order. Keep measuring normal rendered ticks and use the phase probe to find out if those changes actually shorten the turn.

## What stays in memory

Each particle keeps a row of eight numbers in shared memory. Its public position in the particle array can change when food is eaten. The row still belongs to that particle. Workers read the current field, sample depth for spoilage when a shared depth plane exists, and leave the next position, velocity, lifetime and random walk state in place. A full check of the live fields catches edits. A partial bite can change the remaining food independently of its motion.

The particle row and the entry seen by mouths stay together. Retired rows sit out a complete indexing pass before reuse. This matters when a new particle appears in exactly the same bin as one that died. A late search keeps a private snapshot of the shared row order so a later drift cannot redirect a sighting. The original position object stays valid for observers.

The sight workers maintain separate linked lists for food and tissue in shared arrays. They read every current pose, patch changed links, and clear bins that went empty. Compaction changes a particle's rank in the public array, but a group of surviving neighbors can keep all its links. Tissue uses local point ordinals, so removing an early body can still change many tissue links. The host refreshes live point positions and swept contact bounds. It replaces a bucket's food entries only if its list or the number of points in front of it changed. A missed publication forces local indexing and a full reconciliation on the next successful pass.

Order matters. A mouth can get the last bite of a particle before another animal reaches it. Filters and eyes read forward, mouths read backward, and equal distances have a defined winner. Workers publish the original sequence, including after a reorder. A periodic image outside the optical bounds can still have a valid linear bin for physical contacts.

Worker messages carry new views on first use and on growth or replacement. Ordinary ticks select the shared views already held by each lane. The WebGPU water solver alternates between two velocity buffers. Retaining only the most recent one yielded zero drift jobs using a prior binding in an initial viewer trial. Each worker now has a binding for each water buffer and checks the actual identities before reuse.

Collision searches can keep a short list of potential neighbors while the bodies' swept bounds remain inside padded boxes. On each pass they still test the live boxes, determine the periodic offsets and restore the usual order of encounters. Crowded rows, giant sweeps and frequent movement outside the boxes fall back to the ordinary search.

## Verification

The save and reload check ran 48 ticks on either side of the save. Local and worker spring solves agreed on the start, midpoint and final population, cell and joint counts, energy and coordinate sums. Both produced 6,918 powered turns with 1,289.01284 total exhaust.

The WebGPU-enabled group passed 133 tests. The full Node suite passed 4,563 tests with 46 skipped. New tests cover movement within and between bins, reorder and removal, wrapping, equal-distance targets, delayed workers, pool closure during sunlight dispatch, two water buffers, arena growth, partial meals and cached collision order.

Local evidence under `artifacts/perf497` includes the viewer logs `results-base.jsonl` and `results-ship.jsonl`, `verified-ship.jsonl` for the two final checks, `blocks.jsonl` and `blocks2.jsonl` for the alternating intervals, `diagnostic-*.jsonl` for the phase timings, `paired.json` and `tides.json` for the simulations without the viewer, `motion.json`, `final-profile`, and the separate recording `archipelago-497.mp4`.

## How to repeat the viewer test

The private save is the same one used in [checkpoint 496](WORKER-COLLISIONS.md). Its SHA-256 is `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. Use the same benchmark script on both revisions and run the diagnostic separately. The script starts a private GPU-enabled Chrome process using the actual simulation worker and viewer. It checks tab visibility, display packets, tick range, speed, worker count and save hashes across repeats. Keep the user's open world separate.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on --phases
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node --test node-harness/tests/{residentBins,residentDrift,persistentSweeps}.test.mjs
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
```
