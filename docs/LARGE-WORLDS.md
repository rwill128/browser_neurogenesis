# Measurements on connected worlds

These runs use the full organism model at every distance. All cells, springs, nervous systems, rock contacts, food, flowing pigment, pollen and seeds keep advancing outside the viewport. A snapshot of geometry and textures lets the camera draw a completed tick while a dedicated worker computes the next one. The viewer can discard a superseded snapshot. The physics engine still computes every tick.

## Throughput and responsiveness

Tests used seed 1321, Tidal Basin, an Apple M5 Max, Node 24.24.0 and Chrome 159.0.8154.108. The baseline is [checkpoint 05](https://github.com/rwill128/browser_neurogenesis/commit/88f7576). The comparison is [checkpoint 20](https://github.com/rwill128/browser_neurogenesis/commit/cfeaca83488d9fcb19adb7a2583a13af305eea73). Other experiments shared this machine, and thermal and scheduling variation can affect short trials.

| Workload | Baseline | Checkpoint 20 |
| --- | ---: | ---: |
| 8× CPU, 42 ticks, mean elapsed | 12.73 s | 8.16 s |
| 8× WebGPU during continuous zoom, simulation ticks/s | 6.65, 7.14 | 8.99, 8.79 |
| 8× WebGPU, 95th percentile time between camera frames | 237.5, 219.3 ms | 17.7, 17.7 ms |
| 16× WebGPU during continuous zoom, simulation ticks/s | 1.63 | 2.20 |
| 16× WebGPU, 95th percentile time between camera frames | 926.4 ms | 18.2 ms |

At 8× the CPU trials used the old, new, new, old order. Timing covers the step calls, excluding construction and digest computation. Elapsed times were 13.375, 8.375, 7.939 and 12.083 seconds. This gives **56% more CPU ticks per second**. At ticks 10, 20, 30, 40 and 42, all four runs agreed on a SHA-256 digest of sampled organism and neural state, particle and carrier positions, and seven physical fields. The tick-42 digest was `1edea135325ddbeabcd9b185053d20d380286e851470bd0519ad138472cc832b`. The sample does not cover every hidden variable. Other tests compare whole serialized worlds across a pause and resume, and individual original and optimized calculations.

Browser trials measure the running app with WebGPU water and WebGL2 rendering. The 8× comparison alternated versions as above, with at least 42 measured ticks. The 16× pair used at least 24. Frame time measures animation callbacks while the camera zooms every frame. A smooth camera can still be showing the same organisms while the next tick computes. A pause takes effect at a complete tick boundary. At 16× one such pause took 668 ms. A simulated second takes 60 physics ticks.

At 16× after 20 ticks the packed neural matrix experiment moved JavaScript heap usage from 1,639 to 1,161 MiB. Including backing buffers, the measured total changed from 1,826 to 1,839 MiB. This leaves more space below the heap limit, but a growing world can still exhaust memory. On the older 8× archive at tick 1,200, the same metric fell from 1,065 to 950 MiB.

## Reproduce the comparison

From this checkout, use the benchmark scripts with two isolated source trees. Use a new directory for each archive. Run the two CPU commands again in reverse order. The browser benchmark needs Chrome and the Playwright dependency described in the README.

```sh
mkdir -p artifacts/before05 artifacts/after20
git archive 88f7576 | tar -x -C artifacts/before05
git archive cfeaca8 | tar -x -C artifacts/after20
node node-harness/bench-world.mjs --scale 8 --ticks 42 --check-every 10 artifacts/before05
node node-harness/bench-world.mjs --scale 8 --ticks 42 --check-every 10 artifacts/after20
node scripts/bench-viewer.mjs --scale 8 --ticks 42 artifacts/before05 artifacts/after20 artifacts/after20 artifacts/before05
node scripts/bench-viewer.mjs --scale 16 --ticks 24 artifacts/before05 artifacts/after20
```

For an established world, pass `--resume FILE.ngz --warmup 5 --ticks 16` to the CPU benchmark. A resumed trial needs a revision with the checkpoint reader. A CPU and a WebGPU run use different numerical solvers and can evolve differently. Compare like backends for equivalence.

## What happened as the population grew

![Tidal Basin at tick 1,200 with 7,084 living organisms](images/basin-1200.jpg)

In a separate 8× CPU experiment, the 3,712 initial organisms shared a continuous 4,800 × 3,520 world. At tick 2,400 there were 7,981 living bodies, 59,503 physical points, 91,921 springs, 11,347 cumulative births and 7,078 deaths. The oldest generation number was 9. The observer first reported a sustained split in the tick-1,560 sample and counted nine at tick 2,400. Another 501 changes were provisional. One short run cannot establish that different branches will coexist in the long term.

Across 15 survey regions, there were 369 body arrivals, 1,923 pollen arrivals and 167 seed arrivals. One region recorded four body arrivals and no incoming seeds alongside 442 local births. A crossing can be repeated by the same individual. This measures traffic and does not prove genetic isolation. Future comparisons should include the survival and reproduction of arrivals, local consumption of energy, and whether predators, mobile grazers and neural tissue persist through changes in resource availability.

## Record from a save

The [headless runner](HEADLESS.md) writes a compressed file you can reopen from **Worlds**. With Chrome, Playwright and FFmpeg installed, render a continuation directly from that file.

```sh
node scripts/record-basin.mjs --resume FILE.ngz --camera reveal --seconds 5 --fps 30 --out artifacts/reveal.mp4 --metadata artifacts/reveal.json
```

The first frame uses the checkpoint tick plus any `--start` warm-up. Supply `--follow ID` to track a specific living organism. The camera favors a surviving parent or offspring after death. At the default cadence two full steps separate consecutive frames. This reconstructs a continuation from the checkpoint. Later manual interventions are not stored in the earlier checkpoint.

A test recording followed organism 5898 from tick 1,200 through 1,498. It held a rock at ticks 1,200, 1,260 and 1,320, released by 1,380, held again at 1,440 and was free at 1,498. Its learning update count grew from 72 to 102. A causal claim about learning would require a controlled comparison with the same policy frozen.
