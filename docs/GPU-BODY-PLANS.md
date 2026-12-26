# Inherited branches in the GPU preview

At tick 24,576 in the 4× Archipelago, three generations of one family were alive together. Organism #2525 had two chloroplasts inserted along existing shafts. Its offspring #2635 had a two-thorn branch on **each of those junctions**. A further offspring, #2785, inherited the same 16-cell arrangement. The family appeared during ordinary reproduction with the default mutation setting. No organisms were added after initialization.

![The birth plans of #2525 and #2635 and the grown body of #2635](images/gpu-branches-2635.jpg)

The two diagrams use the same scale and orientation. A parent can have more cells now than its offspring had at birth. Gold rings mark additions to the ancestral hatch plan, including ones inherited for many generations. White rings mark later growth. [See the same branches in #2785](images/gpu-branches-2785.jpg).

## How to find examples

Open the [4× Archipelago GPU preview](http://127.0.0.1:8754/observatory/?gpu=resident&size=4&habitat=archipelago&seed=1467904446&speed=4). Pause after births and select **Find added parts**. Arrow keys move among living examples. Use the relative button to compare living parents and children. The diagrams fall back to the starting plan when neither relative is alive. Escape returns to the population panel.

The first pass shows one example of every distinct new pattern of connections. The rest include copies and changes that match another starting plan. The count on the button is the number of organisms with additions. **Distinct new shapes** appears in the population panel after the search.

GPU saves use version 3 of the preview format. Opening a version 2 save [introduces digestive cells](GPU-HUNTING.md#digestive-cells) in multi-fang hatch plans. To keep the prior anatomy and direct bite income, use [checkpoint 536](https://github.com/rwill128/browser_neurogenesis/commit/84911c1b2de3557c0ce638725cddede23a35ce18). Open a file in the matching world setup. Use [checkpoint 527](https://github.com/rwill128/browser_neurogenesis/commit/7ed7a85939daaddf06cf96c7c1c28d85995577f1) for version 1 files. A seed recreates the initial population. GPU scheduling can change the subsequent history, so a particular family requires the actual save.

## Violet poison

In a continuation of the 32× Archipelago, #850699 carried a poison gland on each of two outer arms. Both had discharged and regrown by tick 437,804. The middle arm carried a thorn. Its offspring #853281 inherited both glands and had already discharged and regrown one. Neither had fangs.

![Two violet droplets on separate arms of organism 850699](images/gpu-poison-850699.jpg)

Pause a GPU world and select **Find violet poison**. The arrows cycle through carriers, including those waiting to regrow their defenses. The birth diagrams retain the inherited shape while the moving animal shows the actual gap. A violet burst marks contact. Hover over **Poison deaths since opening** for separate tip and stem counts. Opening a save resets the viewing counters. The spent tissue, its location in the plan and its recovery clock persist.

A chloroplast or a blue plate can grow a terminal violet tip on a violet stem. They share one dose. Contact with either surface kills the first organism whose fang touches it, even if the fang would normally spare kin. A thorn, an ordinary collision or the defender's own fang cannot trigger it. Simultaneous hits on one dose kill only one attacker. Two teeth striking separate doses can spend both, with one death. The poison provides no food or storage. A gap exposes whatever is behind it.

The struck part is destroyed and the appendage retracts. After at least 240 ticks, the nursery can restore it if the defender can afford the replacement and the whole tip and stem fit in the current pose. A lost tip costs the node price. A lost stem costs the link price plus its length charge. The defender pays only for the part that broke. Offspring pay for the full structure at birth.

Initial tuning uses four times blue's construction and upkeep rates. The tip and stem together draw 40% of one ordinary cell's base upkeep while deployed. Construction uses 160% of the base material price. The default mutation rate remains 10%. Of branch extension draws, 32% try blue and the next 16% try violet when a suitable attachment exists. A single change can repeat across matching sites. No defense is placed by the population generator.

### What happened in the 32× save

In one development run from tick 431,660 to 437,804, the population grew from 11,320 to 12,540 with 205,120 live cells at the end. No births failed for lack of GPU slots. There were 87 tip discharges, 22 stem discharges and 109 distinct poison deaths. Of 36 living carriers, 31 still had an armed tip, 14 had reproduced and 16 also had fangs. Four successive carriers were alive together in one family (#848847, #851005, #852153 and #853387). No survivor had a violet tip on blue armor. A separate controlled nursery test demonstrated that combination. The observations establish use and inheritance. They cannot measure a fitness advantage or predict long-term prevalence.

A separate speed check started both builds from that same 32× save. Over 1,728 ticks, checkpoint 534 averaged 41.39 ticks/s and the violet build 41.42. Both submitted about 6.9 draws per second in hardware Chrome at 1536 × 980, one draw per six ticks. They ended with 192,055 and 191,841 active cells respectively. One pair of runs cannot resolve small speed differences. The violet build recorded two poison deaths in this repeat. Early counts vary even from the same save.

The hardware tests cover contested doses, kin and self contact, a second predator feeding through the opening, a save with both kinds of damage pending, and a lethal strike after paid regrowth. Run `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{VioletContact,VioletRepair,BlueArmor,Life,Lifecycle,Population,Preview}.test.mjs` with hardware WebGPU enabled in Chrome.

## Blue armor

Pause the GPU preview and select **Find blue armor**. Use the arrows to cycle between bodies. The finder prioritizes distinct shapes and shows how many plates and blue links each body has. When a relative is alive you can compare their inherited layouts. A plate is a solid blue hexagon inside a round cell. Since checkpoint 538, ordinary cells have no rechargeable coating. A naturally blue membrane or circular jet outlet gives no protection. Blue links attached to armor plates protect their own span. Ordinary joints retain their separate, finite resistance to cutting.

| #106553 at tick 64,193 · checkpoint 537 | Same animal in checkpoint 538 |
| --- | --- |
| ![A curved row of chloroplasts with rechargeable blue rims.](images/gpu-106553-coated.jpg) | ![The same row with its ordinary yellow-green membranes. The blue jet outlet remains at the top.](images/gpu-106553-exposed.jpg) |

The GPU no longer grows or repairs a coating on ordinary cells. Exposed cells take the full effect of an eligible hit. The old reductions in light capture, feeding and land upkeep are gone. When an omnivore weighs prey exposure against a particle meal, passive plates and poison glands count as protected. A spent ordinary cell still counts as exposed even if it has no energy to take.

A plate or blue link stops a fang or thorn at first contact. The strike still transfers momentum. The attacker cannot cut through, eat the plate or drain its supporting cell through that link. A direct strike on exposed tissue still works. A moving gap between plates can expose a different cell behind them.

The GPU can add armor to any cell type in the hatch plan. A fang can carry a plate and keep biting. An armored chloroplast can become a mouth or fang and keep its plate. Blue branches can repeat across corresponding sites, extend, move, or disappear. A separate edit can connect nearby plates with physical springs, including several at once. Removing those braces reopens a gap without deleting the plates.

At a violet tip, the new plate fits into the stem if there is enough room. The gland stays at the end so discharging the dose leaves the plate attached. Regrowth uses the new anchor. Pruning the plate restores the original stem and its construction cost if the old support can still carry poison. Violet glands still need a chloroplast or blue plate directly beneath them.

The mutation setting stays at 10% by default. Of the draws for branch extensions, 32% try armor where there is a suitable socket. Geometry checks, construction, energy, nutrients and space still apply. Plates cost 10% of a normal cell's basic upkeep. Blue construction uses 40% of the usual base material cost for the added discs, links and length. They carry mass and drag, with no storage, harvest, circulation, motor or weapon. Only ordinary cells count toward the embryo's starting energy or a parent's reproduction threshold. Version 2 saves carry the new tissue in the existing mesh buffers.

### Armored predators

In a 32× Archipelago continuation from seed 1469804446, tick 924,413, none of 446 organisms with fangs and no other feeding organs had armor at opening. By tick 925,949 one of 422 did. [Organism #1919368](images/gpu-armor-1919368.jpg) had three plates attached to fangs and another attached to a plate. It collected prey at tick 925,922 and still had 43.84 units waiting for digestion at the last observation. It had no offspring yet.

An earlier test of the expanded attachment rule used the predator-rich save from seed 1467904446. At tick 435,500, #847398 and its offspring #849233 each had four plates attached to fangs and two attached to gut cells. Both had collected prey and both were still alive at 436,268. Neither inherited mouths or chloroplasts. This demonstrates feeding and inheritance. Whether the plates improved survival remains open.

![GPU portraits of an armored predator and offspring at tick 435,500.](images/gpu-armor-predator-pair.jpg)

### First observation

A 32× Archipelago at tick 431,660 had 11,320 organisms and no plates. After 6,144 more ticks there were 12,841 organisms, 209,012 live cells, and no allocation failures. Among the 29 survivors with armor, eight had a chain of plates, six had offspring, and 22 also carried fangs. One parent passed down two separate chains of two plates. No lateral braces appeared among those survivors. This sample cannot establish whether armor improves fitness.

Two short runs from the same save averaged 41.9 ticks/s at checkpoint 533 and 42.7 with armor over the first 1,728 ticks each. Both used hardware Chrome WebGPU at 1536 × 980 with one draw submission per six ticks. These are single runs, roughly seven draw submissions per second. They do not resolve small performance differences.

The controlled nursery test selects successive offspring of a six-arm plant. It checks the cost and topology of six plates, a closed ring, an inherited copy, a reopened ring and the original unarmored body. Run the contact, growth, upkeep and save checks with `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu{BlueArmor,Thorns,Life,Lifecycle,Population,Preview}.test.mjs`.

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
