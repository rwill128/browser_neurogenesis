# What kills mouth-feeders offshore?

In 4× Tidelands, seed 1321, #4 had three arms, each with a mouth, jet and eye. It left the shallows at tick 133 with 810 energy. Under rules 198 it got 3.25 energy from scraps and died 1,649 ticks later. A mouth worked offshore, but the animal had to keep paying for all ten cells while it searched for food.

## The cost of crossing

Under the earlier rules a cell in poor water could pay a high price for each unit of work. A poor match to local pressure increased that price again. Relief started at 47% depth, so the slope could be more expensive than the basin. This applied to every diet, including animals with no chloroplasts. In one replay #138 reached a peak cell cost of 9.47 times the reference rate.

Rules 199 blend the rates from 15% to 60% depth. Beyond that, the price is `(1 + 0.25 × max(0, 1 − supply) + 0.75 × (1 − fit)) / max(1, supply)`. Supply depends on the cell’s environment and the animal’s inherited affinity. Fit depends on pressure tolerance and acclimation. A better match still costs less. Dry ground and the inner shallows keep their old rates. Organism → Cell membranes uses the same calculation as the simulation.

Currents now carry perishable plankton farther. Decay falls smoothly from the usual rate at 47% depth to 30% of that rate at 82%. A grain keeps its original energy content less whatever has been eaten. Scraps keep their old decay. At 82% depth and beyond there is still no local plankton production, harvestable sunlight or direct birth. Existing worlds keep the rules they started with.

## Same animals, same opening reserves

![Energy remaining in each paired replay, including the two animals still alive at the end](shelf-exits.svg)

I took every first departure by tick 4,800 in the three original worlds with at least one mouth cell and no active photosynthetic cells or links. Each pair starts from the same saved world at departure. One animal pays the revised upkeep price in one replay. All other animals and plankton retain rules 198. Subsequent movement and meals can diverge. Time includes any returns to shallow water.

| Seed | Animal | Start tick | Original ticks alive | Revised ticks alive |
| ---: | ---: | ---: | ---: | ---: |
| 1321 | #4 | 133 | 1,649 | 2,305 |
| 1321 | #161 | 177 | 2,039 | 2,161 |
| 1322 | #96 | 916 | ≥2,400 | ≥2,400 |
| 1322 | #121 | 1,598 | 1,200 | 1,256 |
| 1322 | #266 | 3,965 | 1,132 | 1,208 |
| 1323 | #138 | 420 | 465 | 697 |
| 1323 | #25 | 492 | 1,688 | 2,264 |
| 1323 | #205 | 2,635 | ≥2,400 | ≥2,400 |

Six animals ran out of energy in both replays. The extra time ranged from 56 to 656 ticks. #161, the [seven-footed animal](FEET.md), received no food on either trip. In the original it spent 967 energy on basic upkeep and 60 on motion after departure. #96 and #205 were alive at the end of both replays. #205 later expressed some photosynthetic tissue.

## What changed in whole worlds?

I ran each version for 6,000 ticks with seeds 1321–1323, 4× Tidelands, adaptive rhythms, WebGPU and three workers. Departure means the body center went from at most 47% depth to more than 47%. Each animal qualifies once, based on its living anatomy at departure. I counted survival only for departures by tick 4,800 so every animal had 1,200 ticks of follow-up. These are small samples with different animals in the two versions.

| Observation | Rules 198 | Rules 199 |
| --- | ---: | ---: |
| Alive after 1,200 ticks, mouths and no chloroplast cells | 14 of 24 | 22 of 28 |
| Same measure, also excluding photosynthetic links | 5 of 8 | 5 of 8 |
| Plankton energy per shallow water tile | 3.274 | 3.311 |
| Plankton energy per deep water tile | 0.180 | 0.367 |
| Final populations in seed order | 148, 151, 75 | 172, 279, 91 |

I sampled remaining plankton energy every 30 ticks, dividing total stock by total tile observations in each depth band. Deep water still had about one ninth of the shallow supply. Higher populations could also raise the cost of running a world.

In the fresh rules 199 world, #4 returned to shallow water at tick 3,631 and died at tick 4,312. After departure it obtained 603.68 energy directly from plankton, 15.44 from scraps and 45.82 through its filter. I replayed the original decay draws for each grain up to the moment of each bite. Of the 603.68, **509.70 came from grains that would already have expired**. This compares grain lifetimes on the observed path. The old world also had different neighbors and trajectories. #161 in the same new world still received no food.

These observations show that a crossing can be sustained by drifting food. The tests have yet to establish whether more animals reach a different bank and reproduce there. Monitor that outcome alongside population density on the shelf.

## Reproduce

With Chrome, hardware WebGPU and Playwright Core available, run from the repository root. The replay creates a new file and refuses to overwrite one. Substitute a seed, animal and start tick from the table for another pair.

```sh
for seed in 1321 1322 1323; do
  for rules in 198 199; do
    node scripts/survey-shelf-exits.mjs "$seed" "$rules" 6000 > "survey-$seed-$rules.json"
  done
done
node scripts/replay-shelf-exit.mjs 1321 4 133 2400 subject4.gz > pair4.json
BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/{deep*,membrane*,offshorePlankton,parallelDrift,planktonStorage}.test.mjs
```

The survey’s `meals.pastOldExpiry` is a subset of `meals.plankton`. Both include direct bites by cells and links. Filter intake is the change in `filtered`. The survey’s `p` estimates the price at the center. The replay’s `priceStats` uses actual per-cell prices before recycling.
