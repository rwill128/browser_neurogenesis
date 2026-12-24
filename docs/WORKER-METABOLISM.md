# Metabolism on persistent workers

## What changes between ticks

The two workers that integrate bodies also calculate the cost of keeping cells alive. Each worker uses the location it already computed for drag to read depth, nutrients and exposure to land. The cost reflects pressure tolerance, acclimation, material in storage, the state of a fang or spine, coating, and resistance to dyes. An eye's receptor cost still depends on the living organ layout.

Each body keeps its metabolic inputs beside its spring layout. Acclimation changes every tick. The membrane and recycling genes can stay in place until they change. Workers cache the cost of maintaining pores, the recycling rate and capacity, and resistance for each cell. The next balance of recycled material lives in shared memory, so a creature crossing to a different worker keeps that balance. The row costs 96 bytes per cell and the header adds 120 bytes per planned body, before private caches and spare capacity. Only occupied sites need a price.

A worker calculates how much recycled material the cell will have if the tile supplies the entire request. The simulation still accounts for actual births, wounds, local reserves and competing demands in order. A cell that loses supply gets its balance recalculated. The next opening corrects any disagreement before the worker uses the stock. The host checks prices before use, so a change to one nutrient tile need only affect the bodies drawing there. An edit to a membrane gene invalidates that body's prices. Missing, late and ineligible results use the existing local calculation. Repeated use of a stale balance would amplify an error across generations.

The sunlight worker now retains its own regional climate clock. It computes local light for photosynthetic cells and links alongside competition and shade. A harvest still uses the live light supply. A moved collector or changed clock takes the ordinary light path. The water worker also computes the nutrient map's current arrows during WebGPU readback. This uses the three existing helpers, the same GPU kernels, and the same display rate and resolution.

## What the comparisons control

