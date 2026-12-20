# What the fang touched

**[Try the same bite at 43 widths](arc-746.html).** Switch between 6.28 and 6.30. The fang gets 0.18% wider. Under rules 132 the meal more than triples because the calculation counts a whole extra section of bare tissue. Under rules 133 the same change reduces the meal by 1.5%.

| Fang gene | Tip diameter | Old span in sections | New span in sections | Old energy | New energy |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6.28 | 2.36428 | 5 | 5.499 | 0.776 | 2.544 |
| 6.30 | 2.36853 | 6 | 5.509 | 2.623 | 2.507 |
| Original | 2.4163 | 6 | 5.620 | 2.440 | 2.079 |

This comparison starts from a single rules 132 save at tick 3,238. Fang 3 on #746 struck swimmer 2 on #780 one tick later. For each diameter we repeated the contact pass after sensing, keeping the same earlier wear. Both versions had identical contact geometry, closing work, total work, hardness and coating around the cell at that diameter. Across diameters the gene also changes the feeding rate. Returning the original gene reproduced the untouched world's digest.

## Can an animal tell that it was scraped?

There is no such signal. A non-eye cell reports touch, impact and the combined direction of pressure from nearby contacts. A feeding cell can also register intake. Neither animal gets the tip width, friction or a label identifying the other animal's action. [Read the inputs from both animals at this contact](FANG-LOADS.md#what-reached-the-two-brains).

A fang has a **round end**. Its size depends on cell radius and an inherited value. The springs supporting the cell aim it. The [solver](../sim-server/public/full-sim/js/engine/toothLoad.mjs) measures how quickly the surfaces approach and how quickly they slide sideways. Friction can add wear when there is an inward push. Sliding alone does nothing. The solver has no cutting edge, puncture depth, tissue tear or special rule for a sharp tip beating a hard surface.

The [material rule](../sim-server/public/full-sim/js/classes/livingSurface.mjs) is a modeling choice. Work to clear the contacted coating equals **0.015 × contact diameter × (1 + 3 × hardness) × mean thickness over the contact**. Hardness raises the cost for every hit. The solver spends lost motion energy on wear. Only a surplus can draw from the victim's available reserves. The victim supplies the food energy. A narrow tip needs less work for equal thickness but can miss altogether, touch a thicker spot or take less food.

## One spot on a turning cell

