# Worker handoffs in the rendered Archipelago replay

Checkpoint 499 reached **108.14 ticks/s** in the median rendered pass, **45.1% of the 240 ticks/s target**. [Checkpoint 498](https://github.com/rwill128/browser_neurogenesis/commit/39c2713cd02d76ffa9909ae41c6564f938bac61b) reached 109.53 ticks/s in the same session. The median went down 1.27%, while throughput pooled over all passes rose 2.11%. A typical tick still needs to shrink from 9.25 ms to 4.17 ms.

## Which work survives a tick

The shared buffers in [checkpoint 498](WORKER-GEOMETRY.md) already held the cell positions. Chrome still had to serialize their descriptors, the water planes and the simulation settings for each lane on each step. A diagnostic replay also found that the coordinator was doing a second validation pass over almost every proposed movement, even when no other organism could have changed it.

- Each worker retains the two alternating water banks. With the same geometry, buffers and settings the opening message gives the worker its range, lane, bank, generation and step. A different plane, larger arena, new partition buffer or changed configuration needs a full binding. The motion command can also reuse the light and reef buffers, updating the count of collectors and the climate tick. The opening and motion messages still exist. The worker consumes a new command for each step.
- On a consecutive accepted turn in the same lane, four of 21 balances need to cross back to the worker. These are energy, depth adaptation, base maintenance and fang spending. Tissue reserves and reclaimed stock stay in dense columns. The worker publishes a list of changed power levels, reclaimed amounts and renewal clocks. If shell maintenance already returns the final reserves, the coordinator skips the intermediate reserve copy. Muscle work, wounds, controller outputs and local nutrient claims still have to be accounted for every turn.
- The coordinator checks the pose while preparing commands. An ordinary rules 204 turn can reuse that check until another animal targets the body. Field interactions invalidate this permission even if reproduction has already settled the target's energy bill. A changed force can still require local integration. Unrecognized observation hooks disable the shortcut.
- Survivors retain their worker. New assignments weight the number of cells by how soon the lane gets its commands. The last worker to get its commands also prepares collisions, so it gets a smaller share. The coordinator still resolves shared food, growth, reproduction and encounters in turn order.

In a separate instrumented 850-tick pass, 9,514 of 9,520 accepted bills that required a local movement solve had a changed force. The other six had different link counts. Ignoring these pushes and pulls would suppress real interactions. The optimized path leaves the affected animals on the full verification path.

## Chrome comparison

The private save reconstructs 4× Archipelago seed 1467904446 at tick 1,920 from the screenshot, with one fewer birth and death. It starts with 189 organisms, 2,618 cells and 3,301 springs. The benchmark uses Adaptive rhythms, rules 204, speed 4×, WebGPU water and four creature helpers on the M5 Max. An isolated headless Chrome 159.0.8154.113 ran a visible tab at 1,721 × 963 CSS pixels with device scale 2 and the normal viewer schedule.

Each Chrome launch loaded the save twice. Eight launches alternated checkpoints in the order 498, 499, 499, 498, 499, 498, 498, 499. Each pass warmed up for 250 ticks and timed 600 more, from tick 2,170 to 2,770.

| Rendering on | 498 | 499 |
| --- | ---: | ---: |
| Median ticks/s | 109.53 | 108.14 |
| Total ticks / total elapsed seconds | 106.79 | 109.05 |
| Median simulation step, ms | 7.868 | 8.036 |
| Median remaining water wait, ms | 0.412 | 0.406 |
| Median view preparation, ms/tick | 0.690 | 0.700 |
| Display snapshots/s, pooled | 26.76 | 26.58 |

The time columns use medians of per-pass averages. The viewer can redraw a snapshot more than once. Timing varied enough to change the direction of the result depending on how it is summarized. The prior session's 128.23 ticks/s for 498 is a poor baseline for this session.

- 498 ran at 107.91, 115.00, 112.61, 123.96, 111.16, 107.82, 85.09 and 100.22 ticks/s.
- 499 ran at 104.01, 100.20, 103.45, 103.32, 116.00, 119.98, 112.27 and 116.79 ticks/s.

## Handoffs and deadlines

The counters below cover all eight passes per version, including warmup. One missed opening can put a whole batch of cells on the local path. Percentages use the work submitted in each build.

| Measure | 498 | 499 |
| --- | ---: | ---: |
| Late budget proposals | 53,844 / 1,180,756 (4.56%) | 45,344 / 1,180,562 (3.84%) |
| Accepted budgets with reusable movement | 93.29% | 93.79% |
| Worker solves as a share of sampled cells | 78.33% | 79.31% |
| Late collision searches | 27 / 6,798 | 21 / 6,796 |
| Pair lookups reusing a completed search | 43.28% | 43.61% |

499 reused the buffers in 27,008 of 27,200 opening messages and 27,132 of 27,164 shared light messages. It reused 1,123,333 of 1,134,906 accepted budget histories. The coordinator reused 1,203,434 pose checks and avoided a second force and velocity check on 1,059,434 of 1,064,377 accepted solves. A single body can have its pose checked during reproduction and again on its own turn.

## How much of the timing difference repeats?

Two private Chrome viewers took turns on the same 40 ticks. Each viewer waited while the other advanced. The timers excluded deliberate waits and the display deadline moved by the same amount. Four passes per build with alternating first turns gave 60 pairs. 499 was faster in 43 of 60, with a median paired gain of 2.34%. The pooled rates were 103.53 and 105.26 ticks/s. These intervals share a running world and the waits change browser scheduling. They give some evidence for a small improvement, with no evidence of a large one.

All 16 uninterrupted replays and the eight alternating replays ended at the same full save, SHA-256 `043062c4f38a3d430ae8df1691ada5095bab60f0851946edd34636e95d8c57ef`. The uninterrupted replays each recorded 31 births, 32 deaths, zero physics removals and 190 survivors. A separate video capture reached 89.89 ticks/s and the same save. The video is excluded from timing.

## Where the coordinator still spends time

Two additional instrumented rendered passes per build measured elapsed time at phase boundaries. The figures include the cost of starting work, any fallback and whatever worker processing overlaps those phases.

| Phase, mean ms/tick | 498 | 499 |
| --- | ---: | ---: |
| Pack and dispatch cells | 0.269 | 0.260 |
| Prepare motion | 1.306 | 1.285 |
| Body turns and births | 2.894 | 2.921 |
| Contacts and filters | 1.270 | 1.299 |

The last three phases alone took 5.50 ms in 499. Even eliminating the opening dispatch entirely would leave those phases well over the total 4.17 ms budget.

A separate Chrome CPU profile of 600 simulation steps counted 14.2% of active samples in motion setup, including 9.9% in preparing the animals' commands. The fang pass accounted for 10.3%, including energy circulation, and the reef update accounted for 7.3%. These are inclusive sample fractions of the coordinator with profiling enabled. They overlap other work and cannot be added to predict a speedup.

The next experiment should let the resident body consume the sensory snapshot and produce its own motor commands before paying for them. Start with the inherited rhythms. Check that fallback preserves the controller's memory, touch history, random draws and muscle phases, particularly when a foreign field changes the subsequent physical solve. Measure command preparation, active step time and the fraction of cells whose solved movement can be used. A faster worker that forces the coordinator to run the controller a second time may lose the entire benefit.

## Verification and reproduction

The full run passed 4,581 tests with 46 skipped and no failures. A separate run with WebGPU enabled passed all 151 tests selected for worker ownership, shared state, physics, feeding and rendering.

The save and reload check ran 48 ticks on either side of the save. The serial mesh control and worker run agreed on total energy, summed current and previous coordinates, counts of bodies, points and links at all three checkpoints, 6,918 powered body updates and total exhaust. The focused tests exercise alternating water banks, buffer replacement, physics and light settings, a delayed lane, a reversed population, an external observer and a rejected energy proposal.

Two longer comparisons ran the same WebGPU solver with the viewer detached. After a 220-tick warmup, an 800-tick Archipelago comparison ended at tick 2,940 with 190 organisms, 2,775 cells and 3,516 springs. It ran at 123.90 and 123.83 ticks/s respectively. After a 150-tick warmup, a 480-tick comparison in a mature 4× Tidelands world ended at tick 12,630 with 477 organisms, 5,840 cells and 8,048 springs. It ran at 48.24 and 49.51 ticks/s respectively. Each pair agreed on the full save, with no physics or unknown removals. These are controls for the changes to worker ownership. The rendered benchmark above is the performance target.

The reference save from [checkpoint 492](HEADLESS-CHROME.md) has SHA-256 `5e8e60aa9691d3010e4f85e291076304e88d48a8cfe00c000370e14c2dcb5afd`. Use a separate checkout of each revision with the same save. The main comparison needs a hardware WebGPU adapter. Run the instrumented passes and tests separately from throughput measurements. The private saves and recordings stay local.

```sh
SAVE=artifacts/perf492/1920.ngz
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on
node scripts/bench-rendering.mjs "$SAVE" 1920 --dpr 2 --warm 250 --ticks 600 --order on,on --phases
node scripts/check-worker-motion.mjs "$SAVE" --ticks 48
node --test node-harness/tests/{cellDispatch,ownerMotion,ownerBalances,ownerBudget}.test.mjs
node --test --test-concurrency=10 node-harness/tests/*.test.mjs
```
