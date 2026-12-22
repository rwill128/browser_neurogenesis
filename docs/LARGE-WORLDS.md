# Measurements on connected worlds

These runs use the full organism model at every distance. All cells, springs, nervous systems, rock contacts, food, flowing pigment, pollen and seeds keep advancing outside the viewport. A snapshot of geometry and textures lets the camera draw a completed tick while a dedicated worker computes the next one. The viewer can discard a superseded snapshot. The physics engine still computes every tick.

## Abundance

Choose **Abundance** from the map menu to fit the whole basin. Look for sharp changes in population across short distances. Choose **Food** or **Prey** to see where those sources have supplied the most lifetime energy to individual organisms. A patch dominated by light can still contain a few successful hunters. A dot marks an individual with at most three others of its diet in the square around it. Tap the patch to see every animal there, with other diets dimmed. Choose **Fit world** to zoom out.

Each square covers 200 × 200 world units. Each living organism counts once at the mean position of its cells, irrespective of its size. **All** includes those with no intake yet. The other three counters use the same lifetime totals as **Diet**. In an exact tie, Light takes precedence, then Food, then Prey. The numbers in the key describe the outlined square. Moving over the overview or panning the close-up changes which square is sampled.

Sample centers are spaced 40 units apart. The windows overlap, so adding adjacent counts would count some animals several times. Near a wall the entire window moves inward. Colors interpolate between samples on a fixed scale from 0 to 80 or more across all sizes, filters and times. WebGL draws contours every four organisms where the spacing is visible. The exact numbers remain available even above the color range. The map reads the displayed frame and works in recordings and linked worlds without changing the simulation or requesting an animal inspection.

## Throughput and responsiveness

