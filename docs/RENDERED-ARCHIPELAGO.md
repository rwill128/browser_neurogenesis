# Rendered 4× Archipelago at checkpoint 521

With **Genetic rhythms, eyes off and rendering on**, tick 2,170 to 2,770 took 7.88 seconds at the median, down from 9.08. This is **76.16 ticks/s**, a **15.3% gain** over 66.08 on the same machine in this session. At 60 ticks per simulated second the world advances 1.27 simulated seconds each real second. The 4× control requests 240 ticks/s. A tick needs to drop from 13.13 ms to 4.17 ms.

## Comparisons

Seed 1467904446, 4× world, normal body scale, Archipelago. Each trial started a private Chrome 159.0.8154.113 process on an M5 Max, with hardware WebGPU, one water worker and four creature workers. The ordinary viewer was visible to Chrome at 1,721 × 963 CSS pixels and device scale factor 2. Timings include simulation, water settlement, live viewer packets, scheduling and concurrent rendering. The counts below measure simulation ticks. The browser can draw several ticks in one frame.

| Population during measurement | Ticks | Cells | Previous ticks/s | New ticks/s | Gain | Share of 240 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Current, 176 → 187 | 250–850 | 2,380 → 2,725 | 117.81 | 128.32 | 8.9% | 53.5% |
| Current, 251 → 282 | 2,170–2,770 | 3,660 → 3,942 | 66.08 | 76.16 | 15.3% | 31.7% |
| Older reconstruction, 191 → 190 | 2,170–2,770 | 2,667 → 2,779 | 118.81 | 126.34 | 6.3% | 52.6% |

The [individual trials](data/rendered-archipelago.csv) are in execution order. All timing columns ending in `ms` or `Ms` are milliseconds per tick. The last four rows are the separate phase measurements. The first eight rows alternate the previous revision and this one in two balanced blocks, ABBA then BAAB. The old build ran at 65.74–66.88 ticks/s and the new one at 76.03–76.69. An earlier session measured 54.1 on the old build. Using that number would credit this patch with changes in machine conditions.

Each timing window followed 250 warm ticks. The first window starts a fresh world. The later ones load a common save at tick 1,920. The current save has 240 organisms, 3,579 cells and 4,469 springs when loaded. It has no eyes or neurons. The [older reconstruction](ARCHIPELAGO-PERFORMANCE.md) starts at the same tick with 189 organisms under rules 204, Adaptive rhythms and eyes. It differs from the original screenshot by one birth and one death. Each comparison uses a single ruleset and starting state.

## Where the time went

The median simulation step in the busier current world fell from 13.09 to 11.23 ms. Preparing live viewer data took 1.27 ms per tick and waiting for water took 0.45 ms. The step alone exceeds the total budget by 7.06 ms. Keeping rendering on leaves a substantial gap even if packing the viewer data becomes free.

Two extra instrumented runs per revision measured the following phases in that window. These are averages of the elapsed times seen by the coordinator. Workers overlap phases, and the probes have overhead.

| Work per tick | Previous ms | New ms |
| --- | ---: | ---: |
| Body updates and births | 4.722 | 3.402 |
| Movement preparation | 3.009 | 2.835 |
| Contacts and filters | 2.026 | 1.804 |
| Building the contact grid and launching searches | 0.777 | 0.915 |

Most of the gain is in body updates. Copying the target data into the shared grid takes back much of the smaller saving in movement preparation. A separate four-run check kept every other change and switched only the two searches between the coordinator and workers. In order, the rates were 73.63 locally, 74.88 and 75.82 in parallel, then 71.20 locally. All four produced the same final save. That suggests a modest benefit, with only two samples per setting.

The next target is the remaining per-creature work on the coordinator. Keep the opening sensory inputs, motor clocks and command generation alongside the existing worker motion state. Measure handoff cost together with time inside the movement phase. Check late turns, memory and energy withdrawals against the local path. These tests cover a few hundred organisms on one seed and do not establish scaling in dense overnight worlds.

## Changes and limits

- **Movement.** Two existing workers search for nearby prey and spacing partners while water, dispersal and chemistry advance. They use the same selectors as the coordinator and a shared snapshot of the opening grid. They return the winning cells. The turn still applies sensory power, target memory, hunger and steering. Late results, an impaired receptor or a changed preference fall back to the local search. A delayed reader keeps its buffer until it finishes. The motor clock records which cells need a command in anatomy order.
- **Body updates.** A growing limb now sends its changing mass, size, joint lengths and hinge progress to the worker that already holds its mesh. A partial wound can stay there after the coordinator checks for tears, pays for repair once and sends the remaining damage. A tear still resolves in turn order. Worker integration covered 87.3% of cell updates, up from 72.5% including warmup. Completed poses skip the local integrator. The feeding and force pass uses an ordered list of relevant organs. Food, new attachments and births still resolve in order.
- **Physical contact.** Building body bounds also identifies fangs and thorns. Guards and strikes reuse those indices, rechecking activity when the contact happens. A tooth can skip a neighbor whose entire body is beyond reach. Ambiguous contacts, including those across wrapped edges, still test individual cells and links.
- An experimental storage layout for optional joint events added roughly 3 ticks/s in two short comparisons. It also changed the distinction between an absent event and an empty field on restored or regenerated joints. This checkpoint retains the original representation.

## Verification

All 12 ordinary current-world runs and four instrumented runs matched the previous build's complete final save for their respective windows. The busier window included 58 births and 27 deaths. None of the measured runs removed an organism for unstable physics. A separate 48-tick run followed by a save, reload and another 48 ticks agreed with the local integration control on population, energy, coordinates and motor totals.

**Older replay divergence.** Both builds produced the same IDs, ages, cell and spring counts, 31 births and 32 deaths in the measured interval. The two saves were repeatable within a build but differed between builds. Disabling early wound repair alone recovered the previous save. Disabling the growth optimization alone did not. Tracking all 850 ticks showed the first difference in summed horizontal position on organism #120 at tick 2,597. Its energy first differed one tick later. The maximum absolute per-creature energy difference was below 0.00066 units throughout. At tick 2,770 the largest displacement across 2,779 cells was 0.00498 world units. The exact cause within the change in turn order remains open. Longer trajectories can diverge.

The Node suite passed 4,847 tests with 80 skipped. A separate hardware WebGPU group passed 20 tests. The focused checks include a delayed lane, a growing hinge, a pending tear, competing mouths, a foreign force between meals, kin recognition, target memory and contacts across the wrap.

The benchmark now reports controller, eye setting, rules, cell and spring counts at both ends, and the starting worker counters. To repeat the main comparison, use the same tick-1,920 save with both revisions and alternate processes. The local file has SHA-256 `d0b4b5b748dfb40ccab3651c50ee53dbf3ff7772c6aa8608e5b13ed99d573f0b`. Running the phase probes separately keeps their overhead out of the throughput figures.

```sh
SAVE=artifacts/throughput521/G.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on --phases
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
```
