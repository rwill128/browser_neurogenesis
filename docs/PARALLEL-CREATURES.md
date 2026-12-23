# Parallel creature updates in crowded worlds

Checkpoint 475 uses the existing two drift workers and the WebGPU water worker. The [previous build](https://github.com/rwill128/browser_neurogenesis/commit/89c1068a6353d738edfff180905582bf5afd0d1a) already used all three. New worlds still use rules 192. Old saves keep their own rules.

## Work that can overlap

- **Spring motion.** The drift workers integrate free bodies of 2–10 cells while the world builds the contact grid. They run the same spring, bending, self-contact, shore, drag and constraint code as the live body. Each worker reuses a private mesh. The simulation caches a body's spring layout until growth, maturation or a change in connectivity invalidates it. Cached material assumes that a mature link keeps its rest properties between topology changes. Future features that remodel a mature spring in place should invalidate that plan.
- **Photosynthesis.** One worker computes local sunlight competition and self-shade for the entire frozen canopy. This includes photosynthetic joints. A single shared budget prevents two workers from spending the same light. The world retains the shadow index because seeds, eyes and other receivers may need it immediately. Each cell still receives its own energy based on the live incident light, dye exposure, tissue activity and coating.
- **Dye transport.** The world snapshots powered tissue. The water worker solves competing attraction and repulsion against the last completed water and pending deposits, then submits the result to WebGPU. The published water stays readable until the next bank is ready. A six-bit activity mask goes back to the original cell for the viewer, even if the body has since split. A mass observer uses the synchronous solver.

Every living organism still updates each tick. The camera, zoom and selected animal have no effect on worker eligibility. The spring path requires the parallel WebGPU water solver, rules 181 or later, and at least 512 cells. A jet, swimmer, emitter, growth, fresh load, grip, wound, active muscle or changed pose can require ordinary integration. The size threshold only chooses where integration runs. The simulation checks the result before applying any wake. Late results never hold up the body pass. Sunlight work starts at 512 organisms under rules 175 or later. Parallel dye transport requires rules 184 or later and a water step every tick.

## Overnight Tidelands replay

The 4× Tidelands save at tick 524,628 had 3,903 organisms, 12,752 cells, 10,975 springs and 14,903 seeds and pollen grains. It used seed 2302696150 and rules 187. The main trials loaded a private copy in Chrome 159 on an Apple M5 Max, warmed up for 60 ticks and measured 140 ticks through tick 524,828. A newly seeded world cannot reproduce this population.

The simulation began the measured interval with 3,907 organisms. There were 114 births and 131 deaths. It ended with 3,890 organisms, 12,736 cells and 10,968 springs. The final energy sum was 692,062.91. No creature was removed by a physics guard or for an unknown reason. These short runs check the workload and motion, and say little about long-term ecological diversity.

Across all 200 ticks, including warmup, a worker solved 315,517 accepted body steps covering 1,035,170 of 2,547,281 cell updates (40.6%). The solar worker supplied 2,634,538 collector payouts. The water worker considered 1,999,048 powered tissue updates with a dye affinity, of which 377,019 actually moved pigment.

## Matched simulation work

Two private Chrome processes took turns in five-tick blocks, alternating which went first. Each prepared 70 full display packets, with drawing disabled. A second pair reversed the launch order. Each clock includes WebGPU completion and frame preparation, excluding file I/O, browser switching and save verification.

| Replay | Previous ticks/s | Updated ticks/s | Change | Median ms/tick before → after | 95th percentile ms/tick before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous launched first | 5.29 | 5.70 | +7.8% | 103.67 → 94.96 | 366.79 → 354.98 |
| Updated launched first | 10.20 | 11.27 | +10.5% | 97.59 → 86.61 | 110.33 → 101.38 |

Across both trials, total ticks divided by total elapsed time went from 6.97 to 7.57 ticks/s, up 8.7%. Both builds produced the same final checkpoint in both trials. The difference between the two trial speeds is much larger than the gain from this patch. Check median and tail times separately.

## Local background runner

The WebGPU background engine advanced from 9.51 to 11.00 ticks/s, a 15.7% gain in one paired trial. Both runs started the measured interval at tick 524,688 with 3,907 organisms and ended at tick 524,888 with 3,884. The population agreed at every four-tick boundary.

The test opened the original file with `openBackgroundEngine` from each checkout's `scripts/background-engine.mjs`. It required three live helpers, then alternated which engine went first in four-tick blocks. Within each block it called `engine.step(remaining)` until the target tick, including any yields to the host. After 60 warmup ticks, the measured 200 ticks took 21.03 s before and 18.18 s after. This includes the browser bridge and excludes loading, saving and handoff. It does not measure hours of population change or the CPU-only runner.

## Live viewer

The viewer ran at 1721 × 963, device scale 1, 4× playback. Each build loaded the same file twice with rendering on and twice with rendering off. The second pair reversed both the order of the builds and the order of the modes. The private HTTP server had no background service. Turning off rendering here kept the simulation in the browser and sent zero frame packets. Each visible run sent 140 packets. Combined rates divide total ticks by total elapsed time.

| Display | Previous runs in ticks/s | Updated runs in ticks/s | Combined before → after |
| --- | ---: | ---: | ---: |
| On | 8.81, 7.58 | 4.87, 8.77 | 8.15 → 6.26 |
| Off | 9.79, 9.34 | 9.38, 11.45 | 9.56 → 10.31 |

With drawing off, the observed improvement was 7.9%. With drawing on, the combined result was 23.2% slower. One of the updated runs spent 4.30 s just preparing 140 frames, compared with 2.26 s on the first reference run. Large stalls affected runs with both builds during this investigation. The cause is unresolved. Keep the slow run in the comparison and treat visible performance as a regression risk.

## Where the time went

In the first 140-tick screening runs with 70 display packets, the previous version reached 10.28 ticks/s. Moving dye alone to the water worker reached 11.16. Moving sunlight alone reached 10.51. The first spring implementation alone reached 10.27. Reusing the material and connectivity of mature bodies reduced the cost of packing. The two runs with that cache and all three changes reached 11.61 and 11.37 ticks/s. The same code without the spring prediction reached 11.41 in between. The spring benefit is small relative to the variation between runs. Counting the physics delegated to workers substantially overstates how much wall time it saves.

An experiment also sent nutrient concentration, depth, stored material, shell and affinity values for every cell to workers. It supplied 2,547,276 upkeep calculations. This increased the cell row from 17 to 26 doubles and required a second nutrient lookup to check for debits before a creature's turn. In a 150-tick interleaved comparison without display packets the median step went from 75.10 to 75.86 ms. The slowest 5% of steps began at 160 and 266 ms respectively. With this variability and no demonstrated benefit, membrane costs and recycling stay on the simulation thread.

In a fresh 8× Tidelands world with seed 1321, two pairs with reversed launch order covered ticks 181–540. The viewer packet cadence was every second tick. Throughput rose from 36.83 to 37.27 ticks/s, within the observed run-to-run variation. Both builds ended with 487 organisms and 6,323 cells. Only 46,344 of 4,362,528 cell updates qualified for worker integration across the first 540 ticks. Many starting bodies are large or have active outlets.

## Reproduce

Use separate local source trees and a Chrome installation with hardware WebGPU. Playwright Core must be available to Node. The restored-world benchmark reads either tree from the candidate checkout. The live viewer benchmark instruments the browser worker in memory and loads the save from disk. To compare older trees use the updated viewer script in both checkouts. Reverse the order on a second run.

```sh
node scripts/bench-restored-worlds.mjs --parallel --allow-divergence --pack-every 2 \
  --warmup 60 --ticks 140 --block 5 /path/to/world.ngz /path/to/checkpoint-474 .
node scripts/bench-restored-worlds.mjs --sequential --parallel --pack-every 2 \
  --warmup 180 --ticks 360 --block 360 --seed 1321 --scale 8 --rules 192 \
  /path/to/checkpoint-474 .
node scripts/bench-rendering.mjs --warm 60 --ticks 140 --order on,off --speed 4 \
  /path/to/world.ngz 524628
```

For experiments that intentionally change update order, pass `--allow-divergence` to the restored-world benchmark. It reports `sameCheckpoint` and includes both final populations, cell and link counts, energy, births, deaths and physics removals. The worker counts under `sinceLaunch` include warmup. The benchmark still rejects missing ticks, workers or display packets, different starting worlds and nonfinite final poses or energy. If outcomes diverge, check the amount of living tissue before attributing a throughput change to the algorithm.
