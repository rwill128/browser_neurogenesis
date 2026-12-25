# Long runs without a display

New runs and recordings use [Genetic rhythms](GENETIC-RHYTHMS.md) by default. Inherited responses still guide movement and feeding. Neural processing and lifetime learning are off. Pass `--controller adaptive` to let [neural influence evolve](ADAPTIVE-RHYTHMS.md) or `--controller neural` for neural control. A resumed or linked world keeps its original controller. Recordings with `--rules` below 221 retain the historical recording defaults.

The browser, `run-world.mjs` and `record-basin.mjs` start new worlds with worms, radial and bilateral plans. Use `--plans segmented` for worms alone, `--plans radial,bilateral` for that mix, or `--plans segmented,radial,bilateral,free` for unrestricted anatomy. The floor counts only enabled plans. Dyes start off. Use `--dyes` to enable the dye simulation, emitter tissue, affinity and chemical sensing. Saves supply their own settings. Preexisting worlds still allow every plan and dyes. For low-level experiments pass `...launchFeatures()` from `observatory/worldFeatures.mjs` explicitly to reproduce the new selection. Omitting the settings there keeps older experiments reproducible.

New worlds use an eye-free tissue pool by default. Add `--eyes` to `scripts/run-world.mjs` or `scripts/record-basin.mjs` when creating a world to include eyes in founding, growth and mutation. A saved world keeps its setting. Worlds created before rules 220 always allow eyes.

Run from the repository root with Node 22.12 or newer. The command uses the app’s continuous physical world with CPU water by default or WebGPU water in Node or headless Chrome. Every body, spring, brain, particle, rock and reproductive carrier runs at every tick. There are 60 ticks per simulated second. Large runs can take much longer than simulated time.

```sh
node scripts/run-world.mjs --out ./runs --ticks 3600 --seed 1321
node scripts/run-world.mjs --out ./runs --forever --checkpoint-every 600 --keep 5
node scripts/run-world.mjs --out ./runs --resume ./runs/run-XXXXXX/tick-000000000600-1.ngz --ticks 1200
```

