# How much faster can one population run?

The local launcher now starts **Parallel WebGPU** automatically when the browser supports shared memory and WebGPU. Look for **WebGPU · +3 workers** beside the tick rate. Uncheck **Parallel WebGPU** in **Start a world** to use less memory. The option travels with the tab across loads. The world file stays portable to a regular WebGPU session. [See the comparison with adaptive rhythms](ADAPTIVE-RHYTHMS.md#one-world-on-three-helpers).

The [two-world test](CONCURRENT-WORLDS.md) found spare capacity. The first test inside one world gained about **5%** in repeated runs on an established 8× Archipelago. A small 4× world sometimes ran slower. Leave the option off when memory is tight or extra workers cost more than they save.

## What ran concurrently

- One helper runs the full existing WebGPU pipeline, including pressure passes, dye, nutrient and chemical transport. The CPU works on bodies while the helper submits commands and publishes the next velocity and color planes into a second set of buffers. The active set changes only after the synchronous tick. The following step waits for both water and dissolved fields.
- Up to two more workers integrate loose food using the existing particle code. They read shared water velocities, the same per-particle random counters and double-precision inputs. Old positions stay available throughout feeding. An eaten particle takes the usual removal path. A partial bite keeps its reduced radius and remaining energy. Radius affects drift at solid walls only, so this path requires periodic water and rules 108 or newer. Newly shed material still moves on the tick it appears.
- The original simulation worker visits every animal in order. A later eye can see a neighbor's new position. A later mouth may find an empty patch. Each neural update, spring, collision, grip, birth, death and off-camera region remains active.

A late batch loses its turn. The ordinary loop computes those same movements, and no worker can reuse unfinished output. Browser isolation comes from the local launcher. Unisolated pages and the single-file edition keep their ordinary engine. A failed GPU helper startup leaves the original device in place. If that helper fails after taking ownership, the simulation stops and rejects incomplete saves. Restart from the last complete save.

Two water snapshots plus the dissolved field staging areas cost roughly seven extra Float32 planes compared with the ordinary active solver. At 16× that's about 63 MiB plus sparse deposits, particle scratch and worker heaps. Switching briefly requires two GPU devices.

## Matched engine trials

Chrome 159 on an 18-core M5 Max, hardware WebGPU on Metal. The [per-block timings](data/single-world.csv) include slow intervals. The browser advanced one world at a time, rotating which copy went first. Every copy received the same number of warm-up ticks and measured ticks. Timers include worker communication, idle time, CPU simulation, GPU work and readback. They exclude setup, rendering and writing checkpoints.

| World | Measured ticks after warm-up | Ordinary ticks/s | With 3 helpers | Change | Faster blocks | Compared bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Archipelago 4×, rules 146 | 4,931–5,250 | 100.08 | 93.97 | −6.1% | 24/32 | 39,019,987 |
| Tidal Basin 4×, rules 147 | 81–320 | 33.12 | 34.75 | +4.9% | 42/48 | 105,692,921 |
| Archipelago 8×, rules 140 | 6,101–6,240 | 50.96 | 54.90 | +7.7% | 30/32 | 102,723,034 |
| Archipelago 12×, rules 147 | 61–180 | 13.34 | 13.54 | +1.5% | 42/60 | 230,717,179 |
| Archipelago 16×, rules 147 | 49–144 | 9.52 | 9.84 | +3.3% | 39/48 | 387,766,638 |

At 16×, mean time remaining at the water barrier fell from 3.14 to 1.34 ms. The full tick still took 101.67 ms with helpers. Time at the barrier measures only the remainder after overlapping computation. The 4× Archipelago spent several consecutive blocks at roughly four times the typical tick duration in both schedules. A few more slow blocks outweighed the candidate's more frequent small wins. Background work and scheduling were uncontrolled. The density, rules and ages differ across these worlds.

Two more tests of the same 8× save reversed the order of the one- and two-drift-worker variants. Over ticks 6,081–6,260, the original averaged 42.37 ticks/s across both runs, one drift worker plus water 44.39 and two plus water 44.49. Two drift workers plus water won 145 of 180 two-tick blocks. These averages divide all measured ticks by all elapsed time.

In a separate 4× Tidal Basin trial over ticks 71–214, the original ran at 42.52 ticks/s. With the water helper and **1, 2, 4, 8 or 16** particle workers the results were **46.06, 45.27, 44.22, 44.88 and 44.80**. Every particle batch finished in time even with one worker. Allocating more cores to the same work did little once its cost fit inside the creature pass.

### Fidelity checks

All 20 candidate comparisons across the first eight trials matched every byte of the corresponding uncompressed checkpoint. A separate 110-tick audit of the 4× Archipelago also matched 172,665 particle updates directly, comparing both position and velocity components, age and remaining life. Tests check individual updates, partial and missed batches, intermediate saves, brushes, queued forces, growth of the deposit buffer, reload on the ordinary solver and worker failures. Agreement applies to tested trajectories on the same hardware backend. It does not guarantee identity between different GPU implementations or with the CPU water solver.

### Reproduce

Use Node 24 and Chrome with hardware WebGPU. The local launcher's address is also used by the viewer benchmark. For fresh worlds run the following commands from the repository root.

```sh
node scripts/bench-single-world.mjs --habitat basin --scale 4 --modes w2,d2,w0 --warmup 80 --ticks 240 --block 5
node scripts/bench-single-world.mjs --habitat basin --scale 4 --modes w1,w2,w4,w8,w16 --warmup 70 --ticks 144 --block 2
node scripts/bench-single-world.mjs --scale 12 --warmup 60 --ticks 120 --block 2
node scripts/bench-single-world.mjs --scale 16 --warmup 48 --ticks 96 --block 2
BASIN_TEST_WEBGPU=1 node --test node-harness/tests/parallel{Drift,Flow}.test.mjs
```

The runner always includes the ordinary schedule. In the CSV and commands, `w` assigns water to a helper and `d` leaves it on the world thread. The number selects additional particle workers. Compare the [first controller save](CONCURRENT-WORLDS.md#reproduce) and the [rules 140 study](ARM-DIVISIONS.md), seed 8053 at tick 6,000, using their actual file paths.

```sh
node scripts/bench-single-world.mjs --resume "$SAVE4" --modes w0,d2,w2 --warmup 100 --ticks 320 --block 10
node scripts/bench-single-world.mjs --resume "$SAVE8" --modes w0,w2,d2 --warmup 100 --ticks 140 --block 5
node scripts/bench-single-world.mjs --resume "$SAVE8" --modes w1,w2 --warmup 80 --ticks 180 --block 2
node scripts/bench-single-world.mjs --resume "$SAVE8" --modes w2,w1 --warmup 80 --ticks 180 --block 2
```

## What reached the screen?

A separate live Chrome test opened a fresh 8× Archipelago at 4× playback with a steady camera. The same launcher served the ordinary, parallel, parallel and ordinary sessions in that order. The engine and renderer together delivered **43.8 → 45.4 ticks/s**. All four drew about 60 frames/s. Pressing pause took 17 ms in the ordinary sessions and 34 ms in the parallel sessions. These short runs measure different visible intervals and do not establish a long-term rate.

| Helpers | Displayed ticks | Elapsed seconds | Ticks/s | 95th percentile frame gap, ms |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 9–255 | 5.594 | 43.98 | 18.04 |
| 3 | 9–250 | 5.329 | 45.23 | 18.11 |
| 3 | 9–264 | 5.594 | 45.58 | 17.90 |
| 0 | 9–253 | 5.595 | 43.61 | 17.75 |

Run the following with the launcher serving port 8754. Omit `--parallel` for the control.

```sh
node scripts/bench-viewer.mjs --port 8754 --habitat archipelago --scale 8 --speed 4 --ticks 240 --steady --parallel
```

## Checking against an earlier engine

Running the control and candidate from the same checkout can miss a regression shared by both. The optional `--expected` argument requires both the byte comparison and a match to the uncompressed archive from an independent run. The reference below came from the six complete saves in the [earlier simultaneous-world experiment](CONCURRENT-WORLDS.md).

```sh
node scripts/bench-single-world.mjs --resume "$SAVE4" --modes w2 --warmup 215 --ticks 930 --block 3 \
  --expected 24298f5b40a8015a1857a2446783e1fb24d63d2f58fef642daef8534f04747ee
```

From tick 4,830 to 5,975 the parallel run and its ordinary control matched all 40,145,902 bytes and the earlier engine’s digest. All 1,145 batches finished on time. Over 930 timed ticks the ordinary world advanced at 125.44 ticks/s and the parallel world at 131.32 ticks/s (+4.7%). The parallel world won 277/310 blocks. A deliberately incorrect digest caused the runner to reject a separate four-tick trial. The earlier, shorter 4× slowdown remains in the table because timing varies.

The benchmark snapshots worker counts while the workers are still alive. The first version of the CLI could report zero when it read a live count during serialization after disposal. Timings and byte comparison completed before disposal.

### Testing a wider neural calculation

The forward pass can reuse each input across several independent hidden neurons while keeping all multiplications and additions in the same order for each neuron. A seven-row variant looked faster in isolation across 509 real controller samples. Two tests in full worlds with three helpers used 120 warm-up ticks, 360 measured ticks and alternating blocks of three. The variant won only 44/120 blocks at 4× and 47/120 at 8×. Both final archives matched. The existing two-row loop remains in the app.
