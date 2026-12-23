# Larger browser worlds and parallel creature updates

Checkpoint 462 adds **32×** to the Tidelands and Archipelago size menus. At 19,200 × 14,080 units, a 32× world has 78% more area than 24× and 16 times the area of the default 8× world. It starts with 11,264 organisms. Density, field resolution per unit of distance, the physics clock and the rules for admitting offspring stay the same. There is no distance cutoff around the camera.

**32× is experimental.** Chrome can run short of heap as a population grows. The tests here used a 64 GiB Apple Silicon Mac. On this machine the 32× Tidelands test took about 0.42 wall seconds per tick with a viewer. One minute of simulated time at that pace takes about 25 minutes. Save a running world before replacing it. Larger runs can use the [Node host and linked viewer](HEADLESS.md).

## What changes in new worlds

Rules 181 give all animals a common view of the world before anyone starts moving or eating. Two creatures can see the same particle. The first mouth to reach it can consume it, and the next mouth gets only what is left. The old update order gave animals later in the loop a view of earlier animals after those animals had moved. Saves through rules 180 retain that order.

- **Vision.** In Adaptive rhythms and Genetic rhythms, each organism refreshes its image every three ticks. Its ID determines the phase. Signals can be up to two ticks old, or about 33 milliseconds of simulated time. New eyes get an immediate first scan. Pigment, power loss and dye chemistry still update each tick. A held image never counts as a fresh sighting. Full neural control keeps a new image every tick because it estimates motion from consecutive readings.
- **Search.** Two existing workers look for loose food and other bodies. The simulation thread resolves optical sensitivity, occlusion by rocks, intervening dye and competing seeds. If the nearest six candidates are all blocked and more are possible, the thread searches the full neighborhood. Wrapped views use the existing seam search.
- **Motion.** In Tidelands, workers compute mass-weighted translation, rotation, water carry, drag and the wake of each cell from the published water field. Motors, grips, spring integration and wake deposits stay on the simulation thread. A changed mesh, grip or velocity invalidates the prediction for that body. Late batches are discarded. The same formulas run locally during fallback.
- **Control.** The rhythm controller advances each motor and grip clock during preparation. It can skip combining visual signals on a tick with no new command and no muscle to drive. A power outage can still interrupt a held command. The reinforcement learning schedule follows actual decisions.

The two helpers also continue to advance drifting food. A third worker drives WebGPU fluid simulation. Shared-memory workers require the local launcher with cross-origin isolation. The serial paths use the same rules. There is no new launch parameter.

## Measurements

Each pair used separate private Chrome processes on the same WebGPU adapter, Tidelands seed 1321 and Adaptive rhythms. Only one process stepped at a time. Order reversed between blocks. The measurement includes the full world step and the wait for fluid completion. It excludes rendering, frame packing, startup, census and file operations. Average living cells are estimated from censuses at block boundaries. These are short paired measurements, and small differences can vary between runs.

| Size | Ticks timed | Block | Mean living cells before → after | Ticks/s before → after | Gain | p95 ms before → after |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 8× | 141–520 | 20 | 6,268 → 6,270 | 66.44 → 69.14 | 4.1% | 19.22 → 18.05 |
| 16× | 76–205 | 13 | 28,816 → 28,815 | 13.69 → 14.02 | 2.4% | 78.62 → 77.63 |
| 24× | 33–96 | 8 | 65,164 → 65,164 | 5.70 → 5.98 | 4.9% | 188.03 → 182.42 |
| 32× | 25–72 | 6 | 115,947 → 115,947 | 3.06 → 3.25 | 6.2% | 349.16 → 332.01 |

The baseline is [checkpoint 461](https://github.com/rwill128/browser_neurogenesis/commit/85f1ee1569f8d36daa1c37825708daa016d10166). For the 32× row alone, the comparison copy adds 32 to the permitted shelf sizes in `dimensions.mjs`. The earlier browser launcher rejects that size. Both builds ended this window with 116,104 cells and 11,264 organisms. The new workers supplied 5,562,446 cell water calculations. The simulation thread accepted 218,612 eye searches from their candidate lists. The full optical search ran on 11,264 shortlist misses.

The 32× viewer check in Chrome used 4× playback and included camera movement. An early build with parallel sight and water reached 2.37 ticks/s in Tidelands over ticks 13–52, with about 54 animation frames/s. The Archipelago check reached 2.72 ticks/s over ticks 9–30. Frame rate measures drawing and camera response. A new world state arrived only on a simulation tick. The final Tidelands build saved tick 19 to a 317,832,374-byte file, loaded it in a fresh tab and advanced to tick 30 with all three workers. A separate recording followed a bite between #3981 and #10092 and returned to the entire map.

## Biological checks

A separate 32× Tidelands run with seed 1321 checked the world every 50 ticks. It started with 115,716 cells. The first three births were visible at the tick 500 census. At tick 900 there were 4,596 organisms, 50,563 living cells, 300 births and 6,968 deaths. The run had no physics or unclassified removals. It covers initial selection and reproduction. It is too early to infer long-term stability at this scale.

Three additional 4× Tidelands runs each started with 176 organisms. Every 250 ticks the benchmark checked cell positions, implicit velocities, energy, local reserves, particle motion and drifting seeds and pollen. No sampled state was nonfinite. The engine recorded no physics or unclassified removals. Each world had intake from light, particle feeding and predation.

| Seed | Lowest sampled population | Living at tick 10,000 | Births | Deaths | Highest generation |
| --- | ---: | ---: | ---: | ---: | ---: |
| 502223776 | 57 | 148 | 265 | 293 | 8 |
| 1321 | 76 | 250 | 388 | 314 | 8 |
| 7319 | 50 | 119 | 223 | 280 | 9 |

Changed vision timing can alter a lineage's fate. An early comparison on seed 502223776 appeared 38% faster over ticks 1,601–10,000. Its two populations finished at 244 and 148, so that number is excluded from the throughput table. Reproduction over ten thousand ticks is an initial viability check. Long-term diversity and the effect on fast pursuit remain open questions.

## Reproducing the checks

Run from the current checkout with a separate copy of the comparison tree. Chrome and playwright-core are required. Substitute the warmup, duration and block from the table to measure other sizes.

```sh
node scripts/bench-creature-workers.mjs /path/to/checkpoint-461 . \
  --scale 8 --seed 1321 --warmup 140 --ticks 380 --block 20
node scripts/bench-viewer.mjs --port 8754 --habitat tidelands \
  --scale 32 --speed 4 --warmup 12 --ticks 40 --parallel
```

For a single world, record each census as a line of JSON. Change the seed and use `--scale 4 --ticks 10000 --block 250` to repeat the smaller runs.

```sh
node scripts/bench-creature-workers.mjs --observe --seed 1321 --scale 32 \
  --ticks 900 --block 50 > tidelands-32.jsonl
```

The paired command reports survival and intake alongside throughput. Use the viewer command with the isolated local server running. For checks across worker schedules, the sight tests deliberately delay alternate batches. At 8× in Chrome, the new parallel path and a reference copy using the same sight schedule with local searches, water coupling and ordinary motor preparation produced identical 46,055,253-byte checkpoints at tick 360. The rules 180 replay also matched checkpoint 461 across 46,064,841 bytes. These checks help distinguish a late worker changing a result from a deliberate change to the rules.
