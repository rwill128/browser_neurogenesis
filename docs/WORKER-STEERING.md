# Worker steering in 4× Archipelago

In the larger of the two current populations, the median rose from **71.93 to 74.63 ticks/s** with rendering on. The gain was 3.8% in this session, and the individual runs overlapped. At 60 ticks per simulated second, the world advanced about 1.24 simulated seconds per real second. To sustain 4× speed, the total time per tick has to fall from 13.40 ms to 4.17 ms.

## What moved

In a Genetic rhythms world with eyes off, the same worker can now sense, choose a stroke, charge each tissue and integrate the springs. The worker runs the ordinary genetic controller. Motor clocks stay on that worker across accepted turns. Each turn returns the clock changes, commands, depth history, remembered prey, touch feedback and pursuit information together with the metabolic result. Every creature still updates, including those outside the view.

- The two searches for prey and neighbors still overlap other world updates. They now account for disabled tissue. A miss that would still be a miss with every receptor active can be used even if tissue power changes. If a change could affect the result, the live turn checks again.
- Mouths search both loose food and digestible seeds on their worker. The worker reads positions, drift, remaining provisions and seed coats recorded before feeding. It skips seeds still leaving the same parent. At equal distance, a loose grain wins at the same mouth, while an earlier mouth keeps its existing target. Only the live contact can spend the provision.
- Each worker has the regional climate clock and can read light, reef shadow, land, depth and the water field. It combines these signals with hunger, touch, spacing, food and prey before generating motor output. An accepted command also updates the live inspector. Holding a command leaves the last observation intact.
- Late results are discarded. The live turn handles changed geometry, active grips that require a partner, changes of the body's orientation reference and incompatible observation hooks. Optical and neural controllers keep their previous paths. No change to the save format or simulation rules was needed.

Large, current Genetic rhythms worlds without eyes use six creature workers when the machine reports at least 16 logical cores and the population has at least 2,048 cells at startup. The water worker is separate. Smaller worlds, older rules, opt-in controllers and lower core counts keep the previous scheduling policy. In preliminary runs on this machine, six creature workers roughly halved late bills compared with four. Eight gave inconsistent timing.

## Measurement

Each trial opened a private Chrome 159.0.8154.113 process on the same M5 Max. The ordinary viewer rendered with hardware WebGPU at 1,721 × 963 CSS pixels and device scale factor 2. All timings include the viewer packets, rendering load, simulation, scheduling and water settlement. The rates count simulation ticks per second. A displayed frame can span several ticks.

Seed 1467904446, 4× Archipelago, normal body scale, requested speed 4×. Every trial warmed up for 250 ticks and measured the next 600. For the main comparison, checkpoint 521 and this build alternated in two balanced blocks, ABBA and BAAB. The [trial data](data/worker-steering.csv) include the complete end-save hash, worker counts and per-tick times in milliseconds. The other windows each use two trials per build.

| Window | Organisms | 521 ticks/s | 522 ticks/s | Share of 240 |
| --- | ---: | ---: | ---: | ---: |
| Genetic rhythms, eyes off, ticks 2,170–2,770 | 251 → 282 | 71.93 | 74.63 | 31.1% |
| Genetic rhythms, eyes off, ticks 250–850 | 176 → 187 | 108.04 | 112.55 | 46.9% |
| Older screenshot reconstruction, ticks 2,170–2,770 | 191 → 190 | 95.68 | 95.77 | 39.9% |

The last row runs rules 204 with Adaptive rhythms and eyes enabled. It is a compatibility check using an older population. It does not exercise the new command path. The fresh and restored Genetic rhythms runs use rules 221. The later save begins with 240 organisms and 3,579 cells at tick 1,920. During the measured window, there were 58 births and 27 deaths, and the cell count rose from 3,660 to 3,942.

The main trial's median worker coverage was 89.9% of sampled cells, measured across the 600 timed ticks. The median run accepted about 142,400 worker decisions and retried about 5,500 on the coordinator. The remainder includes local turns that never attempted a worker decision. Roughly 33,500 accepted food searches included both the loose particle index and the seed index. The count includes searches that found no food.

Machine conditions varied. For example, the two fresh-world trials of this build reached 123.38 and 101.72 ticks/s. Both comparisons use same-session baselines. [Checkpoint 521](RENDERED-ARCHIPELAGO.md) recorded 76.16 ticks/s for the larger population in its own earlier session. A single run on one seed does not predict performance in an overnight world.

## Where the time went

Four extra runs measured individual phases. The added timers and varying machine load make these useful for diagnosing costs. Their timings are separate from the throughput results above.

| Phase | 521 ms/tick | 522 ms/tick |
| --- | ---: | ---: |
| Movement setup | 3.23 | 1.83 |
| Body turns and births | 3.88 | 4.86 |
| Both phases together | 7.11 | 6.69 |
| Spatial grid | 1.12 | 1.24 |
| Contacts and filters | 1.99 | 2.20 |

The coordinator still has to apply per-cell commands, transfer energy, update the inspector and resolve interactions in order. Faster setup saved about 1.4 ms in the instrumented runs, but about 1 ms came back in body turns. The two builds' instrumented throughput medians were 64.23 and 62.58 ticks/s. A useful next test is to publish only changes to held motors and measure the combined cost across setup, body turns and contacts. The full world should still update between draws.

## Verification

The 16 ordinary trials and four diagnostic trials all matched checkpoint 521's complete end save for each window, with no removals for unstable physics. This validates the measured windows. Different schedules, world sizes or later generations might still diverge.

The integration tests compare a fully delayed worker turn, the next turn and a reversed population with local execution. They cover metabolic balances, motor clocks, memory, movement and the inspector. Focused checks cover interrupted latch proposals, inactive fangs, food and seed ties across world edges, and fresh versus held commands.

The full suite also caught a missing-clock fallback. Reapplying the light frame to a worker without a climate clock previously tried to advance a placeholder. The fallback now rejects ambient readings for a local retry on every frame. This guard was added after the timing series. The benchmark workers all had climate clocks.

After the guard change the Node suite passed 4,865 tests with 80 skipped, and all 20 separate hardware WebGPU tests passed. A local control and a two-worker run agreed on the census, energy, coordinates and motor totals at tick 1,920, at reload 48 ticks later and again at tick 2,016. A final single run of the rendered benchmark reached 73.45 ticks/s with six creature workers and matched the original end save again. This confirmation is separate from the alternating trials.

## Repeat the measurement

The local starting file for the main comparison was `artifacts/throughput521/G.ngz` with SHA-256 `d0b4b5b748dfb40ccab3651c50ee53dbf3ff7772c6aa8608e5b13ed99d573f0b`. Use that same file in both builds. For the fresh window, launch the same seed and habitat without restoring a save. The older reference used `artifacts/perf492/1920.ngz`.

```sh
SAVE=artifacts/throughput521/G.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on --phases
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/{parallelDrift,parallelFlow,parallelDye,benchRestoredWorlds}.test.mjs
```

The recording command uses the browser's worker selection, advances every tick and encodes one frame per three ticks. Its metadata includes the cumulative decisions and retries. Encoding time is excluded from the timing comparisons.

```sh
node scripts/record-basin.mjs --resume "$SAVE" --parallel --width 1344 --height 988 \
  --camera fit --start 250 --fps 25 --ticks-per-frame 3 --seconds 8 \
  --out artifacts/perf522/archipelago.mp4 --metadata artifacts/perf522/archipelago.json
```