I used the [Archipelago reconstruction](HEADLESS-CHROME.md) from tick 1,920, seed 1467904446, Adaptive rhythms, rules 204, with 189 organisms, 2,618 cells and 3,301 springs. It differs from the screenshot by one birth and one death. Chrome 159 used Apple hardware WebGPU in a private profile on the M5 Max. The comparison build was [checkpoint 493](https://github.com/rwill128/browser_neurogenesis/commit/7fb26cac9e06b82703272366240cbcc0971dede9). Other applications were running, so the comparison uses measurements from this session.

The viewer ran the natural map at 1,721 × 963 CSS pixels and 2× pixel density. Every pass restored the same input, selected 4× playback and warmed for 250 ticks. I timed 600 completed ticks from 2,170 to 2,770 including WebGPU completion, with rendering enabled throughout. Each launch measured two separate passes. The final launch order was 493, 494, 494, 493, 494, 493, 493, 494. Each pooled rate divides total completed ticks by total elapsed time.

| Rendering enabled | 493 | 494 |
| --- | ---: | ---: |
| Total time for 4,800 ticks | 37.581 s | 37.797 s |
| Ticks/s | 127.72 | 126.99 |
| Fastest 600-tick run | 135.8 | 138.2 |
| Slowest 600-tick run | 116.0 | 114.8 |
| Mean time per tick | 7.83 ms | 7.87 ms |
| Display snapshots per second | 27.06 | 27.01 |
| Time preparing one snapshot | 2.45 ms | 2.38 ms |

**The worker version showed no measurable improvement in the rendered viewer.** The pooled difference was −0.57%, much smaller than the run-to-run variation. It delivered 52.9% of the target, about 2.12 simulated seconds per wall second. The two builds used the same fast-forward display schedule. Snapshot counts measure world packets sent to the renderer. Screen refreshes can occur independently.

All 16 passes ended with 190 living organisms, 31 births and 32 deaths during measurement, with zero physics removals. The 16,769,416-byte ending checkpoints matched, SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`.

| Session pair in chronological order | 493 ticks/s | 494 ticks/s |
| --- | ---: | ---: |
| 1, old first | 116.0, 123.4 | 114.8, 125.5 |
| 2, new first | 127.3, 134.9 | 123.3, 135.4 |
| 3, new first | 123.5, 135.8 | 127.7, 124.8 |
| 4, old first | 128.4, 135.2 | 129.2, 138.2 |

## What I tried

The first implementation looked up cell locations a second time and sent local water readings with each job. It ran at 151 versus 153 ticks/s in a solver comparison. Direct access to shared fields removed that second lookup. An intermediate implementation refreshed the entire body recipe on every dispatch. In sixteen rendered passes that version averaged 100.3 ticks/s versus 104.4 for 493. Keeping the stable inputs resident instead gave 142.9 versus 141.3 ticks/s in a separate comparison between the two prototypes without the viewer.

The map change alone reduced time to assemble a snapshot from 2.77 to 2.67 ms in one matched test that requested a packet every second tick. The two builds supplied 280 packets each. That measurement excludes the browser drawing the snapshots.

## How much work stayed on workers

For the standalone comparisons, I alternated builds every 40 ticks in a single benchmark and reversed which one started in a second benchmark. Each build warmed for 220 ticks and ran 800 timed ticks per comparison. The original averaged 159.73 ticks/s, the new one 160.34. The advantage changed sign between the two comparisons. At the 95th percentile the new build took 7.67 and 7.66 ms per tick. Both builds reached tick 2,940 with identical saves, 190 organisms, 2,775 cells, 3,516 links and zero physics or unknown removals.

Across 1,020 ticks including warmup, each new run recorded the following counts.

| Work in the 4× replay | Count |
| --- | ---: |
| Cell updates sampled by workers | 2,774,704 |
| Worker prices accepted at payment | 2,557,967 |
| Recycled balances carried forward without a correction | 2,298,716 |
| Cached resistance costs | 2,392,731 |
| Individual prices rejected after the body passed validation | 0 |

Workers supplied 92.2% of sampled prices. The cache counters measure reuse on eligible bodies before individual price checks. A growing or otherwise ineligible body can go directly to local accounting. The gap between the first two rows includes these bodies. I used targeted tests for rejections after dispatch. Those tests change nutrients, depth, coating, recycled stock, dye genes, fang deployment and tissue type, and compare the account with a serial twin. Separate tests cover a depleted tile and a cell that spent material on renewal.

A separate 4× Tidelands replay started at tick 12,000, seed 17. After 150 warmup ticks, a 480-tick comparison gave 54.4 ticks/s on 493 and 55.9 on 494. Workers priced 3,102,779 of 3,576,210 sampled cell updates. The saves matched at 477 organisms, 5,840 cells, 8,048 springs and zero physics or unknown removals. One pair is insufficient to establish a scaling advantage.

A movement control restored the Archipelago save and ran 48 ticks on each side of a save and reload. Worker physics handled 5,246 of 6,918 body updates producing thrust. The motion census, total energy and cumulative exhaust matched a control with springs solved on the simulation thread. The separate hardware suite passed all 79 tests. I checked opening and ending screenshots from an additional rendered run. The local captures are `artifacts/perf494/opening.png` and `ending.png`. This additional run is excluded from the timings.

## Where to look next

A separate 900-tick Chrome profile put the energy budget at 14.0% of active simulation-thread samples, compared with 14.7% on 493. Checking and spending energy, running motors and maintaining joints still take place on that thread. Physical updates accounted for 10.2%, fang resolution including circulation 9.7%, reef updates 8.2% and rebuilding the interaction grid 6.5%. Those percentages include time spent in child functions. The mean wait after CPU work for the GPU to finish was 0.307 ms per tick. The rest of the water solve overlaps other work.

A tick at 240 ticks/s gets 4.17 ms. The rendered run needs to save about 3.71 ms per tick. Even the standalone simulation needs to save 2.07 ms. Dropping every bit of packet preparation would save only about 0.51 ms per rendered tick in this run. The measurements rule out display packing alone as a solution.

The next trial should move a whole body's work across the thread boundary once. Give one worker ownership of local balances, actuator costs and spring integration for the same tick. Return the resulting pose, impulses and material requests together. Keep shared claims, wounds and births ordered and account for the cost of replaying a body after changed inputs. Compare against this replay and the crowded Tidelands one before making that the default.

## Reproduce the measurements

The input is private. Its SHA-256 is `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. Local output lives in `artifacts/perf494`. Use a clean 7fb26cac tree for BASE, with Playwright available to both builds. Run the viewer commands in the order above. Swap paths on the second simulation comparison.

```sh
SAVE=artifacts/perf492/1920.ngz
node "$BASE/scripts/bench-rendering.mjs" "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/bench-restored-worlds.mjs --parallel --warmup 220 --ticks 800 --block 40 "$SAVE" "$BASE" .
node scripts/bench-restored-worlds.mjs --parallel --warmup 150 --ticks 480 --block 40 artifacts/pursuit491/after/w17.json.12000.ngz "$BASE" .
```
