# Did the green plume help its producers?

This study used the older dye rules. [Local chemistry and chemical receptors](DYE-CHEMISTRY.md) started with rules 149.

**Checkpoint 355.** The main colony caused the plume. The replays give no consistent evidence that flooding the water with green helped that colony leave more surviving descendants. This experiment changes no simulation rules or viewer defaults.

## What happened to the animals in the screenshot?

A fresh 8× Archipelago with seed 1321, Adaptive rhythms, rules 147 and Parallel WebGPU reproduced the displayed population of 1,243, 4,094 births, 3,555 deaths and maximum generation 18 at tick 16,672. A later reading of 4,549 births and 4,058 deaths also matched at tick 17,852. This reconstructs the run from its seed. We had no original save to verify every byte.

The camera had moved. Aligning fixed rocks put the centre of the screenshot near (314, 3128) in the wrapping world. I followed both parental links back to organism #168 near (414, 3219) to identify the group supplying that patch. During ticks 16,201–16,620, **all 74 nearby green emitters** belonged to that branch. Across the whole map its members supplied 55.6% of the newly emitted green contrast. These are ancestry and location measurements. They do not define species.

At tick 16,672, **84 living members** of this branch had released green dye within the previous 52 ticks. I selected those individuals before splitting the world into four copies and followed them for 1,800 ticks. Only their emissions changed. Their children and every other animal could emit normally. Existing dye stayed in the water.

| Treatment of those 84 producers | Producers alive | Direct children born | Direct children alive | Producers and all descendants alive |
| --- | ---: | ---: | ---: | ---: |
| Normal emission | 50 | 49 | 41 | 102 |
| Block deposits, keep work cost | 55 | 44 | 41 | 102 |
| Block deposits, waive emitter work cost | 55 | 49 | 44 | 113 |
| Swap green and blue in deposits | 51 | 51 | 43 | 101 |

With normal emission, 12 producers had more children than their counterparts with deposits blocked, 9 had fewer and 63 tied. The five extra births left no extra surviving direct children by the end. At the split, 28 producers had a positive physiological response to the dye mixture they sensed and 56 had a negative one. This response affects tissue performance. Its sign alone cannot predict lifetime success.

The water was already saturated in places. At the end, 87.6% of the nearby area was green with normal emission and 87.8% with deposits blocked. This comparison measures the value of continuing to emit in an established plume. To find out whether creating the plume helped, we also need the earlier history.

## What if the plume never built up?

The wider tests applied each intervention to the entire branch, including future offspring through either parent, even if their dye colour mutated. Each row covers 3,600 ticks. The first four numbers count living branch members at the end. The last column shows the fraction of water across the whole world that crossed the green threshold.

| Branch and start tick | Normal | Blocked | Blocked and cost waived | Green and blue swapped | Green water, normal / blocked |
| --- | ---: | ---: | ---: | ---: | ---: |
| #168 at 7,200 | 173 | 211 | 207 | 180 | 44.1% / 1.2% |
| #168 at 12,000 | 217 | 209 | 222 | 232 | 77.8% / 72.6% |
| #168 at 16,620 | 254 | 246 | 268 | 289 | 79.0% / 70.9% |
| #559 at 7,200, second colony | 234 | 269 | 238 | 233 | 44.1% / 45.9% |

The earliest split is the clearest test of who coloured the water. Blocking #168's branch nearly eliminated green coverage. Blocking the other large source left the plume intact. The first branch ended with 38 fewer members when it produced the plume. The two later starts each favoured normal emission by eight members. Swapping green and blue left more survivors in all three broad tests of #168. Swapping channels changes hue while keeping red, peak intensity and work rules intact at release. Mixing and later responses can still diverge.

All comparisons share one world's history. Animals interact, so the 84 individuals are correlated. Survival, mating, feeding and subsequent encounters diverge between replays. These short windows cannot establish why a trait evolved. To test selection over generations, identify producers before a bloom across independently seeded worlds, then compare persistence and reproductive success of emitting and non-emitting relatives under the same conditions.

## Measurement and checks

- Each copy runs the full physics, controllers, food and fluid updates in a separate headless Chrome process with hardware WebGPU and three helpers. No viewer tab or live save is required. The trial intercepts deposits at the fluid boundary. Blocking a deposit keeps the original work calculation. Waiving work removes just the emitter energy term for the selected animals. All tissue remains in place and ordinary upkeep continues.
- At each split the four complete checkpoint hashes, opening maps and producer IDs match. The two unchanged runs starting at tick 7,200 have identical final hashes even with different groups tracked. Birth and death totals are checked at every tick. Delayed seeds and pollen retain their parents' IDs after death. A birth after the split can come from an earlier seed. Each child counts once in group totals and can appear under both parents in the individual records.
- [New dye by source](data/green-sources.csv) weights each release by strength times the positive part of G minus the larger of R and B, divided by 255. This measures fresh green contrast before mixing. For source attribution, nearby means the emitter's strength-weighted mean release position in that interval fell within 500 world units of #168's starting point, using wrapped distance. A mean position can be misleading for a path across a seam.
- [Replay samples](data/green-plume.csv) record population, births, deaths, cumulative intake, emitter work and water coverage. Green water means G exceeds both R and B by more than 60 on the 255-point scale, measured on all 768 × 768 water cells. This is a display metric. Nearby in the **replay** means the middle third of the map's width and middle half of its height, centred on #168's starting position or the world centre for the second colony. White dots mark tracked organisms, blue dots everyone else. The maps show physical dye concentrations and positions sampled every 150 or 300 ticks.
- [Individual producers](data/green-producers.csv) record the opening response, tint and position, death tick if observed, and direct children in each arm of the 84-producer comparison. [State hashes](data/green-states.csv) identify all 20 opening and final checkpoints.

## Reproduce

Use a new directory, Node, the sim-server dependencies, Chrome and hardware WebGPU. The survey and replays require substantial time and disk space. The final command verifies the comparisons and generates the four CSVs and a standalone interactive green-plume.html in that directory.

```sh
set -e
D=artifacts/new-plume
node scripts/survey-plume.mjs "$D"
for mode in normal blocked free blue
do
  for start in 7200 12000 16620
  do
    node scripts/replay-plume.mjs --dir "$D" --maps --focus --ancestor 168 --start "$start" --ticks 3600 --mode "$mode" --out "$D/focus-168-$start-$mode.json"
  done
  node scripts/replay-plume.mjs --dir "$D" --maps --focus --ancestor 168 --start 16620 --producers-after 52 --ticks 1800 --step 150 --mode "$mode" --out "$D/exact-168-16620-$mode.json"
  node scripts/replay-plume.mjs --dir "$D" --maps --ancestor 559 --start 7200 --ticks 3600 --mode "$mode" --out "$D/559-7200-$mode.json"
done
node scripts/compare-plume.mjs "$D"
```
