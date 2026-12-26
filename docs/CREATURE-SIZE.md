# Half-size creatures

In the GPU preview, choose **Body plans & size → Half size → Start GPU world**. Normal is the default. Starting a new world replaces the current population. Save first to keep a running world.

Both views below show the same founder at the same zoom in 4× Tidelands, seed 1321.

| [Normal GPU world](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=tidelands&seed=1321) | [Half-size GPU world](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=tidelands&seed=1321&bodyScale=0.5) |
| --- | --- |
| ![Nine cells at normal size](images/gpu-size-normal.jpg) | ![The same nine cells at half size](images/gpu-size-half.jpg) |

Each GPU launch starts with 176 organisms in a 2,700 × 1,980 world. At half size, the same map spans twice as many body lengths in each direction. Zoom can reach 1,200% for inspecting small features. An archive restores its own creature size when the habitat, starting plans, seed and world size match.

In one 12,000-tick run at half size, the population reached 1,130 living organisms at generation 11. There were 2,162 births, including 458 germinations, and 1,208 deaths. All sampled cell positions and spring lengths were finite at 1,200-tick intervals. At the last sample the 99th percentile of current length divided by rest length was 1.43. These results cover one world. They leave the long-term effects on ecosystem balance open.

## Worker version

Open the habitat selector and choose **Creature size → Half size**. The two launches below use Tidelands at 4×, seed 1321.

- [Normal size](http://127.0.0.1:8754/observatory/?size=4&habitat=tidelands&seed=1321)
- [Half size](http://127.0.0.1:8754/observatory/?size=4&habitat=tidelands&seed=1321&bodyScale=0.5)

## What changes

The same 2,400 × 1,760 basin spans twice as many body lengths in each direction. The terrain, water resolution, food particles, rock size distribution and starting count stay fixed. Placement checks use the live geometry, so a smaller organism can fit where the larger one would have to move. Rocks also avoid occupied space and may land elsewhere. In seed 1321, 171 of the 176 starting centers matched. Both populations had the same cell types in the same order, 2,190 cells and 2,849 springs.

The inherited blueprint stays in its original units. Expression scales cell radii, spacing, rest lengths, growth, regeneration and placement bounds. A child inherits the plan without shrinking it again. Live tissue and saved joints already carry physical measurements. Bending stiffness uses the squared lever length. Mass, axial spring stiffness, damping, timestep, motor impulses and long-range sensing remain on the original scale.

These choices matter. A mouth sweeps a narrower path. An unshaded chloroplast with no competition can claim half as much sunlight because its claim scales with radius. Shorter rods cost less to build. The water moves just as far per tick, so an animal can drift farther in body lengths. No compensating changes were made to food supply, metabolism or reproduction.

## Observations

Chrome WebGPU, parallel water and body workers, rules 209. Each run started with 176 organisms. Counts are cumulative from the start. The last column is the 99th percentile of current joint length divided by rest length across all living springs at the sampling tick, including active muscles.

| Seed | Tick | Size | Living | Births | Deaths | Max generation | Length / rest, p99 |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 3,600 | Normal | 242 | 184 | 118 | 5 | 1.19 |
| 1321 | 3,600 | Half | 138 | 97 | 135 | 4 | 1.34 |
| 502223776 | 3,600 | Normal | 254 | 194 | 116 | 4 | 1.23 |
| 502223776 | 3,600 | Half | 145 | 130 | 161 | 3 | 1.37 |
| 1467904446 | 3,600 | Normal | 413 | 335 | 98 | 5 | 1.17 |
| 1467904446 | 3,600 | Half | 308 | 276 | 144 | 4 | 1.35 |
| 1321 | 12,000 | Normal | 933 | 1,805 | 1,048 | 13 | 1.20 |
| 1321 | 12,000 | Half | 476 | 970 | 670 | 12 | 1.46 |

Both longer runs continued from their 3,600-tick saves. The physics instability counter recorded zero removals in all runs. Geometry checks every 600 ticks found finite positions, positive radii and finite spring ratios. The smaller bodies had more relative stretch in every pair. These runs give an early indication of stability. They leave open the rates of missed contacts, long-term survival of particular diets and whether sparse colonies stay isolated.

## Rendered throughput

Private Chrome 159 on an Apple M5 Max, 1,721 × 963 CSS pixels at device pixel ratio 2, speed 4×, four body workers and one water worker. Each trial loaded the corresponding tick-1 save of seed 1321, warmed up 120 ticks and timed 360 ticks with the viewer on. Four runs per size started the timing window with 176 animals. The ending counts were 175 normal and 170 half.

| Size | Ticks per second, in trial order | Median |
| --- | --- | ---: |
| Normal | 157.6, 167.4, 156.5, 169.2 | 162.5 |
| Half | 149.7, 169.5, 158.6, 174.0 | 164.0 |

The timing ranges overlap. Smaller bodies still require every cell, spring, sensory and water update. Later populations diverge, so their rates would measure different workloads.

## Repeating the comparison

For each seed, use the same options with `--body-scale 1` and `--body-scale 0.5`. A saved world owns its creature size. Omit the size flag on resume. The following commands exercise the headless runner and record the same coast at a fixed zoom. The headless runner's worker configuration can differ from the interactive viewer.

```sh
node scripts/run-world.mjs --webgpu --controller adaptive --habitat tidelands --scale 4 --seed 1321 --body-scale 0.5 --ticks 3600 --out artifacts/half
node scripts/record-basin.mjs --controller adaptive --habitat tidelands --scale 4 --seed 1321 --body-scale 0.5 --camera fixed --x 850 --y 574 --span 198 --width 900 --height 720 --fps 24 --ticks-per-frame 1 --seconds 5 --out artifacts/coast-half.mp4
node scripts/bench-rendering.mjs path/to/tick-1.ngz 1 --dpr 2 --warm 120 --ticks 360 --order on,on
node --test node-harness/tests/{bodyScale,halfGrowth,browserLaunch,ownerMotion}.test.mjs
```
