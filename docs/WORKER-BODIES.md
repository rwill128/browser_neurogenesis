# Keeping each creature on the same worker

The 4× Archipelago replay starts at tick 1,920 with 189 organisms. Those animals contain 2,618 cells and 3,301 springs. I used the [reconstruction from checkpoint 492](HEADLESS-CHROME.md), seed 1467904446, rules 204, Adaptive rhythms. It differs from the paused screenshot by one birth and one death.

## What moves to the workers

Each animal keeps its worker assignment through births, deaths and changes in population order. A new animal goes to the worker with the fewest assigned cells. Growth, injury or a mesh replacement can force the worker to rebuild its private copy. Compacting the shared arena or loading a save starts a new generation of these copies. The arena and worker assignments stay out of the save.

The simulation takes one sensory snapshot, advances the control clocks and evaluates each animal's decisions once. For an eligible animal the same worker prices the cells, harvests sunlight, charges for tissue and actuation, adjusts local energy, activates muscles and hinges, drives the outlets and solves the moving spring mesh. It runs the simulation's own metabolism and physical integration. Flexing bodies also pay for surface repairs on the worker because those charges affect how far a hinge can turn. Other bodies settle that cost just before committing motion.

A worker retains anatomical data, joint references, resistance costs, recycled stock estimates, and the most recent accepted muscle activation, fang pose, renewal state and flexion. Balance changes from circulation and contacts, incoming forces, current commands and collector locations still cross the boundary. The coordinator settles shared nutrient requests, emits the actual wakes and dyes, and resolves contacts, meals, growth, births and deaths. Wounds that could tear, pinned cells, growing meshes, unsupported trials and late work can require a local turn. Older rules and fully neural worlds keep their existing path.

### When work arrives out of order

A worker can only propose a result. It publishes completion after writing the final values. The coordinator checks the opening energy and geometry before accepting a bill, then verifies the pose and mechanical inputs before committing the spring solve. Missing the billing deadline cancels queued work. An in-flight result can finish privately and cannot charge again. A missed bill also invalidates the next turn's carried tissue state. A changed external force can require redoing only the physics.

Two events can bring payment forward. A field organ must check whether a potential target survived upkeep. This mattered at tick 2,250 when organism #141 would otherwise push against a dying neighbor. A successful direct birth must also settle outstanding bills before it changes the shared light and nutrient planes. Only the first such birth needs to do that work.

## Rendered 4× comparison

The natural map ran in a private, visible Chrome 159 page on the M5 Max, at 1,721 × 963 CSS pixels and 2× pixel density. Each pass loaded tick 1,920, selected 4×, warmed up for 250 ticks and timed 600 completed ticks. Each launch ran two passes. The final launch order was 495, 494, 494, 495, 494, 495, 495, 494. Both trees used the same timing probes. A pooled rate divides the total number of completed ticks by the elapsed wall time.

| Measurement | 494 | 495 |
| --- | ---: | ---: |
| Ticks/s in order | 95.0, 69.5, 53.1, 105.0, 97.2, 105.1, 107.7, 97.9 | 97.9, 97.4, 99.7, 108.4, 38.6, 112.9, 81.0, 68.0 |
| Median ticks/s | 97.54 | 97.69 |
| Pooled ticks/s | 86.43 | 78.80 |
| Mean time per tick | 11.57 ms | 12.69 ms |
| Synchronous simulation step | 9.84 ms | 10.70 ms |
| Waiting for the water solver after the step | 0.43 ms | 0.43 ms |
| Preparing display snapshots per tick | 1.16 ms | 1.41 ms |
| Snapshots delivered per second | 25.26 | 24.84 |

The step measurement includes scheduling, data movement and accepting worker results. The wait measures only the time still outstanding after the CPU phase. GPU work overlaps that phase. Snapshot frequency and simulation ticks are separate measurements.

