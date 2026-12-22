# Tidelands performance at checkpoint 461

The largest improvement was in preparing a live frame. In 12× Tidelands, 160 complete packets took 1.36 seconds to prepare, down from 2.66 seconds. A background simulation that never requests a packet gets only the savings from creature updates.

## Measurements

The comparison starts from [checkpoint 460](https://github.com/rwill128/browser_neurogenesis/commit/90d29562f95f89a51a2e09eabf783d7655f1373a). Both versions use the same rules, Adaptive rhythms, hardware Chrome WebGPU on Apple Metal, one water worker and two drift workers. Each version runs in its own process. Only one simulation advances at a time. The order reverses between pairs of blocks. Each sample includes the entire world step and the wait for water and nutrient transport. Both versions have to reach the exact same tick with identical uncompressed save length and SHA-256 digest.

### Identical display demand

The benchmark requests full packets at fixed ticks, reusing their buffers. This measures the work required to send a frame up to the point where the viewer would receive it. Browser drawing, pacing, process switching and archive I/O are excluded. All three runs used Tidelands seed 1321, rules 180, in blocks of 20 ticks. Rates are total measured ticks divided by total timed seconds.

| World | Timed ticks | Frames | Mean ms per packet, before → after | p95 ms per tick | Ticks/s | Gain |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 4× | 601–1,800 | 300 | 1.83 → 1.25 | 5.66 → 5.12 | 331.4 → 351.8 | 6.1% |
| 8× | 181–540 | 180 | 7.50 → 3.96 | 26.87 → 22.98 | 51.6 → 57.5 | 11.4% |
| 12× | 101–260 | 160 | 16.64 → 8.53 | 62.26 → 53.65 | 17.2 → 20.3 | 18.0% |

At 8×, the same 44,540,075 checkpoint bytes also matched the run with the display disabled at tick 540. At 12×, 1,453 organisms were alive at tick 260. Both builds ended with the same 104,701,999 bytes.

### Simulation alone

The following comparisons omit display work entirely. Each row uses the same seed and world in both versions. The rates describe specific populations at different ages. They cannot be used to estimate the effect of increasing area alone.

| Habitat | Scale | Seed | Timed ticks | Living at end | p95 ms per tick | Ticks/s | Gain |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |
| Tidelands | 4× | 502223776 | 601–1,800 | 61 | 3.25 → 3.21 | 468.5 → 479.9 | 2.4% |
| Tidelands | 8× | 1321 | 181–540 | 455 | 19.13 → 18.70 | 63.9 → 65.4 | 2.3% |
| Tidelands | 12× | 1321 | 101–300 | 1,372 | 45.85 → 44.68 | 24.1 → 24.7 | 2.6% |
| Tidelands | 4× | 502223776 | 11,401–12,000 | 232 | 6.34 → 6.14 | 203.7 → 207.3 | 1.8% |
| Archipelago | 12× | 1339 | 18,086–18,285 | 1,347 | 42.89 → 43.22 | 25.83 → 25.82 | −0.03% |

The long 4× comparison advanced both builds from creation to tick 12,000 in alternating 60-tick blocks. The final saves matched across 17,950,466 bytes. The last row uses a rules 174 save from tick 18,000 with 85 warmup ticks and 20-tick blocks. It exercises older bodies without a shoreline. The difference was negligible, and both versions wrote the same 134,553,988 bytes.

### Live browser

A separate check ran the ordinary 1440 × 900 Natural viewer in private Chrome sessions with seed 1321. The worker timed the same tick windows in each build, including scheduling and display delivery. The runs in each pair had matching final checkpoint digests.

- At 12× and 4× playback, each trial delivered 159 packets across ticks 101–260. The old build ran at 15.42 and 14.41 ticks/s. The new build ran at 18.81 and 18.28 ticks/s.
- At 8× and 1× playback, each trial delivered 239 packets across ticks 181–420. The old build ran at 33.03 and 32.29 ticks/s. The new build ran at 40.37 and 46.93 ticks/s.
- At 8× and 4× playback, the old build delivered 183 and 359 packets across ticks 181–540. The new build delivered 179 in each run. The clock's existing 30 Hz limit at high speed can switch from every second tick to every tick as a world slows. Use the fixed 180-packet comparison above to isolate the change.

An early prototype appeared faster while sending just 14 frames in that last window. A timer firing during an asynchronous display could queue a second clock and increasingly delay the return of frame buffers. The worker now holds its scheduled slot until the pending tick starts. The low-frame runs were discarded. A regression test reproduces the timing conflict without relying on host speed.

An independent check on the local server at 8× with 4× playback measured 54.04 ticks/s and 25.22 delivered snapshots/s over ticks 136–496. The 95th percentile interval between snapshots was 48 ms. Pause took 18 ms. This run checks responsiveness and has no paired baseline.

## What moves off the main simulation thread

- The drift workers sample the static Tidelands shoreline and wrapped fluid addresses underneath the cells while the simulation indexes contacts. They use double precision and the existing interpolation. A late answer, a changed position, or a changed mesh falls back to the original lookup. Bodies still act in order. Food, sight, contact, current velocity, dye and other changing inputs are read at the original points in the simulation.
- Local energy accounting reads inherited chemical and surface properties once per body. It avoids calculating available motor work for idle cells, while retaining maintenance and the cost of retracting a fang. The normal 60 Hz muscle rise and release factors reuse the exact exponential results. Other timesteps retain the original formulas.
- In an isolated live browser session with parallel water and rules 176 or later, a WebGPU pass reads the published velocity and dye planes while the CPU prepares geometry. It also packs light, nutrients, food scent and relief. The output goes directly into the viewer's recycled map buffer. The original CPU encoder remains available for synchronous consumers and fallback. Older rules, recordings and background runs keep their existing formats.
- Dye bytes use nearest-even rounding. Nutrients use a table of exact float32 decision boundaries. The CPU resolves light, speed and scent near half-byte boundaries and applies the original reef shading. An overflowing correction buffer triggers a full reference encode. The shader cannot write the water state. Failure of the optional map pass disables that pass, while loss of the water device still stops the run.

The GPU path uses additional memory for shared inputs and GPU staging. The persistent buffers total about 25 MiB at 8× and 56 MiB at 12× per active world, scaling with area. The first frame also includes shader setup. These runs do not establish a speedup on every adapter or in every mature ecosystem. The remaining CPU cost includes sensing, motor decisions, contact resolution and deformable-body physics.

## Reproduce the controlled comparisons

Use two trusted source trees and Chrome with hardware WebGPU. Run the benchmark from the newer checkout. The example requests exactly one full packet per two ticks at 8×.

```sh
node scripts/bench-restored-worlds.mjs --seed 1321 --scale 8 --rules 180 \
  --warmup 180 --ticks 360 --block 20 --parallel --pack-every 2 /path/to/checkpoint-460 .
```

Omit `--pack-every 2` to time the simulation alone. Use `--pack-every 1` to request every frame. For a saved world, replace the seed, scale and rules arguments with the path to the save. The paired benchmark rejects different save digests, missing workers and mismatched frame counts.

```sh
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=2 node-harness/tests/{benchRestoredWorlds,cellSampling,localMuscleEnergy,mapCompute,observatoryWorker,parallelDrift,parallelFlow,tidelandFlow}.test.mjs
```
