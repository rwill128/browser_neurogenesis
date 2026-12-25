# Checkpoint 524 · Attractors and repulsors

New worlds start with **Attractors & repulsors** unchecked in the new-world form. The browser URL option is `fieldOrgans=1`. The runner, recorder, plan audit and rendered benchmark accept `--field-organs` on fresh runs. Eyes, dyes and controllers have their own settings. The switch has no effect on gripping, physical contact, fluid motion, social steering or dye affinity.

The founding pool, floor introductions, mutation, development and pollen crosses all use the selected pool of tissues. A disabled world has no targeting jobs for these organs. The viewer hides the push and pull finder. Checkpoints and recordings include the restriction, and restoring a world retains its own setting. Older worlds retain their original organ pool and timing. Saving an old world and using the new-world form are separate operations.

## Worker changes

- The light worker starts pricing competition while the coordinator indexes cell positions. The spacing and prey searches begin as soon as all cells are indexed, before the food pass.
- A creature worker now carries prior actuator state between consecutive accepted motor turns. It handles coating upkeep, charges muscle work for the pose it solved and computes circulation on that body. Two dispatches per worker let it start the creatures due first while later ones are still being prepared.
- Meals, births and collisions can change reserves or geometry after the worker finishes. The coordinator checks those inputs before accepting a circulation result. A changed body circulates locally. The weapon pass uses the same graph to exclude neighboring cells from self strikes.
- A worker settles competing nutrient claims on occupied tiles during the contact pass. The coordinator applies the published receipts once. If the worker is late, a private fallback settles the same claims while the shared input stays leased. Observers that change the simulation keep the direct path.
- Map preparation overlaps the census and packet construction. Rendering still receives the full geometry and map data.
- When enabled on rules 222, both ends of an attractor or repulsor interaction use the opening pose. Workers find the nearest foreign tissue, including across world seams. Actual effort and tissue condition determine reach. Free ends receive opposite forces together after movement, available to the next movement step. Fixed ends stay put. This intentionally changes encounter timing compared with rules 221, where one body could invalidate another worker's pending solution.

## Does removing the organs save time?

Chrome 159, hardware WebGPU, six creature workers and one water worker, 4× Archipelago, seed 1467904446, normal body size, Genetic rhythms, eyes off, display on at pixel ratio 2 and 4× speed. A separate background simulation continued on this machine. Each run started in a fresh browser. The table follows the same runs in [the measurement log](FIELD-ORGAN-RUNS.csv).

| New world, ticks 250–850 | Ticks/s in two runs | Organisms | Cells | Worker field searches through tick 850 |
|---|---|---:|---:|---:|
| Checkpoint 523 | 119.69, 94.85 | 187 | 2,651 | Performed locally |
| Checkpoint 524, off | 120.81, 100.78 | 186 | 2,621 | 0 |
| Checkpoint 524, on | 129.90, 102.47 | 186 | 2,651 | 381,089 |

Order was previous, off, on, on, off, previous. Changing the pool changes the founders even at the same seed. The off runs had 68 segmented, 66 radial and 52 bilateral animals at tick 850 with no floor introductions. The two default runs accepted 144,442 and 145,936 worker body solves through tick 850. Both settled all 837 dispatched nutrient jobs without a late fallback.

### Matched cost control

A separate private benchmark kept the organs and ordinary upkeep in both worlds. Neither applied any field impulses. One computed the potential forces and discarded them. The other skipped the field work. These are controls only. They cannot be selected in the simulator.

| Order | Work | Ticks/s |
|---|---|---:|
| 1 | Search | 111.95 |
| 2 | Skip | 112.38 |
| 3 | Skip | 137.48 |
| 4 | Search | 140.94 |

All four ended on the same full checkpoint hash with 187 animals and 2,661 cells. The search runs completed 379,835 worker searches through tick 850. The sign of the timing difference reversed. Skipping that work saves computation, but these trials show no reliable increase in simulation speed. They say little about the evolutionary value of the organs.

## Older and denser worlds

The existing [rules 221 reference](WORKER-STEERING.md) has all four body plans, dyes and both organs. Starting at tick 1,920, with 250 warmup ticks, the prior build reached 57.62 and 52.09 ticks/s. This build reached 40.03 and 62.15 in the two inner runs. All four ended at tick 2,770 with the same SHA-256 digest, 282 organisms and 3,942 cells. Late body jobs fell from 7,891 and 8,246 to 4,942 and 4,723 respectively. Wall time was too variable to show a consistent gain.

The separate, instrumented new default reached **43.95 ticks/s** from ticks 2,170 to 2,770. With 280 animals and 4,160 living cells at the end, this interval cost 22.75 ms per tick. Applying body turns and handling births took 6.41 ms, motion setup 3.10 ms, contacts and filters 2.86 ms, grid work 1.80 ms, preparing viewer packets 3.26 ms and waiting for the water worker 0.43 ms. These are wall times on the coordinator with overlapping work on the helpers. Applying body turns alone still exceeded the entire 4.17 ms target. Future work should measure direct consumption of worker-owned state by contacts, births and the viewer before adding more worker dispatches.

This world ended with 97 segmented, 90 radial and 93 bilateral animals. None had been introduced by the floor. From ticks 2,170 to 2,770 light supplied 49.04% of gross intake, eating supplied 47.19% and predation supplied 3.77%. No measured window reported a removal for unstable physics. One seed and a few generations cannot establish whether the three plans will survive long term.

## Verification and reproduction

The complete Node run passed 4,900 tests and skipped 84. Three fixtures needed updates. The local resume test now carries the setting and checks mismatches. Two floor tests pin the original organ pool so seed 17 starts without bilateral founders. All three passed on rerun in a set of 25 feature and recovery tests. Separately, 20 hardware checks and four rules 222 Tidelands hardware cases passed. The local Pages bundle passed the browser smoke test. The 200-frame local recording covers ticks 170–767. The camera pulls back from a group of organisms to show the surrounding islands. Recording speed is independent of the throughput measurements.

```sh
node scripts/bench-rendering.mjs --fresh --dpr 2 --warm 250 --ticks 600 --order on
node scripts/bench-rendering.mjs --fresh --field-organs --dpr 2 --warm 250 --ticks 600 --order on
for arm in search skip skip search; do
  node scripts/bench-rendering.mjs --fresh --field-organs --field-control "$arm" --dpr 2 --warm 250 --ticks 600 --order on
done
node scripts/bench-rendering.mjs --fresh --dpr 2 --warm 2170 --ticks 600 --order on --phases
node scripts/bench-rendering.mjs artifacts/throughput521/G.ngz 1920 --dpr 2 --warm 250 --ticks 600 --order on
```

The CSV uses cumulative worker counters since launch or load. Births, deaths, instability removals and time measurements cover the timed interval. The prior build used for comparison came from [checkpoint 523](https://github.com/rwill128/browser_neurogenesis/commit/83405d1eb5b5576e8d480c4fe05f59af793467f8).
