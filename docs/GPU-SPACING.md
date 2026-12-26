# Wider channels in GPU worlds

New resident GPU worlds add 12.5% to each dimension. The same founding population occupies 26.56% more area, so average density at birth falls by 20.99%. A 4× world grows from 2,400 × 1,760 to 2,700 × 1,980. A 32× world grows from 19,200 × 14,080 to 21,600 × 15,840. Creatures keep their size and speed.

| Tidelands 4×, seed 1467904446 at tick 0 | |
| --- | --- |
| ![Classic Tidelands map](images/gpu-spacing-classic.jpg) | ![Same terrain and founders with wider channels](images/gpu-spacing-wide.jpg) |
| Classic | Wider channels |

Both views fit the whole world. Look at the distance from the big northern island to the small island below it. Each run starts with 176 organisms, 2,267 cells, 3,238 food particles and seven vents.

## What stays fixed

The launcher first generates the classic map. It finds low-cost paths through deep water, wraps them across the edges and opens them into channels. On continuous seabeds it makes fewer, wider cuts. A path can still cross a shelf where deep water offers no route. The seabed tint softens abrupt drops at display time.

Every original tile keeps its physical size, depth, land, light, nutrient supply and weather timing. Each new tile starts as deep water with no sunlight or local food production. Founders move as intact bodies. Currents, rocks, vents and floating food move with their home tiles. The GPU draws new food proposals in the original coordinates, samples the original climate neighborhood and sends each proposal to its relocated tile. Water, food and organisms can cross the new channels. Different currents, grazing and competition can change how much energy actually reaches living tissue.

Open a supported GPU save using its original seed, size, habitat and body settings. It selects its original spacing automatically. The current world stays available until the replacement passes validation, so a switch can temporarily require memory for both. Use `&spacing=classic` on a resident GPU URL to start a fresh control. The worker simulator keeps the original geometry.

## What changed in the runs

The median distance to the nearest other shallow patch grew from 105.73 to 131.97 world units. Of 187 patches, 92 gained distance, 95 kept the same distance and none moved closer in this sample. These were 16 maps across Tidelands and Archipelago at 4× and 8×. The [measurement script](../scripts/measure-gpu-spacing.mjs) identifies connected patches of at least 256 tiles at depth ≤ 0.47 on the original map, including land. It uses four neighbors, wraps both axes and measures between the nearest tile centers of the same groups on each map. [Patch distances](data/gpu-spacing.csv)

At tick 12,000, the [four rendered runs](data/gpu-spacing-runs.csv) on the seed pictured above had different outcomes.

| Habitat | Classic population | Wide population | Change in organisms per unit area |
| --- | ---: | ---: | ---: |
| Tidelands | 2,042 | 1,751 | −32% |
| Archipelago | 644 | 1,030 | +26% |

Each pair shares a starting population. Both versions produced births and predation, with no capacity blocks. This is one run per condition. A wider sea cannot guarantee lower density after reproduction or prevent crowding on a productive shore.

## Verification

Run `node scripts/measure-gpu-spacing.mjs` for geography and `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu*.test.mjs` for the GPU suite. All 146 tests passed on this machine. They include a controlled check of food locations and energy during regional weather changes, save switching in both directions, and recovery from a damaged file.

The [32× Archipelago timing run](data/gpu-spacing-cost.csv) used seed 1469804446 in isolated hardware Chrome with a 1,536 × 1,200 viewport. Both worlds started with 11,264 organisms and 142,899 cells. Each draw advanced eight ticks and waited for GPU completion. After one warmup round, the median of eight alternating 48-tick rounds was 68.8 ticks/s with classic spacing and 63.2 with wider channels. Median paired cost rose by 1.38 ms per tick. This measures the opening population and includes rendering. The grid grew from 3,072² to 3,456² and the live populations began to diverge during timing.
