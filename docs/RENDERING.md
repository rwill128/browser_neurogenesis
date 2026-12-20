# Running without rendering

While a local world is playing, select the **crossed-out eye next to 4×**. The time, tick, population and measured ticks per second stay visible. Choose **Return to world** or press Escape to resume watching. **Pause and return** lets the current step finish and brings back the paused world. The camera and selected organism are retained if possible.

For best throughput, keep the tab visible and the computer awake. Chrome can slow a hidden tab substantially. If you want to close the viewer entirely, the [headless runner](HEADLESS.md) can resume an exported save and provide an optional link to reconnect. The eye button doesn't start a separate process, change the current speed or enable saving. Save a world you care about before closing or reloading the tab.

## Measurements

The finished control made **an established 8× Archipelago 39% faster** in repeated short runs. The effect depends on the world. A second, smaller save gained about 5%. Both used the 4× speed setting with a steady camera and the Ecosystem panel open. Each figure divides all completed ticks by total measured time for that condition.

| Save | Organisms at measurement start | Trials per setting | Normal ticks/s | Rendering off | Gain |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8× Archipelago, rules 147, Adaptive rhythms | 1,243 | 4 | 28.13 | 39.12 | 39.1% |
| 4× Archipelago, rules 146, older neural save | 174 | 2 | 133.54 | 140.82 | 5.5% |

The large save comes from the [green plume experiment](GREEN-PLUME.md), seed 1321. The smaller one uses a different controller and population history. The results cannot isolate an effect of world size alone. A world already meeting its requested speed has less room to improve.

## Where the time went

Before adding the control I compared four versions of the same 8× run. Each appeared once in each position across four groups of trials.

| Condition | Ticks/s |
| --- | ---: |
| Normal viewer | 30.90 |
| Skip drawing but keep preparing, transferring and unpacking the world | 30.52 |
| Stop the animation loop and running display packets, tab visible | 40.58 |
| Switch to a blank tab in the same Chrome window | 7.64 |

Just skipping the final drawing step gave no measurable speedup. In the ordinary run, creating display packets took 20% of the worker's elapsed time. The paused display avoids that work and the rest of the display path. A real hidden tab also sent zero packets, but only reached 6.4–8.9 ticks/s in these trials. That slowdown was measured in this Chrome setup and can vary with the browser and system.

The new control cancels the animation frame callback and tells the worker to withhold running snapshots. A read-only request samples four values roughly once a second while the counter is visible. Switching tabs suspends these requests too. Returning to the tab keeps the display off until requested. Physics, food, fluid, chemistry, controllers, reproduction and existing recovery settings continue as before.

## Checks and reproduction

[Individual timings and final hashes](data/rendering.csv) include all trials. Chrome 159 ran headlessly with hardware WebGPU and three helpers on the same Mac. The viewport was 1721 × 963 CSS pixels. The initial on/off comparison (`main`) and the two finished control comparisons (`button` and `small`) used a pixel ratio of 2. The four-way diagnostic (`native`) used 1 and checked actual tab visibility. The initial comparison measured 29.82 and 40.63 ticks/s. The real button replaces the earlier test switch and adds the live counter.

Every trial loaded the same starting file for its world. The large world warmed for 52 ticks then ran from 16,672 to 16,852. The smaller world warmed for 100 ticks then ran from 4,930 to 5,250. Worker timing spans settled ticks including scheduling and packet preparation. Loading and hashing are outside the timer. All 32 large runs produced the same full 84,892,963-byte checkpoint hash. All four smaller runs matched each other as well.

The benchmark serves an instrumented copy on a temporary loopback port and starts a fresh Chrome profile. It uses the app's file loader, speed control and simulation worker. It expects Node, playwright-core with noDefaults support, Chrome and hardware WebGPU with three helpers. If needed set CHROME_PATH to the browser executable. Supply an exported world and its saved tick. To reconstruct the original large save, run the survey in the green plume study.

```sh
node scripts/bench-rendering.mjs artifacts/new-plume/start16620.ngz 16620 --dpr 2
node scripts/bench-rendering.mjs artifacts/new-plume/start16620.ngz 16620 \
  --order hidden,on,packets,off,on,off,hidden,packets,off,packets,on,hidden,packets,hidden,off,on
node scripts/bench-rendering.mjs /path/to/small.ngz 4830 --dpr 2 --warm 100 --ticks 320 --order off,on,on,off
```
