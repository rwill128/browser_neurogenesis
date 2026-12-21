# Running without rendering

While a local world is playing, select the **crossed-out eye next to 4×**. The time, tick, population and measured ticks per second stay visible. Choose **Return to world** or press Escape to resume watching. **Pause and return** lets the current step finish and brings back the paused world. The camera and selected organism are retained if possible.

## Letting the launcher run the world

**Wait for “Running in the background” before closing the tab.** With the local launcher running, you can switch tabs, close the viewer and keep using the computer. Reopen the same address in the same browser profile. A fresh tab reconnects automatically if another tab isn't already controlling that world. Keep the launcher open and the computer awake. Closing the launcher requests a final save and stops its runs. The next launch on the same port can recover the saved world paused.

The background process runs as fast as the hardware allows. It ignores the browser's 1×, 2× or 4× target while away and restores that setting on return. It still shares processor, memory and GPU resources with your other applications. Entering and leaving can take several seconds while the full state moves. Wait for the buttons to become available. If the connection breaks, use **Retry connection**. Keep an exported save for a permanent archive.

The standalone HTML and unsupported launchers retain the in-tab counter. If you see “Keep this tab visible”, leave it open and visible. A hidden tab can run much more slowly. The separate [command-line runner](HEADLESS.md) remains available for explicit checkpoint schedules and recordings.

### How ownership moves

1. The viewer pauses at a complete tick, flushes browser recovery if enabled and sends one compressed world to the loopback launcher. The local endpoint requires a matching origin and a private key. A browser lock prevents a second tab from controlling the same handoff.
2. A dedicated Node process opens that world. WebGPU saves use hardware WebGPU in a separate headless Chrome process, with parallel water and food workers where supported. CPU saves stay on the CPU. The simulation advances in short batches of full steps without building display packets. Once startup succeeds, the viewer releases its physics worker and GPU resources.
3. The process atomically replaces its disk checkpoint approximately every five minutes. The viewer reads small progress records and can disappear without stopping the simulation. A failed save leaves the preceding complete checkpoint available. After a crash, work since that checkpoint may be lost.
4. Returning stops the process at a completed tick and publishes the final save. The viewer checks the world identity and tick, loads the complete checkpoint and acknowledges it before starting its clock. A failed download or load can be retried. When browser recovery was enabled, the previous recovery stays intact and a fresh recovery starts for the returned world.

The launcher uses a private folder under `sim-server/data/background` outside the web root. Each active run has its own `world.ngz`. The latest successful return replaces `last-returned.ngz`. These files can also be opened manually via **Worlds** if browser storage is lost. Avoid opening a second copy of an active run. Allow space for both the checkpoint and its temporary replacement. The launcher accepts uploads up to 2 GiB.

The handoff needs the local Python launcher, POSIX file locks, Node 22.12 or newer, playwright-core (in sim-server's development dependencies) and Chrome for WebGPU. Connections use the launcher's printed 127.0.0.1 address. The server binds only to loopback.

### Checks with the viewer closed

Checkpoint 359 makes the local process wait for its temporary file to open before requesting the first bytes of a save. An immediate producer failure could previously finish cleanup before the open completed. In 200 interrupted saves, a late partial file appeared 115 times before the change and zero times after. The preceding complete world remained readable in both trials. The regression test also retries a save in the same directory.

An independent handoff started from a 4× Adaptive rhythms Archipelago, seed 1321, rules 148, at tick 385. After the viewer closed, the local process advanced from tick 1,732 to 3,038 over four seconds. The browser export at tick 3,346 matched both the local return file and the uninterrupted simulation after decompression, including the per-eye learning state.

On the 8× green plume world, two separate runs advanced with the application tab closed. The first covered ticks 16,732 to 17,219 in 15.00 seconds (32.46 ticks/s). The second covered 16,723 to 17,978 in 35.00 seconds (35.85 ticks/s). Running the same second interval directly through the engine reached 37.43 ticks/s. Status samples update about once per second, so these rates are estimates. Both runs used three WebGPU and particle helpers.

On reconnect, the re-exported browser checkpoints at ticks 17,234 and 18,012 matched the local saves and uninterrupted reference runs byte for byte after decompression. The tests also cover an interrupted rolling save, a stop during saving, mismatched world returns and launcher ownership across restarts. Run the checks from the project root with a suitable local save.

```sh
python3 -B -m unittest scripts.test_background_server
node --test node-harness/tests/background*.test.mjs
node scripts/check-background.mjs artifacts/new-plume/start16620.ngz 16620 35
```

## Earlier in-tab measurements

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
