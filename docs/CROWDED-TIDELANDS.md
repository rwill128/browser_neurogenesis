# Performance of a crowded Tidelands save

Checkpoint 474 keeps rules 192. The optimization also applies to existing saves under their original rules. The reference is [checkpoint 473](https://github.com/rwill128/browser_neurogenesis/commit/0743dc14fa2f5aca553013c41c33cf172761c287).

## Measured work

A 4× world at tick 524,628 contained 3,903 organisms, 12,752 cells and 14,903 drifting seeds and pollen grains. A fresh 8× Tidelands world at tick 140 had 702 organisms and 8,976 cells. The smaller map took considerably longer per tick. The two populations differ in history, traits, size and rules. Area alone is a poor guide to cost.

In a separate sampling profile, the simulation thread spent 13.6% of active samples on dye transport in the crowded world and 5.8% in the younger world. Energy accounting and physical updates together accounted for about 29% of the younger world's samples. Waiting for water after the synchronous step averaged 0.41 ms and 0.68 ms respectively. The GPU was already working during the step, so those waits measure only how much work remained at the join.

Three short runs of the live viewer, each repeated in reverse order, checked the two recent fang changes. At 8× on seed 1321, ticks 156–390 ran at 28.2–29.4 ticks/s on checkpoint 471, 26.3–27.3 on 472 and 28.9–29.0 on 473. These versions run different rules. This sample does not isolate the cause of any slowdown in an older running tab.

## Fixed display demand

Hardware Chrome 159 on Apple Metal, Adaptive rhythms, one WebGPU water worker and two drift workers. Each run requested a complete frame every two ticks and waited for the water solver. The timer excludes launch, saving, disk access and drawing. Rates use all measured ticks divided by elapsed time. The 95th percentile includes the tick's display work. Each pair finished with identical uncompressed save bytes by SHA-256, the same number of packets and zero missed particle batches.

| Tidelands world | Timed ticks | End population | Frames per run | Ticks/s before → after | Gain | p95 ms before → after | ms per frame before → after |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4× saved, R187 | 524,689–524,828 | 3,890 | 70 | 9.74 → 10.47 | 7.4% | 115.5 → 107.5 | 14.76 → 14.11 |
| 8× fresh, R192 | 181–540 | 487 | 180 | 35.27 → 36.41 | 3.2% | 35.9 → 34.4 | 5.91 → 5.74 |
| 12× fresh, R192 | 101–260 | 1,475 | 80 | 14.20 → 14.56 | 2.6% | 81.2 → 79.4 | 13.10 → 12.90 |

Both fresh worlds used seed 1321. The saved world used seed 2302696150. Its starting population depended on the overnight run. Reseeding cannot replace the save in this comparison. The 4× and 8× measurements include two pairs each with launch order reversed for the second pair. The 12× result is a single pair, so a change that small may reflect other activity on the machine.

A separate, lightly populated 4× launch of seed 502223776 used the new sequential command with a frame every fourth tick. Ticks 601–1,800 ran at 218.6 and 219.9 ticks/s, essentially unchanged. Both finished with 80 living organisms and the same 10,758,138 checkpoint bytes.

## Live viewer

In a separate private Chrome session at 1440 × 900, the live 8× viewer at 4× speed advanced from tick 180 to 540 twice per build. The comparison included drawing, worker messages and the application's ordinary frame pacing. The test server served static assets without the optional background service. The four runs ended at the same checkpoint as the fixed-demand 8× runs.

| Build | Ticks/s | Draws/s | Total draws | Mean ms to prepare a packet | Mean ms in draw call |
| --- | ---: | ---: | ---: | ---: | ---: |
| 473 | 31.88 | 22.01 | 497 | 6.57 | 1.39 |
| 474 | 32.90 | 21.34 | 467 | 6.39 | 1.40 |

The simulation advanced faster while the viewer showed slightly fewer frames. At fast-forward speeds, finishing a tick just before the 30 Hz deadline can defer display to the next tick. The fixed-demand comparison above separates the solver and packet improvements from this change in drawing frequency.

A second live experiment advanced the fast-forward deadline from the previous deadline, allowing the next frame to recover part of a missed interval. Across two runs of each variant on the optimized build, that raised drawing from 21.80 to 27.48 frames/s and shortened the 95th-percentile gap between draws from 66.7 to 50.9 ms. It also lowered simulation speed from 31.21 to 28.89 ticks/s. Checkpoint 474 therefore keeps the existing display clock. Improving packet preparation remains a way to make smoother motion less expensive.

## What changed

- Dye transport classifies up to twelve water samples around each active cell. Neighbors share the classifications until the end of the pass. Pending colored deposits still go through the full blend. The solver visits bands and faces in the original order, cancels opposing forces, shares finite stock and limits deposits by receiving capacity. Each face has a slot at its left or upper endpoint. A crowded replay saw about 17,305 participating faces per tick. Instrumented trials took about 14.1 ms for the original dye pass and 8.9 ms for the new one.
- The field keeps a four-byte index and a one-byte color mask per water sample. That costs about 2.8 MiB at 8× and 45 MiB at 32×. The larger tables for stock, withdrawals and outgoing faces grow only as active samples need them. Their capacity follows the busiest tick so far. Heap readings after individual runs vary with garbage collection.
- Bodies with worker-computed drift and no jet, swimmer or emitter can use that result directly. They still exchange momentum with the fluid and integrate their full spring mesh. With fewer than eight cells, self-contact tests the swept bounds in place. A withdrawn feeding fang skips projecting a tip. Other attackers can still hit the socket.
- Tissue upkeep uses a lookup for the squared response of each of the 256 possible affinity bytes. A body still samples the water again after moving. If all three channels match, it reuses the hue conversion. Combined food and sensory history scans and simpler growth checks reduce frame preparation work.

Changing grid coordinate reads and wrap checks alone took the crowded run from 9.86 to 9.79 ticks/s and the fresh one from 33.29 to 32.57. That experiment was discarded.

## Correctness checks

In 864 randomized comparisons with the reference solver, all dye planes, pending input buffers, carrier marks and 1,625,924 reported transfers matched. The inputs covered periodic and clamped boundaries, competing colors, pending deposits and scratch reuse. A permanent regression test grows the tables twice, switches to a tiny active patch and repopulates it with new colors at the same tick number.

The display checks compared twelve whole packets at ticks 0, 1, 3 and 19 on R111, R134 and R192, including selected detail and raw buffers. The Chrome hardware tests checked WebGPU maps against CPU bytes, parallel particle motion, and restored water and cell samples on both sides of the shore.

## Repeat the measurements

Use Chrome with hardware WebGPU, Playwright Core available to Node, and a local checkout of the reference commit. Run from the candidate tree. The sequential option releases one browser before opening the next, which keeps the two copies of a large world out of memory at the same time. Swap the source paths on a second pass to reverse the launch order.

```sh
node scripts/bench-restored-worlds.mjs --sequential --parallel --pack-every 2 \
  --warmup 180 --ticks 360 --block 360 --seed 1321 --scale 8 --rules 192 \
  /path/to/checkpoint-473 .
node scripts/bench-restored-worlds.mjs --sequential --parallel --pack-every 2 \
  --warmup 60 --ticks 140 --block 140 /path/to/world.ngz /path/to/checkpoint-473 .
```

Omit `--pack-every` to measure the solver alone. Without `--sequential`, both browsers stay open and alternate which goes first in each block. A mismatched final save, frame count or worker count invalidates the comparison.
