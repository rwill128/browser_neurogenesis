# Growing GPU storage

Open a GPU world and pause. **GPU storage** shows how much space the current population reserves for organisms, cells and links. An organism reserves its entire inherited plan at birth, including cells that have yet to grow. For instance, the Tidelands world below had 32,073 living cells at tick 120,000 but reserved 54,476. The capacity column can grow while the world runs.

## What happens after 1,232 organisms?

![Population through ten climate cycles in Tidelands, with the fixed storage limit marked](images/gpu-growth.svg)

We started two 4× Tidelands worlds with seed 1467904446, 176 initial organisms, 10% mutation, default food, sunlight and vents, and no restocking. The old build reached 1,232 by tick 6,000. At tick 15,000 it still had exactly 1,232 and had refused 155,993 birth attempts. The same parents could retry. The expanding world had 2,493 alive, 5,226 births and 2,909 deaths at that point.

| Ticks | Living organisms, sampled range | Mean organisms | Mean live cells | Mean cells per body | Births | Deaths |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0–24,000 | 174–2,581 | 1,919 | 22,970 | 12.51 | 8,596 | 6,427 |
| 24,000–48,000 | 2,351–3,206 | 2,894 | 30,121 | 10.44 | 10,277 | 9,664 |
| 48,000–72,000 | 2,899–3,482 | 3,239 | 32,412 | 10.00 | 11,037 | 10,895 |
| 72,000–96,000 | 3,089–3,835 | 3,558 | 34,178 | 9.62 | 11,869 | 11,447 |
| 96,000–120,000 | 3,456–3,879 | 3,673 | 34,450 | 9.38 | 11,688 | 11,733 |
| 120,000–144,000 | 3,340–4,088 | 3,791 | 34,484 | 9.10 | 11,857 | 11,643 |
| 144,000–168,000 | 3,648–4,274 | 4,017 | 34,336 | 8.55 | 13,020 | 12,823 |
| 168,000–192,000 | 3,817–4,585 | 4,298 | 34,514 | 8.04 | 15,189 | 14,914 |
| 192,000–216,000 | 4,056–4,610 | 4,397 | 33,474 | 7.61 | 15,949 | 16,056 |
| 216,000–240,000 | 3,981–4,687 | 4,416 | 34,021 | 7.71 | 16,257 | 16,048 |

Each row covers two 12,000-tick climate epochs. Light and particle stress alternate with regional delays. Each [population sample](data/gpu-growth-tidelands.csv) covers the whole world. The range and averages use 40 observations spaced 600 ticks apart, excluding the opening tick. Births and deaths are totals for the interval. Peak population is recorded separately by the nursery.

The live cell count settled into a narrower range than the headcount. From tick 72,000 through tick 192,000, the five cycle means were all between 34,100 and 34,600 living cells. Average body size fell from 9.62 live cells in the fourth cycle to 7.71 in the last. Over the final 48,000 ticks there were 3,981–4,687 living organisms in the samples, averaging 4,406. Longer runs may shift that range again.

The [four saved snapshots](data/gpu-growth-sizes.csv) separate the size of the inherited plan from the living body. The average inherited plan among survivors went from 16.92 slots at tick 60,000 to 12.59 at tick 240,000. The average hatch size fell from 13.39 to 11.25. Cells that were never expressed and damage to grown tissue both affect live counts. Neither can by itself explain a change in the plans carried by survivors. The data do not distinguish changes within a lineage from replacement of larger lineages by smaller ones.

At tick 240,000 there were 4,265 living organisms after 125,739 births and 121,650 deaths. The nursery recorded a peak of 4,696. Five expansions provided 9,356 organism slots, 153,048 cell slots and 114,696 link slots. The last expansion left link storage unchanged. There were zero refusals for GPU capacity and 341,548 attempts where the parent lacked enough food reserves to cover the local nutrient shortfall. Repeated attempts by a single parent can count many times.

Both runs used the full simulation in isolated hardware Chrome with drawing every 48 ticks or at sample boundaries. The expanding world was saved and reopened at 60,000, 120,000 and 192,000. The headcounts, living cells, links and cumulative birth and death totals agreed across all three restarts. Save loads reset viewing-session counters. We checked the population identity against initial count plus births minus deaths at every observation. Concurrent GPU work affected wall time. GPU scheduling, especially which body wins contested food, can change the trajectory even with the same seed. This is a single long history.

## What happens at a resize

* A GPU workgroup counts allocated cells and links in the allocator bitmaps. The host reads 16 bytes after roughly 64 ticks, at a batch boundary. The four words are occupied body slots, cell reservations, link reservations and flags for failed allocations. There is no per-tick copy of the creatures to the host.
* At 72% occupancy the pressured pool normally grows by half. Other pools at least 55% full grow alongside it to avoid a second pause. A failed search for a contiguous run also triggers growth, even at low occupancy. The allocator charges a parent only on success. A burst between checks can still lose attempts, so the paused panel reports cumulative refusals when present.
* The world pauses at a tick boundary while replacement buffers and pipelines are built. GPU copies preserve IDs, the free list, inherited and dormant anatomy, injury history, reserves, digestion, sensory memory, food and dye. GPU kernels adjust the offsets in the packed tables for joints, circulation and fang contacts. Water stays on the same device. After validation the renderer and simulation switch together. Per-body and collision passes can span multiple rows of workgroups.
* Version 2–5 GPU saves can reopen with a different amount of storage in the matching world. Restore validates the header and dimensions and verifies the payload before replacing live state. The storage change leaves the 64-cell limit for one body unchanged.
* Physical limits remain. Old and new allocations temporarily coexist. Smaller increments are tried near the binding limit. Some graph offsets use floating point and require exact row indices. If growth fails, playback pauses with the old world available to save. Losing the GPU device itself can still lose unsaved state.

## Cost on the 32× saved world

Both builds opened Archipelago seed 1469804446 at tick 924,413 with 23,112 organisms and 334,889 living cells. We alternated the order of the two builds for ten [paired measurements](data/gpu-growth-cost.csv) after one warmup pair. Each block advanced 64 ticks with eight renders and waited for GPU completion. The builds started at the same save and continued independently.

| Build | Median ticks/s | Render submissions/s at that rate |
| --- | ---: | ---: |
| 545 | 44.34 | 5.54 |
| 546 | 44.26 | 5.53 |

The median within-pair change in time per tick was +0.385 ms (+1.76%). The median of paired differences can differ from the difference of the medians. The headless run measures submitted frames. It cannot measure monitor refresh. Neither run needed a resize during timing.

In a separate stress test we set all three allocation pressure flags on the same save and let the real allocator handle expansion. No organisms were added to induce pressure. Capacity went from 45,056 to 67,584 organisms, 646,926 to 970,389 cells and 706,959 to 1,060,439 links. Tracked storage rose from 1.28 to 1.52 GB, excluding temporary buffers and the shared water solver. The eight-tick batch including growth took 3.87 s. The observed resize portion was about 3.48 s while another world ran. At tick 924,541 the population was 23,200 after 363 births, 275 deaths and zero new storage refusals.

To run the Tidelands survey in a separate browser, use `node scripts/bench-gpu-growth.mjs 240000 1467904446 tidelands 4 growing`. Select `fixed` for a control with growth disabled. The command streams reservation, population and turnover counts as CSV. The historical comparison above used the previous build for its fixed arm.

The hardware suite runs with `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu*.test.mjs`. It checks independent pool growth, the map size of the occupancy probe, recovery from failed allocation, multi-row coverage, holes after deaths, lineage and mesh integrity, combat, and reopening expanded or damaged files.
