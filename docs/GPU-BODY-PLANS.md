# Inherited branches in the GPU preview

At tick 24,576 in the 4× Archipelago, three generations of one family were alive together. Organism #2525 had two chloroplasts inserted along existing shafts. Its offspring #2635 had a two-thorn branch on **each of those junctions**. A further offspring, #2785, inherited the same 16-cell arrangement. The family appeared during ordinary reproduction with the default mutation setting. No organisms were added after initialization.

![The birth plans of #2525 and #2635 and the grown body of #2635](images/gpu-branches-2635.jpg)

The two diagrams use the same scale and orientation. A parent can have more cells now than its offspring had at birth. Gold rings mark additions to the ancestral hatch plan, including ones inherited for many generations. White rings mark later growth. [See the same branches in #2785](images/gpu-branches-2785.jpg).

## How to find examples

Open the [4× Archipelago GPU preview](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=archipelago&seed=1467904446&speed=4). Pause after births and select **Find added parts**. Arrow keys move among living examples. Use the relative button to compare living parents and children. The diagrams fall back to the starting plan when neither relative is alive. Escape returns to the population panel.

The first pass shows one example of every distinct new pattern of connections. The rest include copies and changes that match another starting plan. The count on the button is the number of organisms with additions. **Distinct new shapes** appears in the population panel after the search.

GPU saves use version 2 of the preview format. Open a file in the matching world setup. Use [checkpoint 527](https://github.com/rwill128/browser_neurogenesis/commit/7ed7a85939daaddf06cf96c7c1c28d85995577f1) for version 1 files. A seed recreates the initial population. GPU scheduling can change the subsequent history, so a particular family requires the actual save.

## What changed in checkpoint 528

A parent carries a private construction plan in its own GPU cell range. At a reproductive opportunity the device samples the existing variation setting, normally 10%. Three quarters of variant proposals attempt a structural change. Space, available energy, timing, nutrient supply and allocation can all prevent an attempt from producing a child. The measured share of structural births is lower.

- Copy an organ or a linked pair onto a socket. The same change can repeat across related sockets, including reflected pairs. A later change can use the copies as a new set of sockets.
- Insert a junction inside a soft hatch spring. A side branch can appear with it. The two halves replace the original span. A later pruning event can restore its original endpoints and resting length.
- Move an added terminal cell to a new socket or prune the most recent group. The parent keeps its own plan.

The GPU checks the proposed geometry, reserves a nursery site and pays for the actual child. It stores dormant stages after the edited core and remaps their anchors. It rebuilds adjacency, load estimates, conduction and organ data before the next movement step. A new mouth can collect food, a new foot can bear load and a new fang can sense prey. The controlled GPU tests include those functions and a six-way shaft split with side branches. Removing that group of 12 restored the original springs and left a construction cost difference below 0.00002 energy units.

## Measuring novelty

Each hatch plan is an undirected graph. A distinct shape must differ from **every** starting hatch graph and from every reachable prefix ending at a complete scheduled growth stage. The comparison ignores labeling, pose, length, repeated parallel springs, tissue identity and age. A stricter count by this definition can miss biological innovations that change only tissue roles. The classifier tests exact correspondence after refining candidate vertex classes. The live simulation runs without this analysis. Only the paused finder and the separate measurement harness read the graphs.

The harness sampled every 128 ticks through tick 24,576. Each row is one run. These are observations of inheritance. They do not establish a fitness advantage or a trend toward ever greater complexity.

| 4× world | Starting and staged shapes | Births | New shapes observed | New shapes still alive | Living carriers | Unchanged transfers of a new shape | Longest chain of transfers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Archipelago 1467904446 | 333 | 2,725 | 68 | 27 | 108 of 766 | 223 | 7 |
| Tidelands 1321 | 366 | 3,769 | 99 | 52 | 203 of 1,232 | 416 | 9 |
| Archipelago 1467904446, mutation off | 333 | 2,965 | 0 | 0 | 0 of 907 | 0 | 0 |

Archipelago recorded 43 births with shaft splits and two with rejoined shafts. Eight offspring with novel shapes extended a branch already present on their parent. Tidelands recorded 66 splits, four rejoins and 12 such extensions. The Tidelands arena reached its limit and blocked 3,881 reproductive attempts. Repeated attempts by the same parent can contribute multiple times. That limit can bias which shapes persist. The control changed all mutation, and does not isolate the effect of one specific operator.

[See the time series](data/gpu-body-plans.csv). The local saves and detailed observations are in `artifacts/perf528/`. The Archipelago save has #2635 second and #2785 at position 52. The saved worlds were rerun with the display attached so they include inherited pigments and joint styles. Their counts differ from earlier exploratory trials. Both reopened with the same novel organism IDs as their longitudinal censuses.

## Throughput and limits

Separate rendered Chrome 159 trials on Apple Metal used a 3,442 × 1,794 canvas. The 4× world completed 12,000 timed ticks at 240.0 ticks/s and 60.0 frames/s. At tick 12,256 it had 796 living bodies. The 32× trial completed 1,452 timed ticks at 99.5 ticks/s and 24.9 frames/s. At tick 1,710 it had 11,610 living bodies. Neither trial mapped or copied simulation data to the CPU during timed playback. The shorter large trial measures early throughput only.

The solver admits 64 cells per plan including reserved buds. A single edit can add up to eight copies of a pair. Original hatch cells, rigid rods and bend programs remain protected. Editable organs use existing tissue types, and new edges are soft. The current operations cannot freely remove the ancestral core, invent a new tissue chemistry or rewrite the developmental program. Body growth is still constrained by the founding stages. The worker simulator remains the default.

```sh
node scripts/bench-gpu-morphology.mjs 24576 1467904446 archipelago 10 Archipelago.basin-gpu
node scripts/bench-gpu-morphology.mjs 24576 1321 tidelands 10 Tidelands.basin-gpu
node scripts/bench-gpu-morphology.mjs 24576 1467904446 archipelago 0
node scripts/bench-resident-gpu.mjs 4 12000
node scripts/bench-resident-gpu.mjs 32 1450
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{Archive,Contacts,Food,Graft,Life,Lifecycle,MeshCensus,Motion,Preferences,Preview,Pursuit}.test.mjs
node scripts/check-gpu-elastic.mjs
```