Tests used seed 1321, Tidal Basin, an Apple M5 Max, Node 24.24.0 and Chrome 159.0.8154.108. The baseline is [checkpoint 05](https://github.com/rwill128/browser_neurogenesis/commit/88f7576). The comparison is [checkpoint 20](https://github.com/rwill128/browser_neurogenesis/commit/cfeaca83488d9fcb19adb7a2583a13af305eea73). Other experiments shared this machine, and thermal and scheduling variation can affect short trials.

| Workload | Baseline | Checkpoint 20 |
| --- | ---: | ---: |
| 8× CPU, 42 ticks, mean elapsed | 12.73 s | 8.16 s |
| 8× WebGPU during continuous zoom, simulation ticks/s | 6.65, 7.14 | 8.99, 8.79 |
| 8× WebGPU, 95th percentile time between camera frames | 237.5, 219.3 ms | 17.7, 17.7 ms |
| 16× WebGPU during continuous zoom, simulation ticks/s | 1.63 | 2.20 |
| 16× WebGPU, 95th percentile time between camera frames | 926.4 ms | 18.2 ms |

At 8× the CPU trials used the old, new, new, old order. Timing covers the step calls, excluding construction and digest computation. Elapsed times were 13.375, 8.375, 7.939 and 12.083 seconds. This gives **56% more CPU ticks per second**. At ticks 10, 20, 30, 40 and 42, all four runs agreed on a SHA-256 digest of sampled organism and neural state, particle and carrier positions, and seven physical fields. The tick-42 digest was `1edea135325ddbeabcd9b185053d20d380286e851470bd0519ad138472cc832b`. The sample does not cover every hidden variable. Other tests compare whole serialized worlds across a pause and resume, and individual original and optimized calculations.

Browser trials measure the running app with WebGPU water and WebGL2 rendering. The 8× comparison alternated versions as above, with at least 42 measured ticks. The 16× pair used at least 24. Frame time measures animation callbacks while the camera zooms every frame. A smooth camera can still be showing the same organisms while the next tick computes. A pause takes effect at a complete tick boundary. At 16× one such pause took 668 ms. A simulated second takes 60 physics ticks.

At 16× after 20 ticks the packed neural matrix experiment moved JavaScript heap usage from 1,639 to 1,161 MiB. Including backing buffers, the measured total changed from 1,826 to 1,839 MiB. This leaves more space below the heap limit, but a growing world can still exhaust memory. On the older 8× archive at tick 1,200, the same metric fell from 1,065 to 950 MiB.

## Reproduce the comparison

From this checkout, use the benchmark scripts with two isolated source trees. Use a new directory for each archive. Run the two CPU commands again in reverse order. The browser benchmark needs Chrome and the Playwright dependency described in the README.

```sh
mkdir -p artifacts/before05 artifacts/after20
git archive 88f7576 | tar -x -C artifacts/before05
git archive cfeaca8 | tar -x -C artifacts/after20
node node-harness/bench-world.mjs --scale 8 --ticks 42 --check-every 10 artifacts/before05
node node-harness/bench-world.mjs --scale 8 --ticks 42 --check-every 10 artifacts/after20
node scripts/bench-viewer.mjs --scale 8 --ticks 42 artifacts/before05 artifacts/after20 artifacts/after20 artifacts/before05
node scripts/bench-viewer.mjs --scale 16 --ticks 24 artifacts/before05 artifacts/after20
```

For an established world, pass `--resume FILE.ngz --warmup 5 --ticks 16` to the CPU benchmark. A resumed trial needs a revision with the checkpoint reader. A CPU and a WebGPU run use different numerical solvers and can evolve differently. Compare like backends for equivalence.

## What happened as the population grew

![Tidal Basin at tick 1,200 with 7,084 living organisms](images/basin-1200.jpg)

In a separate 8× CPU experiment, the 3,712 initial organisms shared a continuous 4,800 × 3,520 world. At tick 2,400 there were 7,981 living bodies, 59,503 physical points, 91,921 springs, 11,347 cumulative births and 7,078 deaths. The oldest generation number was 9. The observer first reported a sustained split in the tick-1,560 sample and counted nine at tick 2,400. Another 501 changes were provisional. One short run cannot establish that different branches will coexist in the long term.

Across 15 survey regions, there were 369 body arrivals, 1,923 pollen arrivals and 167 seed arrivals. One region recorded four body arrivals and no incoming seeds alongside 442 local births. A crossing can be repeated by the same individual. This measures traffic and does not prove genetic isolation. Future comparisons should include the survival and reproduction of arrivals, local consumption of energy, and whether predators, mobile grazers and neural tissue persist through changes in resource availability.

## Record from a save

The [headless runner](HEADLESS.md) writes a compressed file you can reopen from **Worlds**. With Chrome, Playwright and FFmpeg installed, render a continuation directly from that file.

```sh
node scripts/record-basin.mjs --resume FILE.ngz --camera reveal --seconds 5 --fps 30 --out artifacts/reveal.mp4 --metadata artifacts/reveal.json
```

The first frame uses the checkpoint tick plus any `--start` warm-up. Supply `--follow ID` to track a specific living organism. The camera favors a surviving parent or offspring after death. At the default cadence two full steps separate consecutive frames. This reconstructs a continuation from the checkpoint. Later manual interventions are not stored in the earlier checkpoint.

A test recording followed organism 5898 from tick 1,200 through 1,498. It held a rock at ticks 1,200, 1,260 and 1,320, released by 1,380, held again at 1,440 and was free at 1,498. Its learning update count grew from 72 to 102. A causal claim about learning would require a controlled comparison with the same policy frozen.

### Return to one site

To watch a spawning ground, a patch of shade or a current crossing a reef, hold the camera at a world coordinate. The same command can be used on successive checkpoints. A site has no tracked organism, so a death or a new arrival does not move the view.

```sh
node scripts/record-basin.mjs --resume FILE.ngz --camera fixed --x 655 --y 131 --span 94 \
  --ticks-per-frame 1 --seconds 4 --fps 24 --width 1024 --height 768 \
  --out artifacts/site.mp4 --metadata artifacts/site.json
```

The origin is the upper left. The short side of the frame covers the requested span in world units until the whole world fits. Near a wall, the camera shifts just enough to keep the frame over the world. Metadata reports the requested site and the actual view. A point outside the world is rejected before stepping. Omit `--follow` with this camera.

In the 4× seed 7319 placement trial, this view from the tick 2,400 checkpoint captured two seeds from #1421. The first sprouted above the rock at tick 2,416 with pollen from #660. The second sprouted farther up the frame at 2,447 with pollen from #2301. The seed parent and the first pollen parent were already gone at the start of the recording.

## Full 32× native GPU replay

A 19,200 × 14,080 basin began with 59,392 organisms, 476,160 food particles, 10,240 rocks and 241 populated survey regions. The solver used the 3,072² grid and a hardware Dawn adapter on Apple Metal. A tick-30 checkpoint held 60,903 living bodies, 579,005 points, 975,301 springs and 14,270 pollen grains or seeds. At tick 42 the restored world had 61,594 bodies, 986,822 springs, 19,931 carriers and 239,197 accumulated learning updates on living neural controllers. This is an early engineering trial. It says little about how a mature 32× ecosystem will fit in memory.

Four fresh Node 24.24.0 processes reopened the same 3,479,683,532-byte rules-1 file from the [checkpoint 36 engine](https://github.com/rwill128/browser_neurogenesis/commit/854ffb4) with a 40 GiB heap limit. One mode accounted for external buffers against V8's global limit. Trial order was enabled, default, default, enabled. Times below include the first step after restore and exclude the state digest. Peak memory here is the largest resident set sampled at step and load boundaries.

| External accounting | Restore, seconds | Mean seconds per step | Major collections during load | Peak sampled RSS, GB |
| --- | ---: | ---: | ---: | ---: |
| Default | 83.57, 76.17 | 4.66, 4.53 | 103, 99 | 14.44, 14.46 |
| Global | 33.95, 37.42 | 3.33, 3.56 | 6, 7 | 20.51, 20.83 |

The four final samples agreed on organism IDs and energies, age counters, point positions and exertion, hidden states, biases, update counts and seven physical fields. These timings preceded the split readback change. A 32× readback now exposes at most one 36 MiB plane to JavaScript at a time, down from 180 MiB. All five planes must arrive intact before they can replace the previous sensor state. Smaller snapshots up to 64 MiB and browser readbacks keep the previous path.

To compare two revisions, use the same save, Node options, driver and hardware. Supply an unpacked source directory as the final argument to benchmark another checkout. The standard benchmark also hashes particle and carrier positions. The timing below waits for each GPU step to finish.

```sh
node --max-old-space-size=40960 node-harness/bench-world.mjs --native-gpu --resume FILE.ngz --ticks 12
node --max-old-space-size=40960 --external-memory-accounted-in-global-limit node-harness/bench-world.mjs --native-gpu --resume FILE.ngz --ticks 12
```

The writer also matters for long experiments. At 8× tick 2,400 the original writer took 6.89 and 6.75 seconds. A pooled block writer took 4.31 and 4.46 seconds in the middle two trials. All gzip level 1 outputs matched. The original 32× save took 577 seconds. Reopening that save and writing the identical compressed bytes took 140 seconds with the pooled writer. The initial and restored processes had different memory histories, so the last two times are illustrative.

## Record a linked world

Run `node scripts/run-world.mjs --out runs --viewer --paused --forever --native-gpu --scale 8`. Use the ordinary runner’s heap, scale, CPU or resume options for your world. The same recording protocol works with the larger Node-only sizes. Both commands must use a version with guarded stepping.

In another terminal, copy the local watch link from the first terminal and paste it at the hidden prompt. These commands work in bash and zsh.

```sh
read -rs BASIN_WATCH_URL
BASIN_WATCH_URL="$BASIN_WATCH_URL" node scripts/record-basin.mjs --watch \
  --camera reveal --seconds 8 --fps 30 --out movie.mp4 --metadata movie.json
unset BASIN_WATCH_URL
```

Keep the watch link private. The recorder accepts it through the environment and contacts only the loopback runner. Chrome uses the Observatory’s real WebGL renderer and display precision. The runner keeps all physics, controllers and full-precision save data. Chrome, playwright-core and ffmpeg are required.

Each frame shows one completed tick, starting at the current paused tick plus any `--start` warm-up. Eight seconds at 30 fps records 240 frames and advances 239 ticks after warm-up. Thirty fps is half speed. Use 60 fps to play back at one simulated second per second. The recorder leaves the world paused at the last captured tick. Avoid a finite --ticks limit that would stop the runner before its final frame is fetched. Save or stop the runner separately when finished.

Use `--camera fit`, `--camera follow --follow ID --span 150`, `--camera fixed --x 655 --y 131` or `--camera reveal`. Omit seed, scale, habitat, CPU and checkpoint options from the recorder. The optional JSON report stores every frame’s tick, camera, actual counts, lineage and reproduction metrics, GPU publication number where available, and a hash of the original PNG before lossy MP4 encoding. After a resume, GPU publication starts at zero independently of world tick.

Other viewers can inspect the simulation. Editing it, advancing a tick, or starting playback during recording invalidates the recording. A conflicting recorder step is rejected without mutating the run. A network failure aborts the movie and cannot rewind any step the runner has already accepted. A busy recording can take much longer than the movie’s playback duration.

### Record a growth site

Use the one-based site number shown in **Development**. Set the watch link privately as above, then follow a living organism by its individual ID. For example, this command starts 150 ticks into a paused save and records 451 consecutive frames. The numbers refer to a rules 37 save at tick 600, seed 1321, 8× native WebGPU.

```sh
BASIN_WATCH_URL="$BASIN_WATCH_URL" node scripts/record-basin.mjs --watch \
  --start 150 --fps 25 --seconds 18.04 --camera follow --follow 4593 --growth-site 1 \
  --width 1344 --height 864 --span 82 --out growth.mp4 --metadata growth.json
```

The same option works with a browser `--resume` recording. For a cyclic instruction, rings follow the latest paid build. For an older or noncyclic site they show all its traced living cells. A cell can be lost or lack a traceable origin. The label and the JSON entry for each frame give only the cells that can still be identified. A return to the same phase does not prove identical expression. If the subject dies, this camera holds its last position and marks the loss instead of following a relative. The subject and site must exist at the first recorded tick.

### Follow one command

![A swimmer in the recorded 8× world with a polar plot of the three commanded vectors](images/swimmer-command.jpg)

Choose an individual and an actuator by the label in **Sensory history**. At the first recorded tick the name must match exactly one row. The recorder keeps that material address through growth, even when its display number changes. Losing the part ends the measurements. It never switches to another organ of the same name. This works with either the paused watch link or a browser replay. Choose one overlay per recording.

```sh
BASIN_WATCH_URL="$BASIN_WATCH_URL" node scripts/record-basin.mjs --watch \
  --fps 24 --seconds 25.04 --camera follow --follow 3628 --command 'Swimmer 1' \
  --width 1344 --height 864 --span 68 --out swimmer.mp4 --metadata swimmer.json
```

Mint is the actual sampled command. Blue leaves out learned combinations of signals. Violet omits individual and combined sensory-history contributions. All three use the same neural state and exploration draw. Amber identifies the strongest individual omission at that decision. The polar plot uses the same orientation as the scene, with effort increasing away from the center. Dots fade over one simulated second. During cooldown the panel gives the tick of the previous command and the per-frame JSON keeps the gap. The arrows on the body appear only at a fresh decision. The live viewer also plots effort for the last six simulated seconds.

The example used an 8× native WebGPU archive at tick 600, rules 39, seed 1321. The same swimmer issued 201 commands over the 601 consecutive frames. The median absolute difference in requested direction between mint and blue was 28.9°, taking the shorter arc. In 69 decisions it reached 45° or more. The tick 1,200 archive matched the uninterrupted run byte for byte after decompression. See [the sensory experiments](SENSORY-HISTORY.md) for what can be inferred from a command.

## Lower starting density and later crowding

Checkpoint 45 added the 4× option, kept 8× as the default and reduced starting density from 58 to 44 organisms per 600 × 440 area. The fluid grid, material density, and the maximum count of 144 living organisms per unit area stayed fixed. A moving-camera Chrome run comparing checkpoints 44 and 46 at 8× measured 7.64 and 8.19 ticks/s before, 10.75 and 10.43 after. At 4× the two runs measured 44.88 and 44.82 ticks/s. Those are early measurements over at least 60 steps each. They include the density change as well as the faster contact search. The machine was also running long experiments.

Separately, on a mature 8× WebGPU archive with 8,007 organisms, an interleaved comparison of the contact and eye changes with dense reef buckets in both variants measured median tick times of 575 and 541 ms. Another 48-tick replay matched the full decoded checkpoint. These searches reuse exact spatial coordinates while updating the bounds of bodies that have moved. A blocked first choice triggers the complete visibility search.

The seed 1321 rules 6 WebGPU run at 4× grew from 704 to 1,812 living organisms at tick 1,200 and hit 2,304 at tick 2,400. Lower starting density gives more space at first. Admission, germination and survival determine later spacing. At tick 3,840 the run had 2,303 organisms and its latest reported median tick took 112 ms. Those later timings come from the Node runner.

The linked 32× recording followed a denser, older world from ticks 30 to 173. Its 144 consecutive frames each matched the runner's population, births, deaths, maximum generation and geometry counts. The last frame contained 69,634 organisms, 664,219 points, 1,119,536 springs, 10,240 rocks, 589,285 particles and 72,510 pollen grains and seeds in a 19,200 × 14,080 world. The simulation used a 3,072 × 3,072 fluid grid. Recording took about 14 minutes. At 24 frames/s, one frame per physics step, the movie plays at 0.4× simulated time. The final compressed checkpoint was 3,775,946,228 bytes.

## Physical spacing at birth

Counts alone miss local overlaps. In five CPU starts per size (seeds 1321, 17, 42, 77 and 2026), the lighter starting density still left 618 of 3,520 initial occupants at 4× and 2,408 of 14,080 at 8× with at least one cell intersecting a neighbor. Under rules 8 an independent sweep over the same seeds found **zero** such intersections at either size, including when checking the larger repulsion distance. The counts and inherited blueprints stayed intact. Rocks are placed after the initial population.

Only blocked starting positions are drawn again. The retries run on an independent seeded stream. A direct newborn also checks its actual cells against its parent, rocks, the boundary and children already admitted this tick, including germinating seeds. Other live bodies retain the existing center and clearance check. An organism can fit between a parent's arms. Interactions, crowding, predation and subsequent physical contact remain possible. This change addresses placement, with no promise that local densities remain low after reproduction.

## Controller memory after a restore

A mature 8× checkpoint at tick 3,000 contained 3,152,617 neural channel labels, of which 429,003 had distinct text. A dictionary local to restoration lets equivalent labels reuse the same immutable string. Every organism and gamete retains its own private arrays, learned weights and neural history. The temporary dictionary clears at 524,288 entries and ignores labels longer than 256 characters.

On the same Node WebGPU run, post-collection heap fell from 1,992 to 1,778 MB just after restore and from 1,949 to 1,744 MB after 42 ticks. Restoring took 14.61 seconds versus 12.58 seconds. Tick throughput showed no clear change. All 1,214,389,588 uncompressed bytes of the resulting state matched, with SHA-256 `881a3114ac69b7a1dea152fbb4521aea41d5d694cb07a714051ecfb57c0611ba`. Counts and gains come from an older archive with coordinate-based labels. More recent worlds use shorter organ identifiers.

### Running a mature world after loading

Checkpoint 62 restores points, springs, particles and vectors using the same local classes as newly created physics records. The loader supplies the saved fields to empty instances without drawing random numbers or adding newer defaults. Files and simulation rules are unchanged.

On a 4× WebGPU world in Chrome, seed 1321, rules 14, starting at tick 3,600, the median time per tick after loading fell from 53.13 and 53.01 ms to 48.21 and 48.25 ms in two pairs run in opposite order. Each arm warmed up for 60 ticks, then measured 200. All four decoded tick 3,860 files matched byte for byte (203,203,156 bytes). A denser pair starting at tick 8,400 with 2,254 organisms took 64.03 and 57.75 ms with identical final files. These measurements describe stepping restored worlds on one machine. Fresh worlds, file loading time and other browsers can differ.

### Moving shade

Rules 18 model a distant light source 45° above the upper left of the map. Each fixed or drifting rock projects an ellipse onto the plane occupied by organisms. The transition runs from 80% to 120% of the ellipse radius. Diffuse light supplies 20% of the unshaded local value even in full shadow. Where projections overlap, the strongest obstruction wins. These are modeling choices. The simulation still resolves one plane, with no vertical migration or shadows from tissue.

Eyes use both the illumination of their target and the clarity of the path to it. The same incident light reaches receptors, photosynthetic cells, reproductive resource checks and dormant seeds. A moving rock reveals the current underlying light, including any local brush edits. The Light map samples the center of each grid cell. A receptor near a shadow boundary can read a different value within that cell. Depth and the initial survey remain fixed.

Each tick recreates the index from physical rock positions. Only affected texture cells need extra work. On one Apple Silicon run the prototype rebuilt its index for 640 rocks and replayed 36,546 sampled 8× light queries in 0.136 ms median. That figure excludes rendering and the rest of the simulation. The index is derived again when loading a world. Older saves retain their original lighting.

### Fresh and restored cell layout

Checkpoints 65 and 68 reserve frequently used fields on each mesh point so an eye, an older cell and a freshly grown tip can share the same JavaScript object layout. The binary writer omits unfilled slots. The reader first checks that the original sequence of keys can be represented exactly. Unknown keys, unusual orders and explicitly encoded undefined values retain the sparse representation. Code inspecting a fresh point's own keys can now see extra undefined fields.

These Chrome WebGPU pairs on Apple Silicon measure median time per simulated tick, including the browser driver call and waiting for water to settle. They exclude drawing and file I/O. Within each row the full decoded checkpoint after stepping was byte-identical. The two changes address different populations, so their percentages cannot be added.

| World | Ticks measured | Original | With shared layout | Checkpoint bytes |
| --- | --- | ---: | ---: | ---: |
| Fresh 4×, rules 18 | 1,521–1,630 | 38.06 ms | 34.25 ms | 135,595,715 |
| Fresh 8×, rules 18 | 721–795 | 156.83 ms | 144.42 ms | 566,584,566 |
| Restored 4×, rules 14 | 8,425–8,524 | 59.86 ms | 53.72 ms | 239,939,071 |
| Restored 8×, rules 14, CPU profiler enabled | 3,629–3,703 | 280.56 ms | 261.90 ms | 1,141,456,927 |
| Restored 8×, rules 14, profiler off | 3,629–3,703 | 273.17 ms | 267.16 ms | 1,141,456,927 |

The 8× reduction in median time ranged from 2.2% to 9.2%. In the first unprofiled pair, the 95th percentile worsened from 324.48 to 364.21 ms and mean time rose from 280.63 to 284.28 ms under load. In the reversed unprofiled pair median time fell from 272.63 to 247.64 ms, mean from 277.39 to 249.82 ms and 95th percentile from 309.66 to 262.46 ms. Its final checkpoint matched the same 1,141,456,927 bytes. The improvement in sustained throughput varies with load. On 4× the mean fell from 60.47 to 54.91 ms.

### A limit on batching neural activity

An 8× snapshot at tick 3,606 contained 6,293 neural decisions. Of those, 97 bodies had already experienced a change in energy since the tick began. Seven of those were about to train on that change. A batch built from tick-start observations would give them different feedback. The recurrent update also changes the action in the same turn.

An isolated WebGPU trial reproduced just the input-to-hidden multiplication using single precision. With weights and inputs already resident it took 1.2 ms. Repacking, transferring and reading out the real values brought the median to 23.0 ms versus 10.1 ms in the existing CPU loop. All 70,971 results differed from the double-precision reference. That approximation was never applied to live decisions. Investigate more work that can remain on the device between ticks, and keep comparing complete trajectories.

## Local fertility and the population limit

Rules 22 retain 44 initial organisms, 465 food particles and a maximum of 576 reproductive particles per 600 × 440 area. Increasing the separate safety limit for living bodies from 144 to 180 per area gives a 4× world 2,880 places and an 8× world 11,520. A parent’s fertility roll still responds to its neighbors within 45 units, energy, nutrients and dye. The total number of organisms elsewhere no longer lowers this probability. Placement, living-tissue checks and seed dormancy still apply. A finite storage guard can still affect distant regions when the world fills.

The Ecosystem panel reports the number of ticks on which that guard deferred at least one eligible attempt. The headless progress record, save and census also contain an `admissions` object. Its `parentTicks` count includes parents ready for their fertility roll, after the local resource check. Its `seedTicks` count includes settled seeds whose light, nutrients, boundaries, substrate and spacing allow germination. A repeated wait counts again on the next tick. The `delayedTicks` field counts such ticks once even when several organisms wait. These numbers cannot establish how many extra births would have succeeded. They exclude a shortened litter when at least one place remains.

### Paired replay of a crowded region

Three experimental continuations started from the same 4× WebGPU snapshot at tick 8,400 with 2,142 residents, seed 1321, rules 19. Each advanced 1,200 ticks. These isolate the fertility and capacity changes from later changes to contact and learning. The first row used the original engine.

| Fertility and limit | Final residents | Direct births | Germinated | Deaths | Blocked parent turns | Viable seed waits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Global and local, 2,304 | 2,303 | 1,405 | 452 | 1,696 | 16,602 | 106 |
| Global and local, 2,880 | 2,480 | 1,621 | 423 | 1,706 | 0 | 0 |
| Local, 2,880 | 2,566 | 1,719 | 452 | 1,747 | 0 | 0 |

In 10,902 blocked parent turns the world had space at the start of the tick and earlier births took the final slots. In 7,171 of those cases every prior admission was more than 600 units away. With one slot left, parents in the earlier half of the update order reached a roll 69.64% of the time, compared with 32.66% for the later half. That establishes a timing bias. Most parents eventually had a chance. The local run still had pronounced regional differences, ending with 1,116, 293, 409 and 748 residents. Natural differences in abundance are expected. No region has a quota.

### Recovery after consumption

Rules 23 restore 2.275% of each depleted patch's deficit every 12 ticks. The previous rate was 2.6%. In the absence of consumers, a patch now recovers half its deficit in 6.02 simulated seconds, up from 5.26. The starting field, local maximum, uptake radius and costs stay the same. A distant population has no effect on this rate.

A fourth continuation of the same 4× snapshot used local fertility, a 2,880 limit and the slower recovery. Over 1,200 ticks, 1,571 direct births, 407 germinations and 1,767 deaths left 2,353 living organisms. No eligible parent or viable seed waited for a slot. Regional births were 857, 233, 318 and 570. The share of residents with another center within 15 units fell from 18.32% with local fertility alone to 15.30%. This measures proximity. It does not establish that tissues touched. The mean count of neighbors within 45 units fell from 5.77 to 5.22. The population still grew by 144 over the final 600 ticks. A single short continuation cannot demonstrate long-term stability or predict other seeds.

## Recurrent training on wide sensory inputs

Checkpoint 74 uses a small WebAssembly SIMD module for the input gradient. Each lane works on a separate sensor column. Products and additions still occur in double precision in the original newest-first order. There is one reusable 512 KiB scratch space per worker. A host without SIMD or permission to compile WebAssembly, an oversized window or an irregular observation falls back to the original JavaScript implementation. Regeneration instructions are in [the compiler script](../scripts/compile-input-gradient.mjs), and the [readable kernel](../native-core/wasm/recurrent_input.wat) is checked in alongside the embedded bytes.

The same 8× rules 14 snapshot at tick 3,600 contained 8,959 organisms, including 6,294 with neural tissue. After 28 warm-up ticks, a 75-tick hardware WebGPU comparison in Chrome measured 242.48 → 227.78 ms for the mean whole tick and 255.48 → 241.13 ms at p95. In two separate Node processes the median complete tick regressed from 348.60 to 360.94 ms despite faster training. To control for load, two further native Dawn runs alternated the kernels on opposite schedules. Over the same 75 ticks per method, the median time in training fell from 27.38 to 15.45 ms, and the median whole tick from 338.65 to 325.49 ms. The candidate was faster on 59 of the 75 complete ticks. Saves matched byte for byte within each runtime. No cross-runtime identity is implied.

### Avoiding transient objects during a physical step

Two pairs of browser runs in opposite orders resumed an 8× rules 14 checkpoint with 8,959 organisms at tick 3,600. Each used 28 warmup ticks followed by 75 timed ticks. Across the two pairs, the mean time per tick fell from 224.83 to 219.39 ms (2.42%). The medians were 223.41 and 217.80 ms. The 95th percentiles were 236.77 and 234.09 ms. This is a measurement on one Mac and workload. Timings include the hardware water solve and the browser round trip.

The optimization moves shared cost calculations outside the cell loop, keeps acceleration and flow samples in scalar variables, and avoids starting a reef query in cells already known to be open water. The first contact still uses the entire body’s velocity before that impact. Pinned cells continue to test their grip. All four uncompressed final checkpoint streams were identical at tick 3,703 (1,141,456,927 bytes). Separate tests check velocity sampling, energy accounting and successive impacts.

### Repeated steps in an 8× world

A rules 51 CPU run (seed 7319) had 3,665 organisms at tick 2,400. Six fresh Node 24.24 processes resumed the same checkpoint, warmed for 80 ticks and measured 560 ticks each. The order was baseline, fluid change, both changes, then the reverse. Each repeated pair produced the following means on an M5 Max with other worlds running. The last column counts garbage collections in the timed interval.

| Version | ms per tick | Median ms | 95th percentile ms | Collections |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 153.12 | 146.85 | 192.31 | 428.5 |
| Skip redundant velocity clamps | 152.40 | 148.44 | 181.99 | 241 |
| Also reduce per-body work | 147.34 | 144.19 | 171.14 | 219.5 |

The CPU fluid pass leaves in-range floats untouched. The body change defers dye sampling until needed and avoids clearing already empty sets. The two baseline means were 159.30 and 146.95 ms. The full change measured 148.59 and 146.10 ms. The reduction in collection count was more consistent than the timing difference. All six uncompressed checkpoint hashes matched at tick 3,040 with 3,887 living organisms.

A separate native WebGPU comparison started from 7,656 bodies at tick 4,800 under rules 48. With 46 warmup and 115 measured steps, the baseline means were 255 and 308 ms, bracketing two changed runs at 292 and 284 ms. That solver bypasses the CPU clamp loop. These timings show no clear speedup. All four final 1,041,767,523-byte checkpoint streams matched at tick 4,961.

## How storage limits changed reproduction

In a 4× Tidal Basin run with seed 1321, rules 24 and native WebGPU, tick 8,400 had 2,663 living organisms and 7,522 drifting seeds and grains. Two experimental continuations of that save raised the body limit to 7,200. One also raised the drift limit to 65,536. Only the two limits and the check allowing this specific older save to load were changed. All three trajectories had 2,860 organisms, 17,479 cells and 8,255 drifting particles at tick 9,000. The two experimental trajectories still agreed at tick 9,600.

| Limits on bodies and drift | Tick | Living | Cells | In drift | Pollen released since start | Germinations since start |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2,880 and 9,216 | 10,800 | 2,879 | 15,495 | 7,117 | 94,661 | 4,788 |
| 7,200 and 9,216 | 10,800 | 3,893 | 20,468 | 9,216 | 98,595 | 4,474 |
| 7,200 and 65,536 | 10,800 | 3,857 | 20,355 | 10,791 | 101,078 | 4,511 |
| 2,880 and 9,216 | 12,000 | 2,878 | 13,643 | 6,284 | 107,413 | 6,199 |
| 7,200 and 9,216 | 12,000 | 4,595 | 21,262 | 9,216 | 115,666 | 5,598 |
| 7,200 and 65,536 | 12,000 | 4,661 | 21,480 | 13,211 | 124,912 | 5,970 |

The original run postponed reproduction on 2,790 ticks by tick 12,000. In the first experimental run the last pollen slot repeatedly filled. A controlled test showed that later donors then lost the opportunity to pay for and release pollen. A change to a single birth or release can alter subsequent random draws. Differences in the table are outcomes of divergent trajectories from one save. They cannot estimate how many extra organisms a particular region ought to contain.

Rules 26 retire both density limits for new worlds. The engine keeps the full local tests and the array length bound. It streams ancestry records in batches at every scale. During a second 4× comparison of rules 25 and 26 from seed 1321, all physical and neural frames were byte-identical at ticks 1,200, 2,400 and 3,600. The ancestry tables matched after reassembling batches, and the only header differences were the rule, retired admission counters and archive layout. The same CPU fixture run for 330 ticks before and after this code change produced identical checkpoint hashes under each of rules 22–25.

## Compare two regions

In **Ecosystem**, open **Compare regions**. The first selection starts near the camera and the second at a distant survey site. Choose other regions by name or tap the small map. Each dot represents one resident. **Visit** moves the camera. The comparison stays put while you inspect individuals or pan away.

Choose **Mark this tick** to remember the counts in every region. You can change both regions after marking. In a recording, seek to any other observation. The balance always runs from the earlier tick to the later one, even if you scrub backward. Moving across a border and back contributes one entry and one exit. A seed is counted as an organism only on successful birth. The mark belongs to the viewer and clears when switching worlds or recordings.

![Two deep basins at tick 2,400 in a 16× world with 29,591 residents](images/compare-regions.jpg)

### Two ways a population grew

From ticks 1,200 to 6,000 in a single 16× Tidal Basin, both of these populations grew. The sources of that growth were different.

| Observation | Deep basin 43 | Deep basin 48 |
| --- | ---: | ---: |
| Living at 1,200 | 214 | 152 |
| Births − deaths | 1,344 − 1,369 | 783 − 616 |
| Entries − exits | 758 − 546 | 53 − 94 |
| Net change | +187 | +126 |
| Living at 6,000 | 401 | 278 |
| Incoming seeds | 213 | 13 |
| Incoming pollen | 7,782 | 705 |

The regions are roughly 3,980 units apart. The counts cover **all** borders. Crossings do not imply a journey between these particular regions or successful reproduction. The run used native WebGPU, seed 7319, rules 32, current 65 and mutation 80. The world grew from 22,311 to 40,364 residents during this interval. The results describe a growing population in a single run.

The intake table describes the residents at the displayed tick. Each organism with positive recorded intake contributes equally. For each, divide the energy obtained from each source by its total gross intake before storage limits. Some of that energy may have been obtained elsewhere. At tick 2,400, the 114 contributors aged 120–599 ticks in region 43 obtained an average of 24.4% from particles, compared with 6.8% for 39 contributors of those ages in region 48. The age window helps compare animals of similar ages. It does not establish that they share a developmental stage.

## Regional ancestry

In **View layers → Ancestry**, pin a census at a completed tick. You can also start in **Ecosystem → Regions → Compare ancestry**. The numbered boundaries follow the exact survey cells used to assign residents. Choose a row to visit it, or select an individual to see its ancestral regions. A census can start at any point in a run. It stays active when you return to Natural, and travels with a world save. A linked run shares one census among all viewers. Confirming a new one replaces that comparison for everyone on the run. Save first to preserve both.

| Color | What you know about a living individual |
| --- | --- |
| Blue | It was alive at the census. Its earlier region appears in the inspector even if it moved. |
| Mint | At least one path leads to an ancestor that lived outside its current region at the census. It can also have local ancestors or a missing path. |
| Gold | Every parental path is known and leads to the current region at the census. A path may have crossed a boundary in between. |
| Purple | Some ancestry is unknown and no outside source is established. An earlier donor could have died before the census while its seed or pollen survived. |

Both parents pass on their sets of source regions. Each living body counts once. A thousand descendants can share one ancestor. Pollen, a drifting seed, the movement of a parent or the movement of the individual can all produce the same color. This measures pedigree connections. It cannot estimate migration events, inherited DNA fractions, continuous isolation or the survival of learned behaviors. Existing named branches are independent of the comparison.

The follow button picks a living descendant with at least three consecutive births in its current region along one path to an outside source. A birth elsewhere restarts that count. **Another** cycles through the qualifying individuals in ID order. No organism receives extra resources, help with reproduction or a fitness bonus for appearing here.

### Example after the census generation died out

In a 4× Tidal Basin with seed 1321, rules 27 and native WebGPU, I pinned the census at tick 600 with 1,062 residents. At tick 1,800, #2247 in Open channel 3 traced back to Open channel 1 through at least three successive births in its current region. At tick 3,600 all of the original 1,062 were gone. The comparison still worked.

| Region at tick 6,000 | Residents | Outside link | Local only | Unresolved | Of those with an outside link, at least three successive local births |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open channel 1 | 1,162 | 0 | 1,149 | 13 | 0 |
| Deep basin 2 | 377 | 162 | 215 | 0 | 60 |
| Open channel 3 | 305 | 146 | 159 | 0 | 65 |
| Sunlit shelf 4 | 173 | 101 | 72 | 0 | 31 |

The largest region had no *confirmed* outside link among its living residents at that snapshot. At tick 1,800 it had five. Loss of those links is compatible with earlier exchange. These counts describe a single trajectory and depend on when you take the census.

The extra history is optional. A compact bit set stores source regions for each living organism and each parent still needed by pollen or dormant seeds. Dead paths with no living or pending descendants are periodically reclaimed. Pinned snapshots send the viewer one extra status byte per organism and the source list only for the selected body. Unpinned saves keep their previous format. To read a new pinned save with an older build that understands the same simulation rules, clear the census in this build and save a separate copy.

## Paired learning gradients

The delayed learner has two calculations for each sampled action. One updates the network from the reward it has already received. The other keeps track of how a later payoff should change the weights. Both calculations visit the same sensor history and recurrent weights, in the same order. On central controllers the two lanes of a 64-bit floating point SIMD instruction can carry the two calculations together. The source in `native-core/wasm/recurrent_input.wat` also shares the staged sensory rows and reuses their storage while paying and aging past decisions.

The module uses the existing 512 KiB per worker. Persistent policy and eligibility state stays with the organism. Networks with local recurrent tissue still use both general backward passes. Histories wider than the available scratch space fall back independently for the backward pass and for settling the trace. Machines without WebAssembly SIMD use JavaScript. The two lanes never combine into a single reduction. Changing the summation order can change a much later reproductive decision.

### Chrome measurements against 49f48cc

Both copies used the complete hardware WebGPU field and awaited readback after each tick. The camera and snapshot transport were excluded. With seed 1321 in an 8× Tidal Basin, the comparison warmed up for 80 ticks and timed the next 200. Each version ended with 3,634 residents and identical checkpoint fingerprints. This is an early population in which many learning updates still happen on the same ticks. The machine was also simulating other worlds.

| 8× Chrome | Mean ms/tick | 95th percentile ms/tick | Mean µs/learning update |
| --- | ---: | ---: | ---: |
| Baseline | 97.83 | 169.31 | — |
| Paired | 93.26 | 142.28 | — |
| Baseline, timing individual updates | 100.37 | 173.83 | 28.84 |
| Paired, timing individual updates | 97.31 | 147.20 | 19.91 |

The instrumented trials made 66,534 updates apiece. A 4× seed 7319 check with 60 warmup ticks and 220 timed ticks made 18,592 updates each. Training fell from 26.69 to 19.52 µs per update and the mean tick from 23.45 to 22.63 ms. The gain in whole-world throughput is much smaller than the saving in training. Run multiple comparisons before drawing conclusions about another machine or a mature population.

### Repeat the timing and determinism check

Use a checkout with Playwright Core and Chrome. The harness alternates the first runner every two ticks, which also reverses the order on successive ten-tick training cycles. It hashes each complete uncompressed checkpoint as a sequence of 4 MiB blocks, then compares the hashes of the concatenated block digests and the byte counts. Different states fail the check. The optional training timer changes timing overhead.

```sh
base=$(mktemp -d)
git archive 49f48cc sim-server/public | tar -x -C "$base"
node scripts/bench-paired-worlds.mjs "$base" --rules 27
node scripts/bench-paired-worlds.mjs "$base" --rules 27 --training
node scripts/bench-paired-worlds.mjs "$base" --rules 27 --training --scale 4 --seed 7319 --warmup 60 --ticks 220
```

## Timing an established population

A fresh basin omits much of the work in an old ecosystem. Use two **trusted local checkouts** and the same WebGPU save. The runner imports each checkout's Chrome driver. Keep enough memory free for two copies of the loaded world. There is no live viewer during the measurement.

```sh
node scripts/bench-restored-worlds.mjs /path/to/world.ngz /path/to/previous-checkout . --warmup 60 --ticks 160 --block 20
```

Each process reopens the save independently. After warmup, they take turns advancing the same tick range, reversing first position every block. The timer inside Chrome covers each full step through fluid readback. Playwright calls, startup, rendering and saving are outside the timer. Both final uncompressed streams must have the expected tick, equal length and the same SHA-256 digest before timings are reported. Two-tick blocks are useful for small worlds but triggered long stalls on large saves when switching processes. Repeat with reversed checkout order and inspect both throughput and the distribution of tick times.

### Three workers, shadows and vision

Checkpoint 399 adds `--parallel` to both the comparison and the profiler. It requires the same one water worker and two particle workers as the parallel viewer. Both worlds complete worker startup before timing, including when warmup is zero. The counters show batches dispatched, late returns and particles predicted in timely batches. A prediction can still be discarded when a particle gets eaten. Late predictions fall back to ordinary integration. The CPU profile samples the host page. Elapsed time includes waiting for the workers and the GPU.

```sh
node scripts/bench-restored-worlds.mjs "$save" "$previous" . --parallel --warmup 120 --ticks 320 --block 20
node scripts/bench-restored-worlds.mjs "$save" . "$previous" --parallel --warmup 120 --ticks 320 --block 20
node scripts/profile-browser-world.mjs "$save" --parallel --out "$results" --warmup 100 --ticks 320 --interval-us 500
```

These 12× Archipelagos ran in Chrome 159.0.8154.113 with WebGPU on Apple Metal. Each pair of numbers is the mean milliseconds per tick when launching the previous checkout first and when launching it second. The last column compares pooled time for equal amounts of work. Other background tasks were active. Both orders favored the changes in each sample, but launch-to-launch variation can exceed the difference. These measurements do not predict a particular browser frame rate.

| Seed | Rules | Start tick | End population | Previous ms | Updated ms | Less elapsed time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1336 | 164 | 15,000 | 2,460 | 107.526 / 99.732 | 103.354 / 96.958 | 3.35% |
| 1337 | 164 | 15,000 | 1,992 | 75.229 / 77.168 | 73.992 / 76.264 | 1.40% |
| 1339 | 166 | 12,000 | 753 | 30.286 / 32.343 | 29.785 / 31.773 | 1.71% |
| 1339 | 166 | 18,000 | 1,277 | 43.396 / 49.185 | 42.071 / 47.983 | 2.73% |

All four final streams for each row matched, including all stored fluid, memory, dormant seeds and individual states. Each measured pass launched 320 particle batches with zero late returns. In a separate profiled pass starting at 12,000, 8,506 cells and 5,730 particles were present after warmup. Average time was 28.16 ms including 0.80 ms after the synchronous step. CPU self samples were highest in the energy budget (5.94%), spatial indexing (4.58%) and physical updates (4.58%). Asynchronous work can overlap these functions.

The opening grid pass now submits photosynthetic cells to the shadow map in their original order and unwrapped positions. That removes a second walk through every cell. A world without a grid still builds the map separately. Near a seam, an eye can ignore a bucket if even its closest possible point cannot beat the current visible target. The bounds include endpoints that moved during integration. If a bucket straddles a half-world cut, the ambiguous axis cannot rule anything out. Visibility tests, tie order and the subsequent search for seeds are unchanged.

### Organism storage

A census of 1,541 residents at tick 4,800 had 112 object layouts. A body could acquire reproductive, growth, contact and energy fields in different orders throughout its life. Checkpoint 90 reserves sixteen optional properties on bodies with known headers and retains the order of first assignment separately. It leaves earlier and partial layouts on the ordinary property path. Both the binary and JSON writers enumerate the assigned fields in their original order.

For code that needs the complete list, use `bodyFields(body)` from `classes/bodySlots.mjs`. The reserved slots have non-enumerable accessors. Direct reads and assignments work, but property existence tests also see unassigned slots and object spreads omit assigned optional fields. A shallow copy of assigned fields can use `Object.fromEntries(bodyFields(body).map(key => [key, body[key]]))`. These records are internal to the engine. Saved specimens retain their sparse fields, including explicit undefined values in binary archives.

Chrome WebGPU results on Apple Silicon compared with [checkpoint 89](https://github.com/rwill128/browser_neurogenesis/commit/d79ea4bb97c46b8ad0bdfe7f4111784a7e09d3cc). Values are milliseconds per tick. The first row uses the fresh-world benchmark above. Arrows go from previous to new, including the last trial where the new checkout ran first.

| Population at end | Timed ticks | Block size | Mean | Median | 95th percentile |
| --- | --- | ---: | ---: | ---: | ---: |
| Fresh 8×, 3,761 | 81–320 | Same page | 107.37 → 106.61 | 94.72 → 95.68 | 156.43 → 161.08 |
| Restored 4×, 1,576 | 4,865–5,044 | 2 | 45.75 → 43.48 | 43.05 → 40.35 | 63.00 → 59.20 |
| Restored 8×, 9,287 | 7,253–7,416 | 2 | 527.91 → 524.03 | 347.80 → 338.70 | 1,535 → 1,467 |
| Restored 8×, 9,296 | 7,261–7,420 | 20 | 258.22 → 257.98 | 247.25 → 234.85 | 301.00 → 287.10 |

The 4× result improved by about 5%. The 8× median improved in both restored trials but mean throughput was effectively unchanged. Four separate serial 8× runs in varying machine load were less favorable, with an average of 245.77 → 259.62 ms. The longest stalls varied substantially with competing work. Do not assume a sustained speedup at 8× from this change. The last pair produced identical 1,075,548,600-byte checkpoints, and a separate 330-tick CPU check matched archived hashes across twelve rules versions.

### Numeric controller rows after loading and saving

A restored controller can hold the same weights as a fresh one and still use more memory. On V8, allocating mixed lists and rows of doubles in the same place caused restored rows to hold individual number objects. Even checking a row with the old generic indexing loop during a later save could trigger the same change.

The reader now allocates dense numeric rows separately. For lists of one to seven entries it looks ahead at the tags to choose the allocation. The same reader still validates depth, bounds, references and values. The writer checks dense arrays with the built-in findIndex, including holes. No tags, types on disk, or arithmetic changed.

- **Whole 4× world.** For seed 1321, rules 27, tick 4,800, Node with native WebGPU retained 270 → 238 MB of JavaScript heap after two explicit collections. Buffers occupied a further 103 MB in each. After 36 ticks the heap was 268 → 244 MB and both 177,301,662-byte saves matched.
- **Sample of an 8× world.** At tick 6,600, 384 evenly spaced bodies out of 8,928 included 216 controllers. Retained heap for those bodies was 35.27 → 30.58 MB with 9.31 MB in buffers either way. After loading with the new reader and saving again, 94 of 3,960 output rows retained unboxed doubles with the old writer, compared with all 3,960 with the new writer. All 20,049,401 specimen bytes matched the source. This sample excludes the water, history, GPU and unsampled organisms.
- **Costs.** In a paired WebGPU Chrome run from the 4× save, 42 warmup ticks followed by 130 measured ticks in alternating blocks of ten gave a mean of 45.58 → 44.07 ms per tick. Median was 40.7 → 38.6 ms and the 95th percentile worsened from 63.5 to 70.5 ms. Both complete saves at tick 4,972 matched. Across five saves of 128 sampled bodies, median process CPU time per save was 59.5 → 54.9 ms. Shared load varied. The memory result is more reliable than the speed difference, and no full-world 8× speedup was established.

### Reusing observations and physical samples

Checkpoint 99 keeps a force vector on each cell and a temporary pigment sample on each body. Each recurrent controller can reuse its own numeric observations once learning has finished with them. A ring holds at most one training window and one pending observation. The reader never has to restore the ring. Loaded experience stays in independent arrays. Diagnostic calls still return fresh observations and dye measurements.

V8 allocation sampling with 16 KiB intervals, including collected objects, estimated 26.21 → 22.79 MB allocated per tick for a 4× rules 31 world. This trades some retained memory for fewer allocations. After 30 warmup ticks and an explicit collection, the JavaScript heap measured 259 → 267 MB. From the tick 2,400 save, the full 194,787,890-byte checkpoints after 95 more ticks matched. The allocation reference used checkpoint 97.

The following Chrome WebGPU runs compare [checkpoint 98](https://github.com/rwill128/browser_neurogenesis/commit/b2718266c2aebb1e7038c84c4a79a8953d8a433b) and 99 on the same machine. The benchmark alternated the first process every ten measured ticks. Both final checkpoints matched byte for byte in each pair. Other worlds were running at the same time. Treat small differences in elapsed time as estimates.

| Restored Tidal Basin | Warmup | Timed ticks | End population | Mean ms | Median ms | 95th percentile ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4×, seed 7319, tick 2,400 | 45 | 180 | 1,417 | 35.52 → 34.11 | 34.1 → 33.4 | 44.0 → 37.7 |
| 8×, seed 1321, tick 1,200 | 35 | 140 | 5,916 | 167.87 → 162.83 | 164.9 → 160.9 | 184.1 → 180.9 |

### Sharing contact searches within a moving body

During one body's contact pass, each of its organs inspects much of the same water. The pass changes forces and energy while cell coordinates stay fixed. Checkpoint 100 builds a short list of nearby foreign cells once for that body. Each organ still visits only its original nine grid cells, in the same order. The list uses the coordinates refreshed after earlier bodies moved, grew or lost tissue. The next body builds its own list. Reach beyond the shared bound, large spans and crowded buckets fall back to the original scan. No interaction is discarded when the scratch buffer fills.

In isolated timing of the finalization pass, alternating algorithms between bodies and ticks gave 473 → 381 ns per cell over 260,992 body updates in a 4× world and 929 → 822 ns over 645,001 updates at 8×. Those figures include timing outliers. Most work in the rest of the simulation is unaffected.

Whole-step measurements in Chrome WebGPU compared [checkpoint 99](https://github.com/rwill128/browser_neurogenesis/commit/c223d424aad370879f5000ee2f18e54cecd07a09) and 100. These are established rules 27 worlds with seed 1321. The benchmark alternated the first process every ten ticks. Both final saves matched byte for byte at each scale.

| Starting tick | Warmup | Timed ticks | End population | Mean ms | Median ms | 95th percentile ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4×, 4,800 | 50 | 220 | 1,566 | 34.84 → 33.91 | 34.6 → 33.5 | 38.8 → 37.4 |
| 8×, 6,600 | 26 | 100 | 8,961 | 204.36 → 198.70 | 203.85 → 197.1 | 221.9 → 214.4 |

### Full-grid water on the CPU

Checkpoint 102 advances two adjacent rows of velocity and dye diffusion and four rows of pressure together. Each row leads the next by one cell. That preserves the Gauss–Seidel dependencies. The north and west samples have already been rounded to the new iteration and the south and east samples still belong to the previous iteration. Short leading and trailing runs and leftover rows use scalar updates. The grid, iteration count, boundary conditions, sparse solver and GPU kernels are unchanged.

A comparison on Apple Silicon against checkpoint 98 measured median milliseconds for the full CPU fluid step separately from complete simulation ticks. The two isolated tests used the same saved fields. A full replay on Node included the organisms and all other simulation work. Timing for the whole world has more noise because each version ran in a separate process.

| Workload | 4× | 8× |
| --- | ---: | ---: |
| Node, water | 10.02 → 7.52 | 42.70 → 31.28 |
| Chrome, water | 9.30 → 6.60 | 39.70 → 28.55 |
| Node, full simulation | 40.28 → 37.70 | 339.85 → 330.24 |

The 4× continuation ran from tick 30 to 88, the 8× continuation from 1,200 to 1,231. Both matched the original checkpoint digest. In a separate native WebGPU test, the 8× water step with readback had a median cost of 1.15 ms. The CPU fallback optimization is useful for machines without WebGPU and for replaying CPU archives.

### Overlapping water and spatial indexing

With [parallel CPU water](HEADLESS.md#parallel-cpu-water), the runner gives the same full grid to a second thread while the first indexes bodies, food and terrain. Velocity and dye are available before carriers move or a body senses the water. No delayed readings, missing regions or coarser grid are involved. GPU runs already overlap water with other work.

On Apple silicon with Node 24.24.0, four separate processes per save ran in serial, parallel, parallel, serial order. These are averages per complete tick, after warmup. Process CPU time includes all threads. Other large worlds were running on the machine.

| CPU world at restore | Living | Warmup + measured ticks | Elapsed ms | Process CPU ms |
| --- | ---: | ---: | ---: | ---: |
| 4× rules 66, tick 2,400 | 2,075 | 36 + 96 | 80.25 → 72.77 | 95.78 → 94.05 |
| 8× rules 52, tick 18,000 | 14,308 | 25 + 48 | 255.43 → 217.15 | 285.23 → 270.59 |

A fifth process switched paths within each run, balancing both over the nutrient cycle. Elapsed time fell from 80.73 to 72.47 ms and from 267.82 to 239.16 ms. All five runs per scale agreed on tile activity throughout and on every byte of the final save (312,239,559 and 708,613,619 bytes). Timing depends on spare cores, load and population. The CPU differences are too variable to infer a general reduction in total work.

To try it on a CPU archive, run each command in both orders. Compare `meanMs`, `p95ms` and `checkpointSHA256`. The optional final hash reads the complete uncompressed save outside the timed loop, without writing another file. The regular `sampledStateSHA256` covers selected values only.

```sh
node node-harness/bench-world.mjs --resume FILE.ngz --warmup 25 --ticks 48 --hash-checkpoint
node node-harness/bench-world.mjs --resume FILE.ngz --warmup 25 --ticks 48 --hash-checkpoint --parallel-water
```

### Memory while seeds and pollen drift

Seeds have a full genome and unexpressed neural connections at fertilization. During dormancy the simulator needs their placement disks, ancestry, timing and changing energy reserve. It now stores the remaining body in its ordinary lossless checkpoint representation. Respiration continues every tick. Admission or a direct request for the embryo expands a private, mutable body. Saving can copy its frame and patch the current energy using an offset recorded by the writer. Values that change the encoding length use the ordinary writer instead.

Pollen stores a bit for each neural parameter that might differ from a shared, immutable template. Only changed coefficients are stored again, at the original 64-bit precision. This includes signed zero. The sensory-history suffix stays independent. Small savings under 1 KiB skip packing. Neither change alters the archive format.

These are separate fresh Node 24 processes on Apple silicon with native WebGPU. Each pair loaded one identical world and performed two explicit collections. Values are heap used plus array buffers in decimal MB. They exclude graphics memory, executable code and some native allocations.

|World and tick|Living|Dormant seeds|Pollen carrying weights|Before, MB|Compact, MB|Saved, MB|
|---|---:|---:|---:|---:|---:|---:|
|4× rules 34, 4,800|1,842|1,193|1,151|440.0|384.3|55.7|
|8× rules 34, 1,200|5,673|1,292|4,971|1,390.7|1,295.7|95.0|
|16× rules 32, 1,200|22,311|4,901|20,110|5,500.9|5,131.8|369.1|

Seed 1321 supplied the two smaller worlds and 7319 the largest. The uncompressed checkpoint matched at each size. The 4× world also reproduced the entire original tick 5,400 checkpoint after advancing 600 ticks. Separate isolated measurements of 2,248 real seeds from an 8× rules 33 save showed an extra 0.32 ms of CPU work per fertilization and 0.36 ms per germination, with about 538 ms less work encoding the full set during a save. The memory tradeoff depends on the current number of seeds, their anatomy and the extent of learned changes. Whole-world throughput and garbage collection pauses need separate measurements.

### Resumed populations and new offspring

Checkpoint 113 restores a complete, ordinary adult into the same JavaScript object layout used when a new offspring develops. A private constructor flag skips initialization, so restoration consumes no random draws. The reader defines the validated fields before linking the body to its brain and the rest of the world. Founders and older partial records keep their old allocation path. On V8, this avoids repeatedly specializing the same hot field accesses as the first offspring arrive after loading.

The comparison used separate Node 24.24 processes on Apple silicon with native WebGPU, loading the same seed 1321, rules 34, 4× snapshot at tick 9,000. Its 2,236 bodies included 16,733 mass points. The timer includes the complete simulation step and GPU wait. It excludes loading, rendering and writing saves. The short pairs alternated which version ran first. The longer pair ran the updated version first.

|Warm-up + measured ticks per run|Runs per version|Mean ms before → after|Median ms|p95 ms|
|---|---:|---:|---:|---:|
|45 + 140|2|64.78 → 57.03|63.33 → 55.26|77.53 → 69.51|
|100 + 500|1|70.64 → 60.55|69.11 → 59.62|86.49 → 72.74|

All four short runs gave the same uncompressed checkpoint at tick 9,185. Both longer runs saw 1,071 births and 924 deaths and matched all 267,127,081 bytes at tick 9,600. Host activity varied during the longer pair. Treat the 12% reduction in the alternating runs as evidence specific to this resumed population and runtime. It says little about a fresh browser world or the cost of running many basins at once.

An additional native 8× test of checkpoint 113 used the rules 34, seed 1321 save at tick 1,800. It contained 6,327 bodies and 52,139 cells. Two runs of each version, updated first and last, warmed up for 40 ticks and then measured 85. Mean tick time went from 244.96 to 204.77 ms, median from 231.42 to 200.46 and p95 from 338.51 to 247.29. The four runs emitted identical 879,374,813-byte checkpoints at tick 1,925.

### Fresh populations

Checkpoint 117 prepares the field layout for each constructor when it first sees a supported header. In the first 130 ticks of a fresh 4× world, the observed number of V8 layouts across all body updates fell from 14 to two. Fractional values arriving in initially integer fields had previously caused layout changes across the first few updates. The disposable blank uses the same prototype and never runs a subclass constructor, enters the population or draws a random number.

The measurements below are milliseconds per full physics tick with seed 1321. All trials ran separately on the same Apple silicon machine and excluded initialization, rendering and hashing. Each GPU tick includes its wait for completed water. Timing reflects the host load and runtime version. The final uncompressed world matched by length and SHA-256 within each row.

|World and backend|Warm-up + timed ticks per process|Runs per version|Mean before → after|Median before → after|
|---|---:|---:|---:|---:|
|4× rules 36, Node 24 native WebGPU|45 + 180|2|29.24 → 25.56|27.69 → 23.94|
|4× rules 36, Node 24 native WebGPU|45 + 375|1|32.71 → 29.61|31.52 → 28.30|
|4× rules 36, Node 24 CPU|45 + 150|2|35.22 → 33.66|33.60 → 32.39|
|4× rules 37, Chrome 159 WebGPU|45 + 180|2|21.69 → 20.18|20.50 → 19.10|
|8× rules 37, Chrome 159 WebGPU|35 + 70|2|80.69 → 75.84|76.00 → 70.95|

The 8× Chrome runs finished at tick 105 with 3,216 organisms. An additional four pairs of resumed 4× Node worlds showed no clear gain from preparing a fresh layout once restoration was already optimized. Mean tick time increased 2% across those pairs but fell 0.7% in the reverse-order set. The fresh-world and restore measurements should not be added together.

### Mature springs and drifting embryos

Checkpoint 124 keeps the in-memory field order of growing muscles consistent with other springs. The specimen codec retains the historical order for archives. Both newly launched and restored seeds install dormant storage directly, and pollen checks the same receptive cells in the original order using an array indexed by spatial grid address. This reserves one extra reference per grid cell plus the occupied indices. At 32× the reference array alone can take up to about 3.8 MB. The changes touch storage and lookup only. Processing order, control, physics and the number of inhabitants stay the same.

The paired comparison used the rules 34 native WebGPU archive of the 4× Tidal Basin, seed 1321 at tick 9,000, with 2,236 living bodies, 25,011 springs and 6,751 drifting records. Each trial first advanced 50 steps and then timed 200 complete steps including GPU readback, without drawing or saving. Each arm ran twice, reversing order. Native trials alternated the two worlds in the same process. Chrome used separate clean browsers. The reference was checkpoint 120. A second Chrome comparison used a fresh 8× rules 39 basin of the same seed for 35 warmup and 80 timed steps per trial.

| Full simulation step | Before | After | Change |
| --- | ---: | ---: | ---: |
| Established 4×, Node 24.24 with native WebGPU | 66.50 ms | 62.19 ms | −6.5% |
| Established 4×, Chrome 159 WebGPU | 45.61 ms | 44.99 ms | −1.4% |
| Fresh 8×, Chrome 159 WebGPU | 80.58 ms | 80.15 ms | −0.5% |

Both orders favored the change in each established-world comparison. The fresh result was inconclusive, with p95 rising from 134.1 to 134.7 ms. A separate native allocation sample over 45 steps fell from 30.92 to 27.81 MB per tick. All timings came from the same shared M5 Max and can vary with runtime and load.

For each workload the entire uncompressed checkpoint matched before and after, including water, embryos, pending neural changes and random state. The two runtimes already differed from one another on the established archive. The final digests at tick 9,250 were `7b270f2ec76b70d03ea4b4d3e9a790bb6d51ddb9447dc6fbc2d57a49bc3b6ba7` in native Node and `951f6898737918a0ba1e4d2cf519444858c6d861b47bd5af185e8ae44d961469` in Chrome.

### Motor clocks and cell storage

Checkpoint 130 locates the active controller while preparing the cell clocks, computes common gene limits once per body and avoids rewriting values already in range. New cells declare their optional fields directly so the runtime can store more of them inline. Restoring a compatible record preserves field order, including the distinction between omitted and explicitly undefined values. Every creature retains its own clocks, parameters, feedback and sensory samples.

| Full simulation step | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Established 4×, native WebGPU, alternating blocks | 66.13 ms | 64.77 ms | 2.05% |
| Established 4×, Chrome 159 WebGPU | 42.53 ms | 41.66 ms | 2.05% |
| New 8×, Chrome 159 WebGPU | 81.52 ms | 79.73 ms | 2.19% |
| Growing 8×, native WebGPU, alternating blocks | 154.40 ms | 152.29 ms | 1.37% |

All runs used seed 1321 on Apple Silicon. The established runs resumed the tick 9,000 archive above. The two Chrome orders timed 200 steps per run after 55 warm steps, or 90 after 35 for the new rules 39 basin. The native test used independent Node 24 processes, alternating the first to advance in each block with one active process at a time. The established test measured 72 blocks of five steps per version and favored the change in 48. The growing rules 43 world resumed tick 600 for two trials with the starting order reversed. Each process warmed for 32 steps and measured 21 blocks of four. The change won 27 of 42 blocks, while p95 increased from 186.96 to 188.38 ms. The full tick 716 checkpoint matched across all four processes, with 654,981,767 uncompressed bytes and SHA-256 `a9f915e958eb9834f9006fe9c5e694d99607eab1c284413bb9a2a30e352bd188`.

These are small, machine-specific improvements. Timings include fluid readback but exclude loading, display and hashing. Both versions of each workload produced identical checkpoint streams on the same backend. For an independent comparison, use the [restored world benchmark](#timing-an-established-population) with a checkout of checkpoint 129 as the baseline.

### Short-lived allocations in Node

Node can spend several milliseconds per step collecting temporary objects. On a machine with spare RAM, compare the same saved world with and without a larger young generation. Each command below runs the simulation in its own process. Repeat in reverse order. The benchmark prints a sampled-state digest and timing.

```sh
node --max-old-space-size=12288 node-harness/bench-world.mjs --native-gpu --resume FILE.ngz --warmup 24 --ticks 56
node --max-old-space-size=12288 --max-semi-space-size=256 node-harness/bench-world.mjs --native-gpu --resume FILE.ngz --warmup 24 --ticks 56
```

The measurement below used Node 24.24.0 on Apple silicon and the native WebGPU runner from checkpoint 153. An 8× rules 48 save at tick 4,800 held 7,656 organisms, 61,138 points and 20,087 reproductive carriers. Four fresh processes ran in the order default, larger, larger, default. Each warmed up for 24 ticks, collected garbage, then timed 56 complete steps including water readback. Loading, rendering, saving and hashing were excluded.

| Node setting | Mean ms | Median ms | p95 ms | Minor collections over 112 steps | Mean RSS after timing |
|---|---:|---:|---:|---:|---:|
| Default | 231.87 | 226.26 | 276.44 | 190 | 2,528 MiB |
| `--max-semi-space-size=256` | 217.06 | 211.91 | 257.18 | 48 | 2,844 MiB |

Mean step time fell by 8.2% in one order and 4.4% in the other. The same four runs also compared the full uncompressed tick 4,880 checkpoints. Each contained 1,040,596,566 bytes with SHA-256 `bbc40b44370dcb793f1ae7cb05e4ce43593e81af7f18458309d933e525269b74`. A separate trial during heavier concurrent work gave mixed timing results. These short repeats cover one trajectory, and the resident memory samples exclude possible peaks. Keep the default if memory is tight or a local comparison shows no gain.

### Comparing Node inlining limits

For long Node runs, you can test whether a larger compiler budget helps the simulation thread. These optional V8 flags worked in Node 24.24.0 on Apple Silicon. Check `node --v8-options` first. They may change between releases, increase compilation or memory costs, or slow a different workload.

```sh
node --max-inlined-bytecode-size=1280 \
  --max-inlined-bytecode-size-cumulative=3600 \
  --max-inlined-bytecode-size-small=96 \
  --max-inlined-bytecode-size-absolute=12000 \
  node-harness/bench-world.mjs --native-gpu --resume FILE.ngz --warmup 21 --ticks 45
```

Compare with the same command omitting those four flags. Use the same build, device and archive, reverse the order for the second pair and run one process at a time. The benchmark reports a fingerprint of selected state. A separate comparison of full checkpoint bytes on rules 63 found identical results within each backend. Mean step times fell 5.5% on an established 4× CPU world and 4.2% on a fresh 4× native WebGPU world. On a busy machine the two established 8× WebGPU pairs varied from 2.7% to 17.5% less elapsed time, and main-thread CPU time rose slightly in the second pair. Test on the actual workload before adopting a setting.

### Dormant pollen genomes

A single donor can have many grains afloat. Recognition needs the parent's identity and compatibility genes. Constructing an offspring also needs the detached spring graph and growth program. Checkpoint 153 keeps that program in the binary format already used in a save. A cross decodes the program on demand. Pollen still carries the learned imprint taken at each release, which can differ between grains from one donor. Public access to a donor restores one shared, writable object for all its grains. Saved programs remain independent of changes to the living parent.

Two separate Node 24 processes with native WebGPU reopened the same 16× rules 32 basin at tick 7,200. It held 43,386 organisms, 45,769 dormant seeds and 91,820 pollen grains. Each trial ran seven warmup and sixteen timed steps, excluding saves and inspection. These are binary MiB after two explicit collections, adding V8 heap in use and ArrayBuffers.

| Tick | Previous | Compact | Difference |
|---:|---:|---:|---:|
|7,200|7,732|6,739|−993|
|7,207|7,866|6,872|−994|
|7,223|7,948|6,953|−995|

The JS heap shrank and buffer storage grew. Peak sampled process RSS over the replay including checkpoint hashing was 9,514 MiB before and 10,272 MiB after. A process can retain pages beyond the memory occupied by live objects. Keep the existing process memory allowance. Mean step time was 1,221 and 1,161 ms respectively. Host activity varied, the timing windows were short and 8× timing comparisons varied in direction. Treat this as a reduction in retained data, with no established throughput or peak memory improvement.

The replay included 879 births, 775 deaths, 1,242 fertilizations and 401 germinations. The uncompressed archives matched at both ends, including the final 4,541,737,298 bytes. Direct capture also matched all 13,320 donor snapshots from two 8× archives. Run `node --test node-harness/tests/dormantDonors.test.mjs` for public edits, capture isolation, multiple writers and the seed of an already deceased pollen donor.

## Rocky passages for pollen and seeds

![Grain from organism 622 at tick 170. With the earlier rules the grain is inside rock 60. The new path turns at its surface.](images/pollen-contact.jpg)

At tick 8, #622 releases a pollen grain beside rock 60. At tick 170 its center used to be 14.44 units inside the rock. Under rules 50 the grain meets the surface, slides back out into the water and ends this interval 4.06 units clear. These are two runs from the same starting seed. The line traces each actual position from release.

| Carriers whose centers entered a rock | Rules 49 | Rules 50 |
|---|---:|---:|
| Pollen | 156 of 5,575 | 0 of 5,574 |
| Drifting seeds | 3 of 180 | 0 of 179 |
| Settled seeds | 3 of 116 | 0 of 117 |

These counts pool two 4× Tidal Basins with seeds 7319 and 1321, 160 rocks each, CPU water, 600 ticks each. Every tick the survey compared surviving carrier centers with actual rock radii. A seed can appear in both seed rows. Previously 24 grains penetrated the inner half of a rock and emerged at least 120° around it. In basin 1321, a grain from #478 crossed fixed rock 43 and later fertilized #625. Contact can therefore change which parents a grain reaches. The counts alone do not measure an advantage for any dispersal strategy.

Rules 50 sweep each carrier against the rocks before pollen reception or seed settlement. After rocks move, their paths are checked against remaining carriers, including fresh releases. Contact radii are 0.8 for pollen and 2.2 for seeds. Drifting carriers retain tangential velocity and exchange momentum with movable rocks. A resting seed can be pushed along the bottom without restarting development. If several rocks close around a seed, its contact margin can compress to a 0.8-unit core until the pocket opens. The correction rejects an exit through a narrower gap. Earlier worlds retain their birth rules. Run `node --test node-harness/tests/carrierReefs.test.mjs` for fast crossings, moving obstacles, tight gaps and a save made in flight before #622's grain reaches the rock.

## Starting a large world

The genome generator used to serialize the entire development plan for every age interval. Only the weights of six flat lists change before normalization builds independent stages. Copying those records directly keeps their random draws in order. The region generator now interpolates named fields directly and skips arithmetic on exact zero weights. It still evaluates the two closest regions for the ridge between them.

We timed CPU creation of an unedited rules 50 Tidal Basin in a fresh Node 24.24.0 process on an Apple M5 Max. The timed interval excludes imports and hashing. Each pair starts from the same seed. All pairs matched on the SHA-256 and length of the full uncompressed save at tick zero. The order of versions alternated across seeds. Other worlds were running on the same host.

| Scale | Organisms | Seed pairs | Mean before | Mean after | Time saved |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4× | 704 | 8 | 288 ms | 253 ms | 12.2% |
| 12× | 6,336 | 2 | 1.765 s | 1.381 s | 21.8% |
| 24× | 25,344 | 2 | 7.378 s | 5.992 s | 18.8% |

The larger runs used seeds 7319 and 1321. For 24× these produced 1,595,794,803 and 1,596,947,764 bytes respectively. The optimizations affect initialization and the reconstruction of regional fields on load. They do not speed up an established population. The 24× measurements are two paired starts, so absolute timings on another machine can differ substantially.

For a cold comparison, run the same harness against each checkout from separate processes. The 24× check requires several GiB of free memory. Reverse the order for the next seed.

```sh
node --max-old-space-size=14336 --max-semi-space-size=256 node-harness/bench-startup.mjs --scale 24 --seed 7319
node --max-old-space-size=14336 --max-semi-space-size=256 node-harness/bench-startup.mjs --scale 24 --seed 7319 --root ../prior-checkout
```

## Recombination at shared organ positions

At tick 2,024 in a repeatable CPU Tidal Basin, #2277 emerged from a seed. The two parents had an eye and a chloroplast at opposite positions. The offspring inherited both chloroplasts. Two other positions still carried eyes. The pollen parent #2034 supplied the frame. The seed parent #1825 supplied the neural parameters that matched the offspring's controller.

![Numbered plan and parental alternatives for organism 2277](images/crossed-organs.jpg)

In **Ecosystem → Find an organism**, choose **Role choices from both parents**. Each match has at least two positions where the parents differed. The offspring kept one parent's contribution at one position and the other parent's at another. **Organ role from the other parent** also includes cases where only the parent supplying the copied cells contributed a distinct role.

The numbered cells in the inherited plan correspond to rows in **Where the parents differed**. Shading marks which parent supplied each allele. The last column shows the final plan, including subsequent mutation. A cell can later be lost, and a surviving cell can behave differently. These readings alone cannot establish a fitness advantage.

### What the seed inherits

In rules 51, one parent supplies the physical frame and the other supplies the growth program. The offspring can also receive a connected group of organ genes from the latter. The parents must share the same inherited cell positions. Two positions count as neighbors only if a spring joins them in both plans. Similar coordinates, cell types and ordering in a file are insufficient.

Each proposal starts at a uniformly sampled shared position. Its requested length has probability 0.75 raised to k of reaching at least k cells, including a one-in-four chance of no transfer. Each new cell is chosen uniformly among the unvisited neighbors of the whole group. A proposal stops at the edge of the shared component. The sampler never checks whether the cells differ, work well together, or suit the inherited controller.

The group carries cell roles, grip capability, eye target, neural width, pigment and organ timing and reach genes. The frame retains positions, mass, radii and connections before ordinary mutation and viability checks. The controller still comes from an independent choice at pollen release. Matching ports can inherit part of the parent's learned change. The offspring starts with fresh working memory. Crossover has its own random sequence so that simply visiting more positions does not use up mutation draws.

A parent may die before germination. The seed stores the frame parent, the surviving copied positions and both alternatives where roles differed. New recordings use those per-position sources when tracing inherited tissue. A feeding comparison still needs evidence of a shared position along the physical frame path and can miss pairs linked solely by copied roles. Rules 1–50 retain their original reproduction and recording interpretation.

### Repeat the observation

Run this in the project directory with Node 24. Open the resulting recording, seek to the final sample and enter 2277 in the ID field.

```sh
node scripts/run-world.mjs --out artifacts/shared-roles --scale 4 --seed 7319 \
  --ticks 2024 --review-every 2024 --checkpoint-every 0 --no-stdin
```

Through tick 2,400 in the same run, 365 seed-born offspring entered the water. Of those, 237 had parents with at least one shared position, 177 retained a copied position and 129 retained more than one. Only 24 retained a role that differed from the frame parent's at a copied position. Two showed distinct contributions from both parents, including #2277. Seven of the 24 had already become a parent of an admitted offspring. This short, single-seed observation establishes that the combinations can occur and reproduce. It cannot establish long-run coexistence or selection for any particular combination.

## Growth on unequal supports

A triangular brace joins a new cell to both ends of an existing spring. At tick 4,800 in an 8× rules 51 world, all 738 intact, mature primary braces had exactly equal arm lengths. In the inherited frames of the same population, 23,248 of 24,078 triangles had three different lengths. Equal arms were a consequence of how new material was placed. Mirrored cells already found their own supports separately.

Starting with rules 52, a growth instruction can inherit a signed fraction of the base length to transfer from one arm to the other. New instructions start centered. A duplicate copies the current fraction and can then change independently. Growth mutations use their own sequence within each birth or fertilization event. The fraction is bounded at ±0.30. It specifies neither an organ nor a controller output.

For a base of length d and the old arm length L, the new arms measure L + zd and L − zd, where z incorporates the side of the base being built on. Reversing the two supports while keeping the same face gives the same physical triangle. Construction still costs exactly 2L of spring material. An offset proposal outside the permitted reach fails. Cells, springs, rocks and other bodies can still obstruct it. A reflected copy has to find, fit and pay for its own connections. Each arm grows to its own unloaded length. Forces and movement can make the live lengths different.

### From a saved body to its offspring

In the 8× Tidal Basin with seed 7319 and CPU water, #5724 carried a fraction of −0.05609 at site 1769-0. At tick 2,280 a mature attractor at that site had arms measuring 7.504 and 8.396. In a cross with #5198, #5724 supplied the growth program and #5198 the frame. At tick 2,400 their offspring #6967 had used the same site for a mouth (7.503 and 8.395) and a swimmer (7.163 and 6.402). The longer arm connected to the first anchor in one case and to the second in the other. The offspring's arms are unloaded lengths from the checkpoint.

At that tick, 89 of 3,543 living bodies in the 8× world carried 146 visibly connected, mature primary braces with unequal target lengths out of 646 eligible braces. A 4× run with the same seed yielded 47 of 224 on 31 of 1,186 living bodies. These counts require both arms, the base, and a traceable primary growth position. They omit developing, reflected, detached and unmarked cells. They establish that variation was expressed and transmitted. They do not measure a fitness benefit.

To reproduce with this revision, use Node 24 and the following command. Save files retain their original rules.

```sh
node scripts/run-world.mjs --out artifacts/unequal-arms --scale 8 --seed 7319 \
  --ticks 2400 --checkpoint-every 120 --review-every 120 --no-stdin
```

### Find a living example

In Ecosystem, choose **Grew unequal brace arms** under Find an organism. Follow a match and open the indicated site under **Organism → Development → Growth sites**. Select a particular build to isolate its cells. The same mint and lavender segments appear on the physical springs in the water and in the two diagrams. Both drawings hold the base level and keep each arm on its original side. The unloaded shape uses the three spring rest lengths. The current shape uses the three distances between cell centers. An unloaded triangle can be impossible for springs under strain.

The finder requires a paid growth site, a mature primary cell, both unequal arms and the connection between the supports. It ignores reflected additions and lost structures. Carrying a gene is insufficient. A new frame costs one extra bit per organism plus the selected body's details. Older recordings lacking that measurement still play with the finder option hidden. Load the full save to measure the existing anatomy.

In the same 8× run at tick 4,800, the saved population had 4,447 organisms. Of those, 1,709 had at least one offset instruction, but only 174 had a qualifying brace. Of the 600 intact, mature primary braces, 264 had unequal arms. Other carriers can have unexpressed instructions, tips, unfinished structures or lost parts.

## Turns along a growing branch

In the 8× rules 51 sample at tick 4,800, all 618 measurable elastic joints on primary grown tips shared their own body's one inherited rest turn. Free joints could swing but had no return angle. More than one tip could grow in a single purchase. Of 152 traceable tip-to-tip links, 107 joined cells in the same build. Giving an instruction a different turn only on its next use would leave those sequences unchanged.

In rules 53, each growth instruction can transmit three signed changes to the body's original turn. One sets a local offset. One varies the turn over successive paid builds. The third varies it along the branch. Let u count previous purchases at this site and d be the new segment's depth, starting at 1. The proposal in radians is

```
bend + offset + drift × u / (u + 1) + gradient × (d − 1) / d
```

Each term starts neutral except the existing body bend. The three changes can mutate separately. Each is limited to ±90°, as is the final turn. Both gradients approach a limit so later uses can still respond to changes in the other terms. Retries, rejection and waiting leave the build number alone. All cells in one paid build share u. A site copy inherits the coefficients with a fresh counter. A new organism starts again at zero.

The incoming spring supplies the local axis. A turn changes the proposed position and can therefore change what fits. The same costs, shortening, taper and local clearance rules apply. Reflected cells attach in their own geometry. An elastic joint acquires a reference angle during growth. Free joints can rotate away from the original proposal. The controller receives no chosen posture, behavior or fitness reward from these genes.

### Observe two kinds of variation in one body

In the rules 53 Tidal Basin with CPU water, scale 4 and seed 7319, look for #1284 at tick 1,440. The first build at site 84-0 added an attractor at −13.03°. A later build added an attractor at −8.91° and a neuron extending from it at −11.00°. These measurements use the elastic joints' stored reference directions. The living body can bend under external and internal forces. This example shows that both terms can affect real tissue. It cannot establish that either change improves survival.

```sh
node scripts/run-world.mjs --out artifacts/branch-turns --scale 4 --seed 7319 \
  --ticks 1440 --review-every 120 --checkpoint-every 0 --no-stdin
```

### Reading a branch in motion

In **Ecosystem → Find an organism**, choose **Different branch turns**. A match has two fully grown, unreflected tips with different stored elastic directions on one body. Both tips must still be present and traceable to paid builds. The finder compares the solver's reference directions, so bending a uniform branch in a current cannot produce a match. One extra bit per organism travels in a new rules 53 view. Recordings without that bit omit the finder.

Under **Organism → Elastic joints**, select a row to follow its three cells. Each diagram aligns the incoming rod to the horizontal. Compare the blue reference arm with the gold living arm. Site and build numbers come from the surviving tip's material identity. A build number counts purchases at that site, starting at one. Depth counts segments along the branch. The selected row shows the body's starting turn and any nonzero contributions from the site, reuse and depth when the proposal agrees with the measured rest direction. Terms are rounded separately. A clipped sum is marked. Older recordings can still show known builds without reconstructing missing genetic measurements.

At tick 1,440 in the example above, select cells 1–13–14. Body −13.03°, reuse +4.12° and depth −2.08° give a rest angle of −11.00° before rounding the inputs. The neuron and attractor next to it came from build 3. The earlier attractor came from build 1.

## Inherited mass and reproductive timing

A mutation can split a cell along one of its links without adding mass or cross-sectional area. The former reproductive clock counted the two pieces separately. Among 29 unequal-cell siblings with matching inherited mass and area in two runs (rules 38 at tick 30,000 and rules 48 at tick 12,600), the sibling with more cells had a mean extra wait of 20.93 ticks at birth. The sample includes surviving young pairs from the same direct birth. Different duration genes explain part of the difference.

Starting with rules 54, the base duration still comes from the inherited gene. Each 0.54 units of inherited mass beyond the first adds 20% to the interval. This unit is the midpoint of the starting mass range, 0.38 to 0.70. Sum the living inherited material before rounding to a billionth, so redistributing a fixed amount among several joints leaves the price unchanged. If any inherited tissue remains it counts as at least one unit. Each attached cell grown during life still adds one full unit, including a bud that has yet to reach full mass. When only grown tissue remains, the first surviving unit carries the base duration.

Calculate the wait at birth and each successful attachment. Queued cells, enlargement and loss alone leave the stored interval alone. A later attachment uses the surviving material. The clock influences direct reproduction, pollen release and receptivity. The energy threshold, growth expense, upkeep, space, substrate and seed development still apply independently. Older worlds retain the previous arithmetic, including its whole-tick rounding.

Holding each sibling's duration gene fixed, subdivision now adds zero wait to all 29 pairs. With their actual genes the mean difference is −0.21 ticks. At tick 1,200 of a 4× CPU Tidal Basin with seed 7319, both versions reached generation five. The previous version had 346 fertilizations, 84 germinations and seven expired seeds. The new run had 322 fertilizations, 60 germinations and eight expired seeds. Most seeds still had an unresolved outcome at this point. Those counts alone cannot establish a change in germination probability.

## Heritable variation in motor responses

An aligned output used to copy the parent's starting weights exactly over their shared hidden width. The live copy also received a fraction of the parent's learned changes. Whole rows could be replaced when organs changed. For an existing organ, however, the circuit had no direct way to evolve a small, persistent change in how strongly a particular hidden signal affected that motor.

Three samples of living parent–offspring pairs illustrate the constraint. At the same physical organ and command, both rows and both biases agreed exactly over the common width for 9,851 of 9,886 output pairs in an 8× rules 52 basin at tick 6,600 and 22,686 of 22,851 in a 12× rules 50 basin at tick 7,200. In a separate 8× rules 51 sample at tick 4,800, 8,780 of 8,845 pairs agreed. These samples use seed 7319 and direct offspring with inherited parameters. A family can contribute many observations.

Rules 55 give each matched command a chance to change one inherited connection at conception. Under the Tidal Basin defaults the chance is 4% per pair of outputs. A draw chooses the mean or log standard deviation, then a shared hidden coordinate or the bias, then a step of +0.10 or −0.10 with equal probability. Reject a step outside the starting range of ±3. The mutation slider scales the probability. No organ, behavior, food source or outcome gets special treatment.

The child receives the same step in both the inherited baseline and its live copy. The acquired component still follows the child's inherited retention fraction. An independent counter stream keeps the event separate from the draws for anatomy and reproduction. A later motor uses the same procedure on its dormant copy. Germination, growth and rebinding never resample the edit. New tissue must still match the material and motor role. The mutation ledger counts changed coefficients in proposals, including offspring that never enter the population.

### Three generations of one swimmer

In a 4× CPU Tidal Basin with seed 7319 at tick 2,400, the effort command for the swimmer at position 101/0 has the following measured connection from hidden unit 6, counting from one.

| Organism | Generation | Starting weight | Live weight | Learning updates |
| --- | ---: | ---: | ---: | ---: |
| #1643 | 3 | 0.31655 | 0.27307 | 119 |
| #1950 | 4 | 0.21655 | 0.21473 | 76 |
| #2300 | 5 | 0.21655 | 0.23249 | 33 |

The first change appears between #1643 and #1950. The new starting value persists in #2300. The individual live weights differ. A swimmer can hold a command for several ticks. #1643 and #1950 sampled fresh efforts at tick 2,400, while #2300 next sampled at tick 2,402. Comparing their efforts alone would confound input, memory, exploration and life history. The example shows transmission without establishing an advantage.

## When another generation reaches the landing site first

[Open the interactive clearance comparison](seed-clearance.html) in a browser. It runs offline. The diagrams use the original cell centers, radii and springs at the instant of the placement test. Moving the two proposed embryos by the same offset repeats the living-tissue test locally. The saved outcomes remain fixed. No extra organisms are spawned in either world.

Follow all seeds conceived by tick 1,200 in the two 4× CPU runs above. The last seed in the earlier cohort resolved at tick 2,509 and the last in the new cohort at 2,597. Each run matched its complete archived state at ticks 1,200 and 2,400.

| Seed outcome | Rules 53 | Rules 54 |
| --- | ---: | ---: |
| Conceived | 346 | 322 |
| Sprouted on first attempt | 101 | 68 |
| Sprouted on a later attempt | 88 | 73 |
| Expired | 157 | 181 |
| Eventually sprouted | 54.6% | 43.8% |

Living tissue blocked the first attempt for 223 and 238 seeds respectively. On the final failed check before eventual germination, living tissue alone blocked 47 and 46 seeds, and too little nutrient alone blocked 36 and 25. A single comparison cannot estimate the general effect of a clock change on dispersal. Reproduction changes which relatives are present, the nutrients they consume and the currents they create.

### A single placement decision

In each run #476 released pollen at tick 8. It reached #455 at tick 40. An eight-cell seed settled at tick 177. When it was ready at tick 360 both landings had enough light and nutrients. The minimum allowed distance between two cell centers in these runs was the greater of 1.65 times their summed radii and three units beyond their summed radii.

* Under rules 53, #476 had a child #775 at tick 67. Its child #1000 arrived at tick 312. At the first sprouting attempt, #1000 was the only resident blocking the seed. The closest pair had a center distance of 1.596 against a required 6.493. The seed expired after 62 unsuccessful attempts. Later blockers need not have been the same individual.
* Under rules 54, #476 had a child #771 at tick 63. Its child #1003 arrived at tick 294. The closest pair had a center distance of 13.076 against a required 6.244. The seed sprouted as #1051.

To isolate this one decision, test both embryo shapes at both recorded positions against both populations. Only the choice of resident population changed the clearance result in these eight combinations. This one seed did better in the run where the cohort as a whole had fewer successful germinations.

## Reading a swimmer's neural command

Choose an organism and select a swimmer or jet under **Water impulses**. For a new decision the gold vector gives the command the cell received. The dashed blue vector repeats the last step with the genetic weights and biases of those two motor outputs. Both use the same active brain, including its current memory and the direct and combined sensory signals. The ring shows effort. Angles increase clockwise from right. The turn takes the shorter path across 0°.

The two output pairs control the mean and spread of effort and direction. To compare them, recover the standard normal draw for each component from its recorded sample, mean and standard deviation. Apply that draw with the genetic spread and mean, then decode effort and add the heading at the time of the decision. Preserving only the additive noise would miss a change in spread. In a rules 55 CPU world at 4×, seed 7319, that shortcut would miss by over 5° in 173 of 723 fresh directions at tick 2,400.

Three successive generations carried a swimmer at the same growth site. Each row compares two readings of one decision. Each organism had its own experience and inputs.

| Organism | Tick | Genetic effort | Live effort | Genetic bearing | Live bearing |
| --- | ---: | ---: | ---: | ---: | ---: |
| #1643 | 2,400 | 14.2% | 8.5% | 239.4° | 220.0° |
| #1950 | 2,400 | 35.7% | 32.0% | 158.9° | 153.0° |
| #2300 | 2,402 | 17.5% | 16.0% | 10.7° | 357.5° |

At tick 2,400 the last swimmer was holding a command. It made a fresh decision two ticks later. In the live case a swimmer sends water opposite its command. A jet aims along its command. Current, clipping and inhibition can affect the actual impulse, reported separately in the row.

The difference between the two vectors can include both learning received from a parent and learning during life. It isolates the final motor connections only. It cannot measure the effect of one mutation, reconstruct a whole untrained brain or show whether the change improved survival. Older recordings without these readings still show the original water measurements.

## How inherited sensory responses can evolve

In the 8× CPU world with seed 7319 under rules 55 at tick 3,600, 1,224 living offspring and their surviving neural donors still had matching core origins and widths. Of 171,845 matched sensory columns, 171,809 had exactly the same genetic weights on every unit. All 13,799 hidden biases matched too. Inheritance already transferred learned changes separately, and a new organ could start with fresh connections. A stable organ had little scope for genetic changes to how the brain read it.

The distinction matters before the first training update. In a 4× world with the same seed and rules, #2570 was seven ticks old at tick 2,400. Replay its seven decisions from zero activity, using the stored observations and original motor draws. All 34 sampled values match. Now repeat the sequence with one set of connections restored to its genetic values. These are readings of the last command to the same swimmer, the sixth point in the body.

| Seven-decision replay | Effort | Direction |
| --- | ---: | ---: |
| Received from #2291 | 60.67% | 348.94° |
| Reset sensory input weights only | 52.26% | 306.00° |
| Reset recurrent weights only | 58.84% | 337.36° |

The comparison holds the observations fixed even when an earlier command changes. It shows how much the transmitted weights mattered for this particular decision. Whether any of these commands would lead to more descendants needs a different experiment.

### Rules 56

At conception each shared core unit has a 4% chance at the default settings to propose one change of +0.1 or −0.1. The target is uniform among its matching input connections, bias and matching feedback connections. A physically possible channel is eligible even if its current value is zero. A non-eye's empty sight slots are excluded. Changes reserved for a future organ can only reach that tissue through the existing material and role checks. A separate random stream keeps a silent change from shifting motor mutations, body construction or other decisions.

The same increment goes to the genetic weight and the child's starting weight, leaving the received learning separate. A feedback proposal is rejected if the joint incoming strength of the core and local neural tissue would exceed the existing 0.98 bound. No neighboring weight is rescaled to fit a mutation. Growth and loading never reroll a change. Older worlds retain their own inheritance rules.

By tick 1,200 the new 4× CPU world with seed 7319 had recorded 692 changes to expressed inputs, 15 to deferred inputs, 5 to core biases and 80 to recurrent connections. These counts include conceptions whose seeds may never sprout. They do not measure how often a signal was present, how a command changed or how long the change persisted.

### Two decisions before the first learning update

Two direct offspring in the 4× rules 56 run illustrate paths from an inherited change to a command. Starting from tick 1,200, capture the donor, embryo and child's pre-training history. Replay the original sensory inputs, starting activations and motor draws. Repeat with the single changed weight restored to its pre-mutation value, keeping the received learning on that link.

* At tick 1,332, #1575 had offspring #1724. The recurrent input from unit 7 into unit 3 changed by −0.1, counting units from zero. By tick 1,342 the jet command differed in direction by 1.492° across the two replays. All 45 motor samples across the original ten decisions reproduced exactly.
* Offspring #1719 of #1283 received a −0.1 change to an energy-change input. Its jet direction at tick 1,333 differed by 1.032°.

Muting the relevant source each step eliminated the difference in each pair. Neither offspring had trained, and the jet output weights had no independent genetic change. These cases were selected for a measurable effect. This is a test of the commands on recorded observations, with no estimate of fitness or typical impact.

## Compact growth profiles

A standard profile assigns its own weight to each of the 55 unordered cell-type pairs. Their order is fixed. The simulator keeps those 55 weights at full precision and shares the order. Reading or editing the list through the public property materializes a private mutable copy. Unusual lists, extra fields, shared objects and old archives keep their existing behavior. The checkpoint writer emits the same records and reference numbers directly for compact profiles.

Four fresh Node processes replayed the same 8× rules 56 CPU archive in original, compact, compact, original order. Seed 7319 had 3,976 residents, 37,675 points and 15,779 profiles at tick 1,200. Each process took five explicit collections before each retained-memory reading. Values below are means of two runs per build. Array buffers are counted separately from V8 heap.

| Time | Original heap | Compact heap | Array buffers, both builds |
| --- | ---: | ---: | ---: |
| Loaded at tick 1,200 | 425.8 MiB | 366.5 MiB | 372.5 MiB |
| Saved again at tick 1,255 | 447.3 MiB | 388.2 MiB | 364.0 MiB |

All four full uncompressed checkpoint hashes matched at each endpoint. All 15,750 profiles remained compact at the second save. The reduction was about 59 MiB in this world. Mean wall time across ticks 11–55 ranged from 172.0 to 184.2 ms in the original build and 170.4 to 184.0 ms in the compact build. The measurements do not establish a throughput improvement or the reduction in peak memory on a larger world.

## How pollen and seeds connect regions

In new worlds, open **Ecosystem → Find an organism → Two parents**, select a living offspring and choose **Seed journey → Show sites in world**. The camera frames the historical sites over the water in the current sample. Return to organism resumes following the individual. The observations persist after either parent dies, through a save and in recordings made with the new viewer.

Gold joins the pollen release point to the grain's position at fertilization. The seed launches at the receiving cell's center, which can be several units away. Mint connects this second starting point to the first landing. A moving rock may still displace the seed. The blue ring shows first landing and the mint dot marks germination, before any newborn stabilization. Distances are straight-line displacements between measurements. The display cannot reconstruct every turn in the current.

Choose **Pollen or seed crossed regions** to find a living individual for which a grain's two sites, the floating seed's two sites, or first landing and germination occupy different regions. The search excludes the handoff between grain and recipient. A carrier can also cross and return between measurements. A regional filter applies to the offspring's current location. This search establishes neither lasting gene flow nor the successful formation of a colony.

### Examples in a 4× Tidal Basin

Rules 57 add observations only. In a CPU run with seed 7319, removing those observations and restoring the preceding rule label reproduced the entire rules 56 checkpoint at tick 1,200. All five positions, event ticks and placement counts of the first 64 sprouts matched an independent log at the points of release, fertilization, landing and admission. Five of those offspring had died by tick 1,200.

| Offspring | Observation |
| --- | --- |
| #1223 | Pollen from #451 traveled a net 53.4 units to contact at tick 443. The seed from #542 settled 49.4 units from launch and sprouted at tick 622. |
| #1278 | Neither parent was alive when the seed sprouted at tick 705. |
| #1517 | After landing at tick 553, this seed required 25 placement attempts. It sprouted at tick 1,026. |
| #2507 | Pollen from #2190 left Sunlit shelf 3 at tick 2,120 and reached #2077 in Open channel 1 at tick 2,204. The seed landed at 2,282 and sprouted in that channel at 2,347. |

Forty samples spaced 60 ticks apart contained 309 distinct living offspring with recorded sites. At tick 2,400, 262 remained alive. Only #2507 met the region test across those samples. Organisms that lived entirely between samples could be absent. This frequency is specific to one run and observation period.

## Restoring large worlds

The body decoder recognizes repeated field lists by comparing all their original bytes, including the encoded lengths, against a bounded copy. Each matching list is checked against the current prototype again. The checkpoint reader also checks parsed JSON directly, avoiding a separate string conversion for every numeric array index. Both changes preserve the archive format and validation of decoded names and labels.

Four fresh Node 24 processes restored the 8× rules 57 CPU archive at tick 1,200, seed 7319, in original, revised, revised, original order. The saved population included 3,976 living bodies and 7,683 pollen grains and seeds. Each process had a 2,600 MiB old-space limit, one V8 pool thread and one libuv pool thread. The timed interval covered the read, decompression, validation and world reconstruction. The separate verification pass hashed all 583,760,856 uncompressed bytes.

| Build | Wall seconds | CPU seconds across threads | Retained JS heap |
| --- | ---: | ---: | ---: |
| Original | 3.77 and 4.07 | 6.92 and 7.25 | 367.5 MiB |
| Revised | 3.10 and 3.23 | 6.26 and 6.45 | 367.7 MiB |

Mean wall time fell from 3.92 to 3.17 seconds in this comparison. All four resulting world hashes matched. These are fresh processes with potentially warm filesystem caches. The speed difference need not carry over to a different world, machine or browser. To repeat a restore and verify the source against a re-save, run `node --expose-gc scripts/bench-checkpoint.mjs WORLD.ngz` from each checkout using the same CPU save.

## When an organ skips a generation

In a rules 55 world, #10810 grew a jet. Its child #12400 carried the matching connections but never grew that jet during the observations. The grandchild #13330 grew it again. The controller locus, width, growth site, material anchors and 23 channel identities matched across the relevant specimens. All 211 baseline values were present in the parent’s waiting rows. None matched the newly initialized values in the grandchild. This was an observation from 8× Tidal Basin, CPU seed 7319, at ticks 3,600 and 4,800.

Rules 58 let those **innate connections** survive one additional birth while their tissue remains absent. The first child still receives the ordinary inherited baseline and a fraction of learned changes. Only the baseline of its still-pending sensory inputs and paired motor outputs can travel one birth further. This includes changes to the first child’s baseline at conception. Unexpressed copies get no additional mutation draw. They carry no learned offsets, activity, local units, rewards or history. A network that actually grows the tissue can train and transmit the expressed connections as usual.

* All three controllers must share their original blueprint locus and full hidden width. The embryo must inherit the growth sites and scaffold anchors. An already active or directly inherited channel takes priority.
* The selected neural parent supplies the values. A pollen grain gets a detached copy at release. The donor can subsequently develop, lose tissue or die. The receiving embryo can remain dormant before germination.
* Only actual construction can release a value. The site visit, bud, direction, material witnesses, role and sense or action must match. Both endpoints of a spring must agree. Unused channels expire when the visit closes. Another birth without expression cannot forward a second-hand copy.
* The copy is a subset of one ancestor’s matrix. There is no accumulation of earlier dormant packets. Pollen templates share byte-identical copies from the same donor and store the floats in a separate binary frame. Existing worlds retain their birth rules.

Under **Find an organism**, choose **Wiring skipped a generation**. The count in **Neural activity** is the number of weights and biases restored during this controller’s lifetime. Subsequent training or tissue loss can change the currently active set. The offline census reports living controllers still waiting, those with at least one delivery and total coefficients delivered. Waiting and expression can overlap. The learned-transfer indicators exclude this path.

### First expression in a matched pair

In 4× Tidal Basin, CPU seed 7319, #445 grew a swimmer that #897 had not expressed when it produced #1096 at tick 446. Hashes of the complete living specimen frames in rules 57 and 58 matched at ticks 445, 446 and 722 after excluding the new bookkeeping. At tick 723 both versions of #1096 grew the same swimmer. Under rules 58, 20 input columns and four output rows on a 15-unit core supplied 364 coefficients. On the next tick its water impulse was (−0.03044, +0.00354), compared with (−0.01654, −0.01027) under rules 57. This is a change in movement with a common history up to construction. Neither impulse establishes better fitness.

Across 3,600 ticks, 234 admitted organisms were observed with one or more dormant rows. Ten expressed at least one, all after direct reproduction. One of those ten still had the same living controller at the final census. Some unresolved carriers could still grow. The result measures one seed and observation window. Resuming from tick 1,200 reproduced the entire uncompressed tick 2,400 checkpoint byte for byte.

In the 8× CPU basin with the same seed and rules 58, 887 individuals carried dormant wiring during the first 4,800 ticks. Of these, 34 expressed some of it, including 22 from direct reproduction, seven whose controller came from the pollen parent and five whose controller came from the seed parent in a cross. For example, #6117 was born to #1151 and pollen donor #4412 at tick 1,117. It expressed 196 coefficients from the pollen side at age 19. Four living controllers still showed an expression event at tick 4,800. These counts track individuals once even if different organs grew at different ages.

### CPU water activity tracking

Checkpoint 180 reuses centers computed immediately before the water pass. This is valid until the first body moves, grows or changes order. The CPU marks the same tiles in the same order, clipping each rectangle to the field once. Overlapping bodies still refresh tile lifetimes. WebGPU already skips this CPU pass.

In an 8× CPU save at tick 18,000 (rules 52, seed 7319), the engine had 14,308 bodies and 57,263 mass points. After 25 warm-up ticks, alternating implementations across 24 adjacent pairs reduced mean carrier marking from 11.04 to 0.41 ms. All 24 pairs favored reuse for this phase. Whole ticks averaged 249.59 and 239.17 ms in that comparison. Separate process runs gave mixed results, from 4.4% slower in one order to 8.3% faster in the reverse order. The phase saving is reproducible. The end-to-end effect will depend on the run.

The full 708,613,619-byte checkpoint at tick 18,073 matched across variants (SHA-256 `df2577a3b9ff6b0dfbc0fcd9a34c4a64027bb7cfca9e535094c0ff21c0192480`). A separate hash of the carrier and momentum trackers and their telemetry over all 73 steps also matched. These transient arrays are absent from the checkpoint.

### Observing bodies at their final positions

Checkpoint 181 registers births and records regional movement and meals as each body finishes its last reef and wall correction. The engine visits every animal in the original order. It saves a second pass through the population. The particle and seed passes that follow cannot move an animal. A pre-projection observer can still inspect clearance at birth, provided it forwards all arguments to the reef step.

In two live 4× WebGPU archives, the combined reef and observation work averaged 5.22 → 3.88 ms at tick 20,400 (rules 26) and 4.11 → 3.02 ms at tick 9,000 (rules 34). Both comparisons used 72 pairs of adjacent ticks with randomized order. Whole ticks averaged 52.02 → 49.79 and 51.57 → 50.59 ms. Full checkpoints matched their respective controls. The CPU run above also reproduced both hashes through tick 18,073.

A separate measurement used the fixed geometry of an 8× world at tick 30,000 with 29,096 residents, 94,958 points and 640 rocks. The reef and region work on the bodies alone took 21.59 → 11.79 ms of thread CPU. All 32 pairs favored the combined pass and its results matched. This figure excludes fluid, particle, seed and body integration.

### Finding receptive tissue during grid construction

Checkpoint 182 indexes receptive cells during the same traversal as the spatial grid, before either positions or reproductive reserves change. Each bin keeps the original order of bodies and points, so equal gaps still favor the same parent. A successful fertilization closes that parent's reproductive window immediately. Later pollen grains in the same tick can still encounter another eligible parent. Direct calls to the dispersal system build the index themselves.

At tick 18,000 in the 8× rules 52 CPU world, both searches checked 1,075,764 moving grains over 73 ticks. They returned the same body and point at all 606 matches and agreed on every absence. The final checkpoint matched the one in the CPU water test. A separate corner case placed two identical receptive bodies just across both grid boundaries from three grains. The first two formed seeds in population order. The third continued drifting.

After warm-up, 64 adjacent pairs on that archive averaged 53.46 → 45.96 ms for the grid and dispersal together, including the extra work in the grid. The combined pass improved in 60 pairs. Whole ticks averaged 244.77 → 234.67 ms. In the younger 4× rules 58 world at tick 3,600, the same two phases averaged 5.14 → 5.03 ms over 96 pairs and whole ticks were essentially unchanged. In four separate processes on the mature world, mean tick time varied enough to reverse the sign between pairs (0.8% slower pooled). The clearest saving is in a crowded world's search itself.

### Why 4× speed can look like 1×

World size changes the area to simulate. Speed changes the time allowed for a tick. A 4× world at 1× speed has 16.67 ms per tick. Pressing 4× gives that same world 4.17 ms. When a tick takes 23 ms the worker is already advancing as quickly as it can at either setting. The speed display shows both delivered and requested ticks per second. Camera motion, recording samples and simulation steps have independent clocks.

[Parallel WebGPU](SINGLE-WORLD.md) measures one world with separate workers for water and drifting food. Start it from the local launcher. The option is off by default.

[One world versus two](CONCURRENT-WORLDS.md) measures how much additional work the computer handles when each population gets its own simulation worker.

Checkpoint 219 limits routine fast-forward display packets to 30 per wall second. Each step still runs, including any learning, reproduction, feeding, diffusion and contacts outside the view. A steady-camera Chrome measurement with WebGPU, size 4× and seed 1321 covered ticks 41–250. Archipelago at 4× speed went from 191 to 217 ticks/s. Tidal Basin stayed close to 41–42 ticks/s. Archipelago began with 176 individuals and Tidal Basin with 704. These rates depend on the machine and the evolving population.

Checkpoint 220 uses the bounds already maintained by contact physics. If the previous eye reading suggests a short search, extend that search by the maximum displacement bound of all previously moved cells, keeping the original row and insertion order. A miss or failed optical test still retries the whole radius. The reef mask can certify an empty rectangle before the line-of-sight query. Inspect all candidate rocks as usual whenever that proof fails. Grid refills now reuse two arrays of counts to truncate shrinking buckets. The viewer remembers which outputs are paired motor commands but reads each current sample and learned connection again.

In a paired CPU assay 195,488 eye readings matched across variants. The combined window and mask reduced median eye-search time by about 17%. The full browser effect was much smaller. In Chrome with WebGPU and no display publication, four Tidal Basin trials at size 4× and seed 1321 averaged 22.74, 22.02, 22.31 and 22.21 ms per tick, old–new–new–old, over ticks 41–350. The mean difference was 1.4%, within the variation between runs. The 152,891,752 uncompressed checkpoint bytes matched across all four trials at tick 350. These measurements leave a substantial gap to real time.

Measure the live viewer separately. Run from the repository root with Playwright and Chrome available. Supply two checkouts again in the reverse order to check for drift in machine load.

```sh
node scripts/bench-viewer.mjs --scale 4 --speed 1 --steady --ticks 180 .
node scripts/bench-viewer.mjs --scale 4 --speed 4 --steady --ticks 180 .
```

### Inspecting a paused population

Each full local display packet has a sequence number that keeps advancing across restarts. Selecting an animal on an unchanged, paused frame can return just the inspection record. This keeps the existing geometry, maps and GPU textures. A pending brush stroke, change to a census or other edit still requires a full packet, even if the tick has stayed the same. During play the first response for a new selection can refresh the panel immediately. Subsequent updates keep the ordinary panel cadence.

In Chrome on WebGPU, at tick zero of Tidal Basin, seed 1321, the median time from requesting inspection to receiving a decoded view fell from 1.6, 6.7 and 27.3 ms at sizes 4×, 8× and 16× respectively to about 0.1 ms at each size. Each measurement used 19 selections after warm-up, excluding deselections. The selected observations, development data and grip anchors matched at each scale. This measures the worker round trip and decoding, before painting.

In a separate test on a running 4× Tidal Basin, two control runs of ten successive selections each had median delays of 273 ms from clicking a match to the organism panel filling in. The two updated runs measured 39 and 41 ms. These are interaction times. The physical timestep and the time needed to complete a tick are unchanged.

### Copying a developmental program at birth

Normalizing a growth genome already creates independent weights, age intervals and construction sites. The mutation pass keeps those private tables and repeats the historical JSON conversion only for the small plan and instruction list. It falls back to the full conversion for unusual imported range labels or negative-zero cell type IDs. If anatomy fails validation, the constructor can recover the original blueprint directly from the still-unchanged parent.

In eight alternating pairs of 2,112 mutations on 704 4× Tidal Basin parents (seed 1321, rules 77), mean time per batch fell from 197.6 to 51.1 ms. A separate 1,408-child sample matched every serialized result and the final random cursor. The whole simulation spends far less time here. Two Chrome WebGPU control runs took 22.86 and 22.29 ms per tick from ticks 41 through 350. The two intervening runs took 22.42 and 21.75 ms. All four saves matched byte for byte. On a mature 8× Archipelago resumed at tick 11,400, the two profiled runs took 226.83 and 226.71 ms per tick after 25 warm-up ticks, with identical 967,935,027-byte saves at tick 11,503. These timings do not establish a large overall speedup.

### Local lookups for large terrain maps

When building or restoring a large world, each 512-unit tile in the warped coordinate system retains the sites that might contribute to its gradients or be among its nearest two. The second smallest farthest-corner distance bounds how far the second neighbour can be for any point in the tile. The lookup keeps ties, all sites within the mixing radius, and the original summation order. Maps with fewer than 32 sites use the original scan.

On a 40× Archipelago, 933,121 terrain samples consulted 8.35 candidates on average out of 636 sites for seed 1321. Depth, labels, currents and regional summaries matched. Across seeds 1321 and 7319, a static reconstruction took 1.26–1.36 seconds before and 0.42–0.44 seconds after indexing. This cost occurs at startup and restoration. File decoding, population construction and subsequent simulation ticks are separate.
