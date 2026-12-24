# How close is 4× Archipelago to 240 ticks/s?

The [checkpoint 494 comparison](WORKER-METABOLISM.md) covers the next experiment with persistent worker metabolism and repeats the rendered benchmark against 493.

Checkpoint 493 reached **123 ticks/s with the viewer open** and **152 ticks/s in the standalone simulation benchmark**. At 60 ticks per simulated second the visible run advanced about two simulated seconds per real second. The 4× speed control requests 240 ticks/s, which leaves 4.17 ms for a full tick. We still need to save 3.97 ms with the viewer open.

## Matched runs

I restored the [checkpoint 492 reconstruction](HEADLESS-CHROME.md) at tick 1,920 for every comparison. It has seed 1467904446, 4× Archipelago, Adaptive rhythms, rules 204, 189 living bodies, 2,618 cells and 3,301 springs. The original screenshot and the reconstruction differ by one birth and one death. All measurements here are from private Chrome 159.0.8154.113 sessions on the same M5 Max, with hardware WebGPU, one water worker and two helpers.

| Workload | 492 ticks/s | 493 ticks/s | Change | 493 ms/tick |
| --- | ---: | ---: | ---: | ---: |
| Actual viewer, 4× speed, natural map | 116.9 | 122.8 | +5.1% | 8.14 |
| Same app with rendering off | 137.9 | 147.1 | +6.6% | 6.80 |
| Standalone simulation in Chrome | 142.5 | 152.1 | +6.7% | 6.57 |

Each rate is total completed ticks divided by total elapsed time. For the viewer I ran 493, 492, 492, 493 in order. Each session ran once with rendering and once without, always from the original save. Each pass warmed for 250 ticks and timed 600 at 1,721 × 963 CSS pixels and 2× pixel density. Visible 493 passes reached 123.6 and 122.1 ticks/s. The viewer still requested snapshots at the same rate. The new build delivered 262 in 9.77 seconds and spent 0.57 ms per tick packing them. All eight passes ended at tick 2,770 with the same 16,769,416 bytes, 190 living organisms and no physics removals during measurement.

The standalone test drives the solver directly, including the wait for WebGPU. I alternated builds in 40-tick blocks, then reversed their order for a second comparison. Each build warmed for 220 ticks and ran 800 timed ticks in each comparison. The two 493 runs reached 153.1 and 151.1 ticks/s. The slowest 5% of ticks started at 8.05 and 8.25 ms. All four final saves matched at tick 2,940 with 190 bodies, 2,775 cells, 3,516 links, 91 cumulative births, 77 deaths and zero physics or unclassified removals. These short replays measure throughput on this workload. They cannot establish long-run population health.

## Where the time went

The workers already calculated water drag for almost every cell. The expensive part was that many of their subsequent spring solves were discarded. In this world a neighbor's force frequently survives into the next tick. Workers used to start with zero force and the host rejected the result. They now use the actual opening force and the host checks it again before accepting a pose or any wakes. Each worker also finishes the next body due to move first. A changed load, injury or late answer still leaves the real solve to the host.

Across 1,020 ticks including warmup, workers completed the full spring solve for **2,229,427 of 2,774,704 sampled cell updates** in each new run, up from 58.9–59.1% to 80.3%. Late motor results fell from 2,778 and 2,006 to zero. A gripping swimmer can use that solve in open water. Where it can land, distinct grip and thrust power still require separate treatment. A motor can reuse the water worker's mass-weighted translation when the sensory sample is still valid.

The sunlight scheduler used to require 512 organisms. This population had over 1,500 collectors including photosynthetic links. It now qualifies by collector count alone. Workers supplied 1,676,121 harvests over the 1,019 batches after the first census. The host still settles local budgets, bite transfers, competition for particles and reproduction in order. It reuses the opening food coordinates gathered for vision, avoids repeated work on link maintenance and checks fewer reef buckets on short interior sweeps. No physics substeps, sensors, biological updates or areas of the world were removed.

I compared worker integration with a control that solved all springs on the host. In the first 128 ticks with a save and reload at the midpoint, 7,119 of 9,303 body updates producing measurable thrust used worker physics. A second run in fresh 8× Tidelands covered 16,723 of 17,976 powered updates. Both matched their controls on the mid-run and final motion census, total energy, jet and swimmer counts and cumulative exhaust.

## What still limits speed

A separate 800-tick Chrome profile measured 0.318 ms per tick waiting for water after the CPU step, or 4.8% of total elapsed time. The GPU runs concurrently, so that figure measures only the exposed wait. Moving nutrient and scent transport ahead of rock contacts would sample food at the wrong positions. This checkpoint keeps WebGPU on water, dye, dissolved fields and display maps. It adds no GPU kernel or extra threads.

On the simulation thread, movement preparation took 22.9% of active samples, including 14.7% in the energy budget. Physical integration took 9.4%, including 4.3% checking and applying worker results. The fang pass took 10.0% including circulation, reef updates took 8.2%, and rebuilding the interaction grid took 6.3%. These are inclusive CPU samples. The workers have separate profiles. An early 360-tick trial on the original build with one through four CPU helpers showed no consistent benefit above two. Additional helpers split the same small jobs and leave the serial work in place.

A separate 4× Tidelands save from [the pursuit study](PREY-PURSUIT.md) illustrates the remaining scaling problem. I started seed 17 at tick 12,000, warmed for 150 ticks and measured 480. The two builds reached 49.3 and 50.9 ticks/s respectively, even though the workers' share of complete spring solves rose from 50.6% to 70.1%. Both ended with the same saved state, 477 bodies, 5,840 cells and 8,048 springs. This was a single paired trial.

The next experiment should give workers a longer uninterrupted job. Start with the cost of maintaining each cell in its local water, including depth, nutrient supply and recycled material. Keep those inputs beside the worker's mesh and compare the cost of refreshing them against the CPU time saved. Only then extend that path to the motor budget. Final competition over a meal or a damaged joint still needs a consistent result for both participants.

## Reproduction

The private input was `artifacts/perf492/1920.ngz`, SHA-256 `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. The raw local timings and CPU trace are under `artifacts/perf493`. With that file or another comparable WebGPU save, set BASE to a clean tree of 2a536632 with Playwright available to both trees. Replace 1920 with the save's opening tick. Run the standalone comparison again with the paths swapped and repeat the viewer passes in reverse build order.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-restored-worlds.mjs --parallel --warmup 220 --ticks 800 --block 40 "$SAVE" "$BASE" .
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,off
node "$BASE/scripts/bench-rendering.mjs" "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,off
node scripts/check-worker-motion.mjs "$SAVE" --ticks 64
node scripts/check-worker-motion.mjs --scale 8 --ticks 48
node scripts/profile-browser-world.mjs "$SAVE" --out artifacts/profiles --parallel --warmup 220 --ticks 800 --interval-us 540
```