**The median reached 40.7% of 240 ticks/s.** A 4.17 ms budget would require more than halving the synchronous step even if display and water waits were free. Median throughput was essentially flat. Including the slowest runs, the new build took 9.7% more wall time for the same number of ticks. The machine was doing other work, and the ordering of slow runs was inconsistent. In an earlier eight-pass comparison per build, 494 pooled 100.46 ticks/s and the prototype pooled 61.79. That prototype ranged from 24.9 to 112.7 ticks/s. The final comparison added validation, cleanup of old buffer references, a fallback for bodies without solar collectors and the detailed timing probes. The historical 127.0 result for 494 was in a different session.

## How often the worker finished

In an earlier test I alternated four and two creature workers, then repeated in reverse. With the same new architecture, two workers missed 98,382 billing deadlines in four replays, compared with 26,598 for four workers. They averaged 83.7 and 104.7 ticks/s respectively. The steadier deadline behavior is the reason to use four on this machine.

Across the eight final rendered passes, including warmup, workers returned 1,135,047 accepted bills out of 1,180,279 submitted (96.2%). Of the accepted bills, 1,123,119 reused the preceding turn's tissue state. Workers completed both metabolism and physics for 1,055,406 body updates. That covered 14,522,384 of 18,458,092 sampled cell updates (78.7%). Counts of sampled cells exclude any completely missed opening jobs.

There is a memory cost. The extra shared records use 144 bytes per cell for tissue state and nutrient requests, plus extra slots for collectors, fangs, muscles, joints and reserves on bodies with active hinges. There are also private worker copies, spare capacity and short-lived plans for animals that have died. The next experiment should time per-cell copying and validation separately from neighborhood searches and contact resolution. Run it with the same particle and body counts and track missed deadlines before changing the number of workers again.

## Reproducibility and failure checks

All 16 timed passes produced the same 16,769,416-byte save at tick 2,770, SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`. The measured window had 31 births, 32 deaths, zero removals for physics errors and 190 survivors. A separate run produced the opening and ending images in `artifacts/perf495`. It is excluded from the timings.

One early prototype produced a nonfinite pose at tick 2,500. I did not isolate a single cause. The final implementation checks reserves, activation, hinge work and pose before publication or acceptance. Keep running the finite-position checks on longer and denser replays. The integration tests force both queued cancellation and stale in-flight results, reverse the population array and compare nutrient tiles, energy and motion against serial twins on Archipelago and Tidelands. The full Node suite passed 4,531 tests with 46 skipped. All 86 targeted tests passed with hardware WebGPU enabled. A separate Chrome check included 48 ticks on each side of a save and reload. Both sides of the control recorded the same 6,918 body updates producing thrust and the same cumulative exhaust.

### Denser terrain control

The separate Tidelands save (4×, seed 17) started at tick 12,000. After warming up for 150 ticks, the two builds alternated 40-tick blocks for 480 measured ticks each, without the renderer. The standard two-worker comparison returned 42.65 ticks/s on 494 and 38.02 on 495. A second pass using the viewer's worker selection in a private copy of the harness gave 39.82 on 494 and 30.27 on 495. In that pass the median tick took 22.59 and 22.09 ms respectively. Slow ticks outweighed the small median difference. Four creature workers cut late proposals from 32,176 to 8,594 across the two 495 runs. This did not translate into higher overall throughput.

All four saves matched at tick 12,630, with 477 living organisms, 5,840 cells, 8,048 springs and no physics or unknown removals. The timing regression on this larger workload merits another test under controlled system load before extending the worker protocol further.

## How to compare

The viewer chooses four creature workers for Adaptive or Genetic rhythms under rules 204 when the world opens with at least 2,048 cells and Chrome reports at least ten logical processors. A fifth worker runs the WebGPU water solver. Smaller jobs use the existing one or two creature workers. The local background process uses the same choice. A saved world can reopen with a different worker count.

Use a clean [checkpoint 494](https://github.com/rwill128/browser_neurogenesis/commit/f48a5e2a94f57994a18c6254cf46121448a210d0) tree for BASE. The input is private, SHA-256 `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. Copy the current rendering benchmark into the comparison tree to use identical timing probes. The standalone comparison deliberately fixes the number of creature workers at two on both sides.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node "$BASE/scripts/bench-rendering.mjs" "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node scripts/bench-restored-worlds.mjs --parallel --warmup 220 --ticks 800 --block 40 "$SAVE" "$BASE" .
```