![In the recording, #749 gains 30.6 while #729 loses 30.6. The copper mark covers 51 degrees of the target.](images/arc-729.jpg)

In a fresh rules 133 world, inspect **Organism → Recent bites → Last bite on coating** at tick 3,785. The copper line shows the width used at impact. **Living shell** shows the coating now. The two views can change relative to one another as the cell turns and repairs itself.

Fang 3 on #749 contacted cell 4 on #729. Its diameter was 2.1402 world units. The model spread that width over 51.0° of the rim. The cell averaged 59.47% of a layer. Just 1.51% remained where the fang landed. A patch of equal width on the opposite side held 70.35%.

| Motion energy lost to closing | Lost to friction | Work to clear this spot | Energy transferred |
| ---: | ---: | ---: | ---: |
| 0.000593 | 0.002896 | 0.000889 | 30.615 |

Closing alone would have left a little coating in place if the rest of this contact stayed fixed. That calculation leaves earlier hits and movement unchanged.

We then replayed this tick at 32 evenly spaced orientations of the coating, changing it **after both animals had made their decisions**. Rotating it earlier can change the food trace reaching receptors. We verified all 287 and 268 inputs, the 19 sampled actions, poses, contact forces, available reserves and uncoated payout. Only the observed orientation let #749 feed. The other 31 blocked the bite. This is one selected hit. It establishes that location mattered here. It says nothing about deliberate aim.

## How often did rounding matter?

We checked all positive loads in three native GPU 8× Archipelagos during ticks 3,001–3,600 under rules 132. At each contact we independently recomputed the payment, then integrated the actual overlap at each end of the tip. We kept every earlier wound and payment unchanged. All three original end states matched their control runs.

| Seed | Loaded contacts | Old payments | Payments lost | Payments gained | Gross energy, old → recomputed |
| --- | ---: | ---: | ---: | ---: | ---: |
| 3911 | 811 | 48 | 6 | 0 | 252.652 → 224.093 |
| 6727 | 1,496 | 465 | 31 | 6 | 2,483.144 → 2,366.009 |
| 8219 | 683 | 151 | 6 | 8 | 904.048 → 864.148 |
| Total | 2,990 | 664 | 43 | 14 | 3,639.845 → 3,454.250 |

That gives 635 payments and 5.1% less gross energy if each change is counted in isolation. In a running world, a changed wound affects later hits. The table cannot predict a predator's lifetime diet.

## What the model approximates

- [Wear](../sim-server/public/full-sim/js/classes/coatingArcs.mjs) follows the rim in the cell's local frame. The model lays the diameter along the rim, capped at half a turn. It charges for the full diameter. This is a footprint convention. It does not model deformation of the tip or solve for a pressure profile.
- Each touched interval loses the same fraction of its material. Repair costs scale with the angular extent repaired. Food receptors sample the same underlying layer. The overview map shows 32 averages per wounded cell. The inspector keeps the finer boundaries.
- A uniform cell needs one value. A worn cell keeps at most 128 intervals. When another edge would exceed the limit, the two neighboring spans with the smallest integrated thickness change are combined without crossing the current contact edges. This conserves material but can soften an older narrow gap.
- During ticks 3,601–9,600 across the three new worlds, 22,346 of 155,414 measured patch contacts triggered compression. The largest integrated absolute change in one contact was below 0.000010 of a full layer. Local error can be larger. At tick 9,600, 17 of 162 cells with uneven coating were at the limit. No tip in this window was narrower than a map section. A [test](../node-harness/tests/coatingArcs.test.mjs) covers that case.

## Full worlds and playback

| Seed | Living at tick 9,600, rules 132 → 133 | Highest living generation, rules 132 → 133 |
| --- | ---: | ---: |
| 3911 | 304 → 323 | 11 → 10 |
| 6727 | 525 → 769 | 11 → 10 |
| 8219 | 841 → 789 | 13 → 10 |

All six worlds ran with the full simulation and reproduced their final digests after saving and loading. These are three diverging pairs. They give no general conclusion about ecological improvement. A 24× world began with 6,336 animals and 65,023 cells. Saving at tick 420 and continuing to tick 480 reproduced the uninterrupted digest with 2,275 animals and 24,533 cells.

In six alternating runs per version, 8× seed 4093, median throughput went from 52.55 to 50.97 ticks/s. Median 95th-percentile step time went from 30.11 to 29.72 ms. Each trial used native GPU flow, 60 warmup ticks, 240 measured ticks, 1,529,646 cell updates and a viewer packet every third tick. This measures an early world. The ranges overlap and heavily wounded populations may cost more.

We also recorded 36 full-world samples between ticks 3,600 and 4,200, including individual ticks around two hits. Seeking forward and backward in Chrome preserved the bite, coating and receptor views. The recorded run matched the independent run at 4,200. Older saves retain their original rules.

## Reproduce the checks

Run from the repository root with the native GPU provider installed. Use new filenames for each run. Open the resulting film in the Observatory, follow #729 and seek to tick 3,785.

```sh
node scripts/audit-surfaces.mjs --rules 133 --seed 8219 --scale 8 --native-gpu --ticks 3784 --save before.ngz
node scripts/replay-coating.mjs --resume before.ngz --attacker 749 --fang 3 --prey 729 --target 4 --at 3785 --native-gpu --sweep
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 4 --record hit.ngv --record-every 1

node scripts/audit-surfaces.mjs --rules 132 --seed 8219 --scale 8 --native-gpu --ticks 3238 --save old.ngz
node scripts/audit-fang-width.mjs --resume old.ngz --native-gpu --id 746 --cell 3 --genes 0.2,1,2,3,4,5,6,6.25,6.28,6.30,6.32,6.34,6.36,6.38,6.4,6.42,6.44,6.46,6.48,6.5,6.75,7,7.5,8,8.1,8.2,8.25,8.3,8.35,8.4,8.45,8.5,8.6,8.7,8.8,8.9,9,10,11,12,13,14 --compare-arcs > paired.json

for seed in 3911 6727 8219
do
  node scripts/audit-surfaces.mjs --rules 132 --seed "$seed" --scale 8 --native-gpu --ticks 3000 --save "old-$seed.ngz"
  node scripts/audit-arc-rounding.mjs --resume "old-$seed.ngz" --ticks 600 --native-gpu
done
```

A separate [test of visual pursuit](PURSUIT-314.md) counted misses as well as catches. The next question is whether an animal uses a trail in the water to recover a meal when its visual target disappears.