Use the exact `file` path from a checkpoint event in the last command. Each invocation makes its own `run-…` directory under `--out`, including when resuming. A resumed run restores the habitat, scale, controls, observations, random stream and learned state. `--ticks` counts **additional** steps, so 1,200 steps from tick 600 end at tick 1,800. Match the solver in the saved world when resuming, including checkpoints from the app. The `ready` event and offline census report `rules`. Older saves continue with their original mutation rules. Fresh runs use the [updated inheritance rules](TRAIT-ACCESS.md#making-lost-traits-reachable), including [neural transmission through pollination](TRAIT-ACCESS.md#neural-transmission-through-pollination).

| Option | Default | Meaning |
| --- | --- | --- |
| `--ticks N` or `--forever` | Required | Run a finite number of steps or continue until stopped. Zero steps saves the initial state. |
| `--out DIR` | Required | Parent directory for an isolated run. Use a filesystem that supports hard links. |
| `--scale` | 8 | 4, 8, 12, 16, 24, 32 or 40. Browser hosting reaches 16× for the original habitats and 32× for Tidelands and Archipelago. Chrome can serve as a linked viewer at all sizes. |
| `--habitat` | tidelands | tidelands, archipelago, basin, twilight or rapids. Use `--habitat basin` for older dense comparisons. |
| `--seed` | 1321 | Nonnegative integer for a new run |
| `--resume FILE.ngz` | None | Load instead of creating a world. Omit seed, habitat and scale. |
| `--parallel-water` | Off | Run the CPU solver on a helper thread while the main thread builds the spatial index. |
| `--webgpu` | Off | Run WebGPU water in headless Chrome, up to 32× for Tidelands and Archipelago and 16× otherwise. |
| `--native-gpu` | Off | Use optional Dawn bindings in Node for WebGPU water up to 40×. Choose one GPU mode. |
| `--audit-contacts` | Off | Check [link crossings and tissue overlap](#do-animals-pass-through-one-another) every completed step. |
| `--report-every N` | 120 | Progress interval in completed steps since launch or resume |
| `--checkpoint-every N` | 1200 | Save interval in completed steps. Zero disables automatic intermediate saves. |
| `--review-every N` | Off | Record the starting state and every N completed steps for interactive playback. |
| `--review-samples N` | 24 | Publish a new .ngv file after this many samples. |
| `--review-keep N` | 3 | Keep this many completed .ngv files from the run. Zero keeps every recording. |
| `--keep N` | 3 | Number of recent checkpoints kept from this invocation. Zero retains all. |
| `--gzip-level N` | 6 | Parallel gzip at level 0–9. Use `browser` for the app’s serial writer. |
| `--viewer` | Off | Print a private Observatory link on standard error for this invocation. |
| `--paused` | Off | With `--viewer`, wait at the initial or restored tick for Play or Step. |
| `--no-stdin` | Off | Ignore input, useful for background jobs. |

## Inspect a recording

To record a running world directly, choose a sampling interval independently of the checkpoint interval.

```sh
node scripts/run-world.mjs --scale 8 --seed 1321 --out ./runs --ticks 3600 \
  --checkpoint-every 1200 --review-every 120 --review-samples 12 --review-keep 3
```

This produces 31 observations in three independently usable files. Select all three together in **Worlds → Open recording** to see one timeline. File order does not matter. The viewer rejects overlapping tick ranges. You can inspect a completed file while the run continues. Let a file finish before copying it. Keep a separate copy of recordings you want to revisit after rotation.

Select an organism and choose [Trace ancestors](BRANCH-EVIDENCE.md#follow-a-recorded-line-backward) to look back from its current sighting. Switch between seed and pollen parents at any cross. Pick a portrait or map dot and choose **Open in world** to inspect that particular body and tick. **Back to line** returns to the same comparison.

Select an organism and choose [Trace descendants](BRANCH-EVIDENCE.md#trace-a-recorded-individual-across-generations). In newly recorded worlds from rules 24 onward, **Inherited tissue** separates a continuous anatomical link from descent alone. The optional markers travel in each sample’s description. If they would exceed its 32 MiB limit, the writer keeps the observation, reports `tissueSkipped` and leaves that recording available for parent tracing.

In a recording from rules 51 onward, choose an offspring role under **Where the parents differed** to [follow one inherited position through a change of role](BRANCH-EVIDENCE.md#follow-one-inherited-position-through-a-change-of-role). The recording can reveal siblings that carry different organs at that position.

For a recording with inherited tissue markers, choose [Find relatives](BRANCH-EVIDENCE.md#find-relatives-that-feed-differently) in Ecosystem to compare a mouth and a fang at the same inherited position. The search can use early files to establish ancestry for pairs that appear much later.

An `observation` event reports the tick, population, compressed bytes and capture time for a completed sample. Scheduled samples precede interventions at that tick and include manual steps. A normal stop captures the final tick if needed. A resource stop gives the checkpoint priority and finishes only the samples already recorded. A `recording` event identifies a complete file and its first and last ticks. A `recording-error` disables further captures for this invocation. Leave room for the active file and physical saves as well as the retained files.

Recording has a cost. In a native WebGPU continuation of the 8× run below, 48 observations every two ticks from 3,000 through 3,094 used about 714 MB. The median capture took 640 ms and all captures together took 31.5 seconds. The run took 65.2 seconds through its final save compared with 29.5 seconds without recording on the same busy machine. The compressed final saves matched byte for byte. Use close spacing for motion and wider intervals for long ecological histories.

The Node recorder now compresses separate parts of a frame concurrently while keeping all organism inspections and writes in order. It queues at most 16 jobs with a combined 16 MiB of uncompressed input. A larger block runs alone. This budget excludes the resident world, the frame, compression buffers and the next group under construction. The world stays paused through capture. An interrupted frame cannot be published.

On a paused 8× native WebGPU basin at tick 1,800 (rules 44, seed 1321, 6,111 bodies), seven paired trials under Node 24 reduced mean time per one-frame file from 529 to 322 ms. Each trial included inspection, compression, writing, sync and publication. Each complete file matched the serial output byte for byte. This saves time when recording a running simulation. It leaves the physics step unchanged. Converting a checkpoint still required about nine seconds to restore that world before capture.

The Chrome WebGPU runner checks each group of inspectors in the browser and sends the encoded JSON straight to the recording writer. The interactive viewer still receives arrays. In a paused 12× Archipelago at tick 7,800 (rules 88, seed 7319, 7,053 bodies), mean time for a one-frame recording fell from 1,741 to 1,515 ms. Eight captures alternated the original array path and the direct path in ABBA and BAAB order. They included geometry, inspector generation, transfer, compression and publication, excluding the initial world restore. All eight files were identical at 18,705,517 bytes. This measurement covers recording pauses, not simulation speed.

### Build a recording from existing checkpoints

Select consecutive saves from one run in increasing tick order. Use the actual checkpoint paths printed in the log. For example, after a CPU run with `--checkpoint-every 600 --keep 0`, set `run` to its output directory.

```sh
run=./runs/run-XXXXXX
node scripts/build-review.mjs --out ./observations.ngv "$run"/tick-*.ngz
```

For browser-sized WebGPU saves, add `--webgpu` to use a private copy of Chrome with hardware WebGPU. This uses the same Chrome and Playwright setup as the background runner. You can keep watching your other worlds. For larger WebGPU saves, use `--native-gpu` with the optional Dawn bindings installed. Give Node the same heap allowance you use for resuming the largest save.

The builder restores one world at a time and never advances its clock. It refuses repeated or reversed ticks, incompatible settings and overwriting an existing recording. A seed and matching settings cannot distinguish two forks of the same run. Keep those in separate files. Open the recording under **Worlds**. Use **Ecosystem → Regions → Compare body shapes** to compare specimens across recorded ticks.

The converter clears its reference to each disposed world before starting the next restore. In a diagnostic run on Node 24.24.0 with native WebGPU and three mature 4× saves at ticks 8,400, 9,000 and 9,600, the prior population had remained reachable throughout the next load. Two explicit diagnostic garbage collections at the final restoration step showed 862 MiB of live heap and array buffers before the change and 450 MiB afterward. Both recordings had identical bytes. This measures retained data at that step. Peak process memory also includes temporary allocations. Normal conversion does not force garbage collection.

For conversion only, the decoder now checks each record and releases data used solely for future simulation. This includes input and recurrent training matrices, embryo payloads and pollen parameters. It retains the sampled neural outputs, direct and combined sensory links, current tissue, ancestry and every inspector reading. A completed capture is disposed before the next one. Use the original save to continue physics or investigate training. An inspector that needs new simulation fields must also keep those fields during conversion.

On an 8× WebGPU save from tick 3,000 with 6,689 residents (rules 47, seed 7319), four runs in original, new, new, original order took 7.95, 5.61, 5.74 and 7.62 seconds. Mean peak resident memory sampled every 25 ms fell from 2,306 to 1,309 MiB. The 13,098,147-byte files were identical, including both learned command comparisons for #8997. These were fresh Node 24 processes on Apple Silicon, with a single V8 worker and 4 GiB heap allowance.

In a separate 16× WebGPU conversion of 40,364 residents at tick 6,000, the new decoder produced the same 634 compressed members and directory as the full reader with the same earlier inspector code (checkpoint 143). The 3,118,035,959-byte input took 32.21 seconds with a maximum resident set of 4.40 GiB. This was an equality check with a 16 GiB heap allowance. The different hardware loads during the original capture preclude a speed ratio. Neither trial measures the speed of the simulation itself.

Open **Worlds → Open recording** in the regular browser or standalone app. A linked runner keeps its own clock, so use a local app window for playback. Use the timeline or arrow keys to jump, or press Space to play. Each observed sample gets a second at 1×, plus loading time. The displayed tick is the simulation time. The viewer draws only the recorded samples, including when gaps differ. Zoom, use the maps, follow an individual by ID or pin two forms in **Compare ranges**. A body absent from an earlier sample may simply be too young to have existed then. Close the recording to return to the original simulation, still paused.

The file stores the full viewer geometry and field textures, plus the inspector of every living organism at each sampled tick. The viewer reads a directory and opens just the requested frame and groups of 64 inspectors as needed. It can display a WebGPU run with the Canvas renderer. Current saves carry the sampled jet and swimmer impulses. Some older saves lack these readings. A missing measurement stays unavailable. Offspring born and lost between samples may never be seen. Keep the original `.ngz` to resume the simulation or investigate raw neural parameters.

**Use the current viewer for new recordings.** New files use a [reversible map filter](REVIEW-TRAILS.md#smaller-water-and-region-maps) and [grouped inspector fields](REVIEW-TRAILS.md#inspecting-one-animal). Viewers before checkpoint 435 reject the new maps. Checkpoint 435 can display the maps but cannot inspect the new field groups. The current viewer reads all previous layouts, including older segments in the same sequence. If you have a world running in an older tab, leave it open and load the viewer in a new tab. For a standalone copy, [rebuild the offline file](../README.md#build-one-offline-file).

![An 8× recording paused at tick 3,000 with #18106 and its inherited and living tissues](images/recorded-inspection.jpg)

One 8× WebGPU run at seed 1321 under rules 43 produced seven checkpoints between ticks 600 and 4,200. The original saves totaled 4,998,551,744 bytes. The indexed observations used 91,577,340 bytes. At tick 3,000, organism #18106 was four ticks old with zero learning updates. Both its seed parent #10734 and its pollen parent #10387 were still living. At tick 3,600, the same individual had made 60 updates. The recording lets you compare the two observations. It cannot tell you what happened on each intervening tick.

## Very large worlds

Start these sizes on a machine with substantial free memory and disk. The heap options below are allowances in MiB, not limits on process memory. Array buffers, the viewer, native allocations and transient checkpoint data require additional headroom. The runner does not shrink the world to fit a memory budget.

```sh
node --max-old-space-size=24576 scripts/run-world.mjs --scale 24 --viewer --out ./runs --forever
node --max-old-space-size=40960 scripts/run-world.mjs --scale 32 --viewer --out ./runs --forever
```

For the widest and sparsest starting habitat, try a short, initially paused run first. Use the private viewer link printed in the terminal, then click **Step** or resume. This example uses the [native GPU](#node-with-dawn) and limits the duration of the trial. A CPU run can omit `--native-gpu`.

```sh
node --max-old-space-size=24576 scripts/run-world.mjs --native-gpu --habitat archipelago \
  --scale 40 --seed 7319 --viewer --paused --ticks 30 --out ./runs
```

**40× is experimental.** At 24,000 × 17,600 units it has 56.25% more area than 32×. Tidelands and Archipelago each begin with 17,600 organisms across that area, while the other habitats begin with 70,400. The 3,840² grid keeps the same physical spacing as 4×. Native WebGPU needs a 450 MiB storage binding. The first map alone is 140.625 MiB on the wire. Subsequent full water updates are 112.5 MiB before geometry and organism data. The browser, renderer and runner each need additional memory. At this scale, try the sparse habitat before launching a long run and monitor free disk and memory as the population grows.

A short 40× check on a 64 GiB Mac with Node 24 and native WebGPU, Archipelago seed 7319, opened with 165,969 living cells and 210,179 food particles. Chrome displayed the full map and stepped the world twice while switching between Depth and Natural. All 376 regions were populated at launch. The tick-4 recording reopened with 17,622 organisms and a readable inspector for the last body. That single observation occupied 61,563,469 bytes. The resumable save at the same tick used 938,920,043 bytes at gzip level 1.

A separate process restored tick 4 and advanced to tick 7. The two full uncompressed state hashes matched (`41df631bd00ab1a084f412c8da7206598e0d9138506fcaedda87e08076fc8e98`). Peak Node RSS was 5,011 MiB for the original run and 5,026 MiB on restore. These figures exclude Chrome and do not predict memory use after many generations. On this busy machine the initial launch took 66 seconds and restore took 235 seconds. Allow extra time for saves and loading. A short startup test establishes no long-run population limit.

The table below records earlier trials with the original population density. The original habitats start with 25,344 organisms at 24× and 45,056 at 32×. Use `--habitat archipelago` for [islands of productivity](ARCHIPELAGO.md) with 6,336 and 11,264 starting organisms respectively. See the [browser size table](../README.md#try-this-first) for the smaller scales.

| Scale | Water extent | Starting bodies | Particles | Field | Occupied regions | Peak RSS in first 22 ticks |
| --- | --- | ---: | ---: | --- | ---: | ---: |
| 24× | 14,400 × 10,560 | 33,408 | 267,840 | 2,304² | 135 | 6.8 GiB |
| 32× | 19,200 × 14,080 | 59,392 | 476,160 | 3,072² | 241 | 12.0 GiB |

These are historical, higher-density CPU trials on a 64 GiB Mac with Node 24, seed 1321 in the basin. Tick 22 had 33,995 and 60,437 living organisms respectively. Mean time per tick over ticks 12–21 was 1.93 s and 3.74 s, with other work running. Long-run memory can grow substantially as animals reproduce and learn. **32× is experimental.** The 24× tick-one checkpoint at gzip level 1 occupied 1.28 GB. A separate process restored it and reproduced all 2,165,338,145 uncompressed bytes. Large saves split ancestry into bounded records. Old save files still load.

For large native runs with ample free RAM, Node 24.24.0 also accepts `--external-memory-accounted-in-global-limit` before the script name. Check `node --v8-options` on your installation. Across four short [32× replay trials](LARGE-WORLDS.md#full-32-native-gpu-replay), it roughly halved restore time while adding about 6 GB of peak resident memory. Leave it off if RAM is scarce. Neither the heap ceiling nor this flag limits total memory use.

For an established native GPU run on a machine with spare RAM, try adding `--max-semi-space-size=256` before the script name. It gives Node more room for short-lived objects. In a [paired 8× replay](LARGE-WORLDS.md#short-lived-allocations-in-node) this cut mean step time by 6.4% and raised resident memory at the end of the timed interval by about 316 MiB. Leave it off on memory-constrained machines. The setting applies only to the Node process.

Chrome's JavaScript heap can run out before a large simulation has even initialized. The standalone browser and headless Chrome host up to 16× in all habitats and 32× in Tidelands and Archipelago. The [32× browser option](CREATURE-PERFORMANCE.md) is experimental. Long runs with growing populations can exceed the available heap. For larger worlds load the save using the Node command with `--resume FILE.ngz` in place of `--scale N` and attach the viewer. To make a video above the browser limit, [record from a paused Node viewer](LARGE-WORLDS.md#record-a-linked-world). Watching uses additional memory and transfer time. An initial 32× display snapshot took about 137 MiB.

## Attach the Observatory

```sh
node --max-old-space-size=12288 scripts/run-world.mjs --out ./runs --scale 8 --forever --viewer --paused
```

Open the link printed by the runner on this computer. Keep it private. Anyone with the link on the machine can inspect, intervene, pause, step and save. The server listens only on `127.0.0.1`, checks the request origin and requires the random token in the link. The link expires when the process ends. It is omitted from the progress log and saves. There is no network service without `--viewer`.

The browser renders snapshots of the running world. Only an open, visible viewer requests frames, at most twice a second per tab. A large frame can take longer. The runner keeps simulating at full fidelity between snapshots and spends no time preparing frames with no requests. Panning and inspecting leave time alone. Closing the tab preserves the current clock state, so press Play before leaving a paused run unattended. Reopen the same link to return.

On a linked CPU or native GPU run, **Depth**, **Ancestry** and **Abundance** reuse the geography after the first snapshot. From rules 80 an Archipelago sends one new depth byte per cell when a viewer first sees an updated seabed. Until the next change it sends no map bytes on those layers. Every changed frame still carries the full geometry, including drifting particles. When switching back to a view that needs fresh water, the previous layer stays visible with a loading indicator until its replacement arrives. This works while paused. Choosing another layer cancels the pending switch. Reconnecting, recording and the Chrome-hosted runner always request or send fresh water.

At 24× this saves 42,467,328 bytes per changed frame between terrain updates on those three layers. At tick 540 of a 36,426-organism run that reduced the binary payload from 72.18 to 29.71 MB. In alternating same-tick Chrome trials with Canvas 2D, median request through draw submission fell from 9.05 to 7.50 ms at 4× (30 pairs) and 16.6 to 12.6 ms at 6× (36 pairs). Pixels and geometry matched throughout. A small 2× software WebGL trial showed no measurable gain. These timings exclude the poll interval. They measure viewer work only. The remaining cost at high populations is worth measuring separately, especially packing and rebuilding the geometry.

Brushes, environment settings and clock changes take effect at completed ticks. The runner logs applied environmental interventions for replay. Save writes a checkpoint in the current run directory subject to its retention setting. To resume, launch another invocation with `--resume` and the matching solver. A viewer cannot open files, reset the world or choose an output path. Use Ctrl+C in the terminal for a final save and shutdown.

## Parallel CPU water

If you have a spare CPU core, try `--parallel-water` on a crowded world. The runner advances the same full grid, then waits for it before dispersal and movement. The extra thread can slow down small or CPU-constrained jobs. Startup copies the water planes once into shared storage. At 32× the copy can temporarily require another 468 MiB plus worker overhead.

CPU checkpoints resume with or without the flag. The initial `ready` event includes `parallelWater` when enabled. GPU archives still require a GPU mode. If a water step fails, resume the last completed checkpoint without the option.

## Hardware water simulation

Both GPU modes use the same shaders, fine grid, water inputs, and synchronization before each new tick. Sensory decisions, learning, body mechanics and reproduction currently run on the CPU. The runner requires a hardware adapter for either GPU flag. A device failure stops that run. The CPU and GPU solvers differ numerically, so matched seeds can diverge. For exact continuation keep the same solver, hardware and software versions.

### Node with Dawn

This optional path keeps the whole world and the GPU device in one process. Install the native binary on a supported host. The CPU path has no dependency on it. The example below installs it into a separate directory and sets the module search path for this shell.

```sh
npm install --prefix ./artifacts/dawn --no-save --package-lock=false webgpu@0.6.2
export NODE_PATH="$PWD/artifacts/dawn/node_modules${NODE_PATH:+:$NODE_PATH}"
node --max-old-space-size=24576 scripts/run-world.mjs --native-gpu --out ./runs --scale 24 --forever --viewer
node --max-old-space-size=24576 scripts/run-world.mjs --native-gpu --out ./runs --resume FILE.ngz --forever --viewer
```

The `ready` event reports the adapter and runtime. GPU memory is additional to Node's heap. A dense input buffer can reach 288 MiB at 32× and 450 MiB at 40×. The runner checks the adapter's limits before creating the device. A test on Apple Metal 3 injected 4,194,305 sites into a 3,072² grid in a single step, including the first site past the old dispatch limit. In a separate test, Node and Chrome each loaded and re-saved the other's WebGPU checkpoint with identical uncompressed contents. Cross-device replay can still diverge.

During serial stepping, the five fields returned from the GPU share one reusable set of readback buffers. The solver allocates a second set only if another step starts while the first transfer is outstanding. Two is the limit. Serial runs now request 101.25 MiB of readback space at 24× and 180 MiB at 32×, half the previous capacity. These figures describe requested GPU buffer sizes. Actual resident memory depends on the driver.

In an isolated native WebGPU test at both sizes, each step injected velocity and dye at 16,384 positions. Hashes of all five planes matched the prior solver after four serial transfers and again after two overlapping transfers. The test measured buffer capacity and numerical agreement, without estimating a whole-world speedup.

### Headless Chrome

Install Google Chrome and the development dependencies in `sim-server` including `playwright-core`.

```sh
node scripts/run-world.mjs --webgpu --out ./runs --scale 8 --ticks 3600
node scripts/run-world.mjs --webgpu --out ./runs --resume FILE.ngz --forever
```

Chrome only builds a display packet when a linked viewer requests one.

The command opens a temporary server on an ephemeral port on `127.0.0.1` with a random path. Chrome streams the selected save from this local address and sends new checkpoints back in blocks of at most 2 MiB. Controls, stopping, compression and retention work the same way on both backends. With `--webgpu`, `rssBytes` covers only the Node coordinator. `chromeHeapBytes` estimates the page’s JavaScript heap and excludes some native allocations and GPU buffers.

Short runs on one Apple Metal 3 adapter with Node 24 and Chrome 159 gave the measurements below. Both runs at each scale started from seed 1321 in the basin, with default compression. Step throughput excludes launch and saving. Wall time includes launch, final save and shutdown. These are startup measurements. Mature populations, hardware and system load can change the results substantially.

| Scale and ticks | CPU ticks/s | WebGPU ticks/s | CPU wall time | WebGPU wall time |
| --- | ---: | ---: | ---: | ---: |
| 8×, 60 | 5.42 | 9.87 | 14.79 s | 9.23 s |
| 16×, 16 | 1.30 | 2.18 | 28.44 s | 19.08 s |

## Stopping and recovery

Press Ctrl+C or send SIGTERM. Wait for the `stopped` record with the final checkpoint path. The runner finishes the current tick or stream before exiting. Saving pauses the world, flushes a temporary file, and publishes the completed `.ngz` without replacing an existing name. Only then can an older save rotate out. The runner never scans previous runs for files to delete. A forced kill, disk error or memory exhaustion can interrupt a save. Reopen the latest complete `.ngz` and ignore any hidden `.partial` file.

Allow room for the retained files and an additional save. A four-tick 8× test with seed 1321 produced a 155 MB checkpoint. Later populations and trained networks can be larger. Watch `rssBytes` and available disk space. On a machine with sufficient RAM the Node option `--max-old-space-size=12288` before the script name raises the heap limit to 12 GiB. It does not limit total process memory.

### Runner safety stops

Use `--stop-at-bodies N` on any backend to save and exit when at least N living bodies are present. The option is off by default. It accepts a positive integer and applies to the initial or restored state and to every completed step, including manual viewer steps. All births in the step survive the check, so the saved count can exceed N. The setting lives only in the runner. To continue the same world, omit the option or raise N above the saved count.

```sh
node scripts/run-world.mjs --out ./runs --scale 8 --forever --stop-at-bodies 12000
node scripts/run-world.mjs --out ./runs --resume FILE.ngz --forever
```

CPU and native GPU runs also watch the simulation's [V8 heap](https://nodejs.org/docs/latest-v22.x/api/v8.html#v8getheapstatistics). The runner looks for two separate [major garbage collection notifications](https://nodejs.org/api/perf_hooks.html#garbage-collection-gc-details) with at most 25% and then 20% of the heap limit available. It checks again for at most 20% at a tick boundary. Recovery above 25% clears the warning. It never forces collection. Before resuming after a heap stop, check available RAM and increase Node's `--max-old-space-size` if the machine can support it.

Both stops log a `resource-stop` event with a `reason` of `stop-at-bodies` or `heap-headroom` and a `resumeHint`. Wait for `stopped` and use its `checkpoint` path. The check comes before queued commands at that boundary. Resubmit unapplied commands on restart.

Keep periodic checkpoints. A single step, restore or save can still exhaust memory. The heap check excludes native and GPU allocations, external buffers and other processes. It is disabled for `--webgpu`, where the world lives in Chrome and the runner's `rssBytes` covers only Node.

## Loading large checkpoints

For CPU and native WebGPU runs in Node, a separate worker inflates files of 16 MiB or larger while the world thread restores the previous blocks. At most four 256 KiB blocks are in transit. This limit covers the transfer queue. File buffers, the worker, gzip state, the block under construction and the restored world need additional memory. The same strict decoder checks the gzip trailer and rejects trailing bytes. A failure cancels the worker and leaves an existing live world intact. Small files, restricted runtimes, runtimes without `ReadableStream.from` and the browser still use the original path.

Four fresh processes per archive each resumed an 8× world with native WebGPU on Apple Silicon and Node 24. Each reader ran twice in opposite order. Times include opening the world and restoring all simulation state. Hardware contention varied during the trials.

| Basin | Living | Original mean | Worker mean | Extra peak process memory |
| --- | ---: | ---: | ---: | ---: |
| Seed 1321, rules 44, tick 1,800 | 6,111 | 12.29 s | 6.45 s | 107 MiB |
| Seed 7319, rules 46, tick 1,200 | 4,845 | 7.63 s | 5.17 s | 68 MiB |

For each archive, every process produced the same complete uncompressed checkpoint digest immediately after loading and again after 14 more ticks. Retained JavaScript heap and array buffers after collection differed by at most 1 MiB between readers. A separate series of 12 CPU saves also produced an identical recording with both readers. This optimization applies to loading and offline conversion.

## Checkpoint compression

The runner compresses up to four 1 MiB blocks at once while the simulation is paused. The output is a single standard gzip member. Earlier readers of the same `.ngz` format can open it without any changes. Compression changes the file bytes but preserves the exact decoded frames, including all neural weights. Level 0 stores the data with no compression and can use substantially more space. Use `--gzip-level browser` to reduce CPU and memory pressure during saves.

In one Node 24 test of a tick-1,200, 8× world with 7,084 bodies, parallel level 6 saved in 6.12 seconds versus 13.27 seconds for the browser writer. The files were 423.97 MB and 423.72 MB respectively. Total CPU time was 30.65 versus 15.02 seconds across threads, and peak process memory was 2.65 versus 2.13 GB. Results depend on hardware, system load and the population.

Compare both writers on a CPU checkpoint with the commands below. Each loads the world, re-saves to a temporary directory, verifies frame identity with SHA-256 and removes the temporary save. Neither run advances the simulation. Add `--frames` to time the body encoder separately.

```sh
node --max-old-space-size=8192 --expose-gc scripts/bench-checkpoint.mjs FILE.ngz
node --max-old-space-size=8192 --expose-gc scripts/bench-checkpoint.mjs FILE.ngz --gzip-level browser
```

## Interventions

Send one JSON object per line on standard input. An optional `at` specifies the **absolute completed tick** when the command runs, before the next step. Unscheduled commands run at the next available boundary. Commands at the same tick run in input order. Closing stdin lets the simulation continue.

For worlds using rules 186 or later, `{"op":"planFloor","enabled":true,"minimum":10}` enables a minimum population for each inherited body plan. Fresh runs start at 10 per enabled plan. Use `--no-floor` for a new unassisted run. Resuming a save keeps its setting, including off for older saves without a floor. Direct `createBasin` and `startChrome` experiments remain closed unless they pass `planFloorEnabled: true`. Use an integer from 1 to 50 and set `enabled` to `false` to stop introducing organisms. The runner reports introductions separately from births in `planFloor.introduced`. Checkpoints preserve both the setting and the cumulative count.

```sh
node scripts/run-world.mjs --out ./runs --ticks 3600 <<'JSON'
{"op":"set","at":300,"light":35,"food":160}
{"op":"feed","at":450,"x":400,"y":360}
{"op":"shade","at":600,"x":720,"y":490}
{"op":"stir","at":750,"x":400,"y":360,"dx":8,"dy":-3}
{"op":"save","at":900}
{"op":"status","at":900}
{"op":"set","at":1200,"light":100,"food":100}
JSON
```

`set` accepts light, food, current and mutation from 0 to 200. From rules 32, `mutation` scales new variation at conception. Zero preserves direct offspring genes while leaving recombination, development and learning active. The percentage is a strength setting. Each trait has its own probability or magnitude. New worlds under rules 185 default to 75, or 120 in Fast Channel. Earlier rules default to 80 and 125 respectively. Resuming a world preserves its saved setting, including zero. The same value has the same meaning in every habitat. An existing seed keeps its original genes. The three brushes use world coordinates. The `ready` event gives width and height. Send `{"op":"stop"}` to save and exit. Rejected commands leave the world unchanged. The checkpoint includes applied interventions. Pending input belongs to the process, so supply future commands again when resuming. The last event reports how many remained unapplied.

## Reading the measurements

For long saves or restores the terminal reports progress on standard error after five seconds and then about every ten seconds. Elapsed time and compressed bytes are actual measurements. Percentages estimate codec progress, so a slow final write or validation can take extra time. Chrome restores show elapsed time only. Wait for the checkpoint event before copying a new file.

Standard output and `progress.jsonl` contain one event per line. The `ready`, `progress` and `stopped` events include instantaneous body, point, spring, particle and field counts. Throughput includes saving since launch, excluding initial creation or loading. Median and 95th-percentile step durations cover the latest 120 steps and exclude saving. The trained count means at least one policy update and makes no claim about behavioral improvement.

These events also include a [Node memory sample](https://nodejs.org/docs/latest-v24.x/api/process.html#processmemoryusage) in bytes under `nodeMemory`. Its `role` is `simulation` for CPU and native GPU runs and `coordinator` for `--webgpu`, where Chrome hosts the world separately. `rss` and the original `rssBytes` measure the same process-wide resident memory. The other fields cover the reporting Node thread. Watch `heapUsed` alongside `arrayBuffers` as the dormant seed bank grows. `heapTotal` includes unused heap space, and `external` already includes buffer storage. These samples can include transient allocations and do not measure total GPU memory or change the stop conditions.

The [dormant seed store](SEED-STORAGE.md) can grow even when the living census is stable. In an unedited world, subtract `germinated`, `expiredSeeds` and `eatenSeeds` from `pollinated` under `dispersal` for the number of viable seeds. Treat missing older counters as zero. A partial bite can leave the embryo viable.

Regional population changes, births, deaths and crossings update as they happen. Energy and maternal-line counts use the most recent regional census, every 15 ticks. The divergence report carries its own observation tick, every 120 ticks. Requesting more frequent progress never advances either census. Effective founder counts use inverse Simpson diversity of retained equal-parent pedigree weights. The observer retains up to eight contributions per body and reports unresolved mass separately. Divergence evidence distinguishes provisional changes, contemporaneous reproductive branches and replacement. Those observations alone cannot establish reproductive isolation.

Run `node --test node-harness/tests/headlessRun.test.mjs` for checkpoint continuation, command timing, failed writes and rotation tests. Set `BASIN_TEST_WEBGPU=1` to include the Chrome integration test, which checks the decoded bytes of a resumed world against an uninterrupted run.

## Do animals pass through one another?

Add `--audit-contacts` to check the entire population at the end of every step. It works with each water backend. For example, run a basin and keep a recording for context.

```sh
node scripts/run-world.mjs --out ./runs --seed 1321 --scale 8 --ticks 2400 \
  --audit-contacts --report-every 120 --review-every 30 --review-keep 0
```

A recording taken every 30 ticks can miss a brief crossing. The audit checks all 30 poses. It sees the final geometry after terrain and births. It cannot detect passage that starts and finishes between two observations. It measures [link intersections and cell overlap](BODY-IMPACTS.md) independently of the collision solver and the glow drawn around a cell. It adds work when enabled. Elapsed throughput includes this work during the run, while step percentiles exclude it.

Look for `contact-change` events in `progress.jsonl`. A pair enters when the interiors of two of its links first intersect. It exits on the first clear observation or when a participant disappears. Changing which links cross within a pair keeps the episode going. A new crossing after a clear tick starts another episode. Counts are exact. Each event shows up to eight entries with the two IDs, number of crossed links and one intersection in world coordinates, and up to eight exits with the first and last observed crossing ticks. A baseline event lists existing pairs at startup.

The `contactAudit` in every progress report and the final report counts from this invocation's starting tick. The initial pose identifies existing tangles. Only subsequent completed steps add to the cumulative counts.

| Field | How to read it |
| --- | --- |
| `initialPairs`, `initialPairTicks` | Pairs already tangled at launch or resume, and the subsequent pair-ticks before their first clear observation |
| `onsets`, `activePairs` | New crossing episodes so far and all pairs currently crossed |
| `pairTicks`, `linkTicks` | Total crossed pairs and individual link intersections summed over steps, including continuing tangles |
| `longest` | Longest new episode observed, including one that is still open. The first to reach a tied duration is retained. |
| `overlaps`, `deepOverlaps` | Intersecting cell pairs from different bodies summed over steps. A deep overlap means the distance is less than half the combined radii. |
| `deepest` | Maximum fraction of combined radii overlapped, with tick, body IDs and zero-based cell indices at that instant |
| `bodyTicks` | Sum of living headcounts across the measured steps. Divide onsets by this to compare runs with different populations and durations. |

A sustained tangle of two animals for 100 ticks adds one onset and 100 pair-ticks if it began during the run. If it was present when loading the save, it adds zero onsets, 100 pair-ticks and 100 initial pair-ticks. Counters live outside the simulation. Restarting a measurement from a checkpoint starts a new baseline and leaves the saved trajectory unchanged.

## Did a learned change affect the next command?

For worlds with developmental inheritance (rules 24 onward), compare two consecutive checkpoints from an uninterrupted run. Use the same backend and the actual gap in ticks. Omit `--native-gpu` for CPU saves.

```sh
node scripts/audit-growth.mjs earlier.ngz --ticks 1200 --native-gpu --expected later.ngz > decisions.jsonl
```

The tool observes the first decision after matching growth channels receive a learned change. A duplicate of that organism must reproduce its real outputs, random draws, sampled actions and actuator commands exactly. A second duplicate starts with the same sensory input, memory, random state and actuator cooldowns. Only the newly received learned fraction is removed, retaining the parental baseline and the offspring’s other learning. Neither copy interacts with the running world.

Each line reports a decision. The input and output counts refer to changed channels. The localUnits count tracks local memory units that received changed coefficients at growth. `actions` lists changed samples, including whether the corresponding motor received a learned change. `physical` lists changed commands after thresholds and clamping. An empty list is meaningful. Several channels can activate together. A change can be arbitrarily small and does not establish a benefit to the organism. An organism that dies before acting contributes no decision. Activations before loading the initial checkpoint are outside the observation window.

The summary on standard error includes the uncompressed final checkpoint’s SHA-256. With `--expected`, accept the output only on a successful exit with `verified` true. Interventions between saves, changes in the solver or a different world can invalidate a comparison. Without a reference checkpoint, only the individual decisions are checked.

## Does inherited learning change a life?

Start with a CPU checkpoint from rules 43 or later. The following example uses Node 24. The first command makes a new run. Replace the example path with the checkpoint file it prints.

```sh
node scripts/run-world.mjs --out ./runs --scale 4 --seed 7319 --ticks 1200
node node-harness/newbornField.mjs ./runs/run-XXXXXX/tick-000000001200-1.ngz --enroll 32 --count 6 --ticks 240 > lives.json
```

The [newborn comparison](../node-harness/newbornField.mjs) admits candidates over the next 32 ticks, ordered by tick and ID. It counts everyone born in that window and follows the first six with a motor, a controller and an active inherited change. Each gets 240 ticks of follow-up from its own birth. The program runs one whole world at a time. It reads the source afresh for each comparison and writes a JSON report to standard output. Large worlds can take a long time. A short enrollment window and a small count reduce the work without simplifying physics.

1. **Ordinary run.** Record the newborn's individual state, parents, source of its controller and early observations. Keep the full simulation running, including future growth, learning, neighbors, water and reproduction.
2. **Sham.** Rewrite the same values in every enrolled controller. Require equal reports and byte-identical uncompressed final checkpoints. Check the input archive digest before accepting any further replay.
3. **One recipient at a time.** Match the original specimen at admission. Before its first action, restore the active recurrent and local weights to that individual's own innate values after mutation, and sensory history weights to their zero baseline. Leave the inherited body, receipt records, inactive connections awaiting growth and ability to learn alone. With `--mechanisms`, also rerun each affected group separately. Effects of different groups can interact.

The result measures the contribution of acquired changes expressed at admission. Some can have passed through earlier ancestors. This experiment holds conception fixed. It cannot reconstruct how the parents might have reproduced if they had never learned.

### Reading the report

- `counts` includes ineligible newborns. Use `--ids 1650,1651` in place of `--count` to study specific eligible births. An ID outside the window or without a qualifying change fails explicitly.
- Each `without.all.difference` is ordinary minus alternate reserve gain, including energy allocated to offspring. Death leaves zero reserve. The report keeps deaths and animals without comparable first motor records in the outcome counts. Raw motor samples require identical first input bytes, actuator identities and keyed draws. A sample is a command before the actuator converts it to physical work.
- `firstAge` uses ticks since admission. Food, prey, paid growth, investment, a reproductive event and death are separate observations. Null means the event was unobserved within that individual's window. `children` counts actual live offspring through either parent, including posthumous admissions. Compare roles and journey times across histories. IDs assigned after histories diverge can belong to different animals.
- From rules 57 onward, `firstSeeds` follows the first seed formed on each parental side, recording release, contact, landing, attempts and resolution in world ticks. A pending seed can still sprout. Earlier worlds lack the journey record. Rules 43–44 also lack the sensory receipt ledger available from rules 45 onward.
- Reserve, lifetime and number of children measure different things. Siblings, interacting neighbors and repeated descendants in a single basin are dependent observations. A cohort mean alone cannot establish an evolutionary advantage.

### One seed, three outcomes

Under rules 58, seed 7319, the first six eligible newborns in the 4× example showed three positive and three negative reserve differences at age 30. At age 240 two signs had reversed and one difference was zero. All twelve paired lives reached the same observed first feeding, growth and reproductive ages. A longer follow-up revealed an effect that the early observations missed.

```sh
node node-harness/newbornField.mjs ./runs/run-XXXXXX/tick-000000001200-1.ngz --enroll 8 --ids 1650,1651 --ticks 1312 > parents.json
```

At age 95, #1650 grew a second fang. It first took prey energy from #1670 at age 131. On that same tick, 1,338, #1651 released pollen. It reached #1650 at tick 1,440. The resulting seed landed at tick 1,550 in all three histories.

| Active learning restored to innate values at birth | Attempts | Outcome |
| --- | ---: | --- |
| Neither parent | 6 | Sprouted at tick 1,758, after the seed parent died at 1,589 |
| Seed parent #1650 alone | 22 | Sprouted at tick 2,008 |
| Pollen parent #1651 alone | 53 | Expired at tick 2,479 |

Both the seed's position and its neighbors mattered. At the sixth attempt, light and nutrients were sufficient. In the ordinary world the closest pair of cells cleared the required gap by 0.432 units. Testing the other landing site, 0.726 units away, left the embryo short by 0.225 units. In the seed-parent replay a resident blocked both sites. These extra placement checks kept the rest of each world fixed at that instant. They explain that opportunity only. The three outcomes concern one selected cross, with no general estimate of the reproductive value of learned behavior.
