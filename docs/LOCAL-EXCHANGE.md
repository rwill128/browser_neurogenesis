# What one cell leaves for its neighbor

This study used rules 120. In rules 127 [currents carry the remaining supply](NUTRIENT-CURRENTS.md) after local withdrawals. [Trace the water offshore](shelf-water.html).

[Play the recorded encounter](shared-water.html). At tick 3,770 two cell centers share the same rectangle of water. Step once. The tile runs dry. In one replay the orange cell gets almost twice as much material as it does in the other. Its own genes, starting position, reserves and request are identical.

The difference is in the other animal. Cell 7 of #850 entered the step with 1.41646 units in storage. We removed just that stock in a second copy of the world. No other cell or inherited trait changed. During settlement, tile 18,683 had enough dissolved nutrient to supply 0.014907 units.

| At tick 3,771 | Original | Cell 7 emptied |
| --- | ---: | ---: |
| Total requested from the water | 0.017575 | 0.033287 |
| Fraction of each fresh request met | 84.82% | 44.78% |
| Delivered to #850, cell 7 | 0.000810 | 0.007464 |
| Delivered to #747, cell 3 | 0.014097 | 0.007443 |
| Upkeep charge on #747, cell 3 | 0.196734 | 0.196734 |

The neighbor got more material. Its first charge and first whole-body energy remained identical. At tick 3,830 its energy was 112.198 in the original and 111.966 after emptying the other cell. By then the worlds could differ in movement, decisions and feeding. Only the first draw isolates the direct effect.

We deliberately looked for a strong example in seed 6101, between ticks 2,401 and 4,200. We screened tiles with positive concentration below 0.035 and exactly two billed cells from different animals. Of 111 cases with a predicted effect, this was the largest loss to the neighbor after removing stock from the cell with the higher reuse fraction. The actual replays confirmed that estimate. This selection cannot estimate frequency.

## What happens in the simulation

One unit covers one cell's base material needs for one simulated second. In [rules 119](CELL-RECYCLING.md) every cell could build up a store. The surrounding water lost material in a disk around the animal’s center, even if the animal met most of its needs from its stores.

In rules 120, each cell first commits its own stored material. It requests the rest from the tile under its center when billed, before movement. Separate birth withdrawals settle first. The [exchange](../sim-server/public/observatory/exchange.mjs) totals requests once per occupied tile. If water runs short every claimant gets the same fraction of its request. No claim reaches another tile. The grid wraps. A cell that dies or detaches takes its store with it. A new cell begins empty.

The animal pays for trying to draw material even when none arrives. The energy price uses at least 0.1 as its concentration input. Actual supply can fall to zero. Only material used from the store or delivered by the water can be collected for the future. A shortage reduces later recovery. It has no separate injury or growth penalty. These rules track basal turnover and storage. They do not balance the mass of the whole animal.

**Organism → Base upkeep → Cell recycling** shows the last step’s actual split. “Shared a tile” counts billed cells that shared with another animal, even in abundant water. Stored now and the cost comparisons use the current pose. Growth, motion or tissue loss can separate those two measurements. Earlier worlds keep their original physics and displays.

The conversion is 0.37061053 units of field concentration per unit of material. This preserves the integrated rich-water demand of the old 97-site disk for a cell with no reuse. The timing, footprint and lower limit all changed. A comparison between rules cannot isolate those changes from one another.

## Three full 8× Archipelagos

We paired the native WebGPU worlds by seed, map hash, controls and tick. No restocking. For births and exchange we followed ticks 2,401 through 9,600. Offshore means the center stayed at depth 0.82 or deeper for residence measurements. Material measurements use each cell’s actual billing site. The depth bands are for reporting only.

| Seed | Living at 9,600, 119 → 120 | Offshore births | Survived 600 ticks anywhere | Stayed offshore all 600 |
| --- | ---: | ---: | ---: | ---: |
| 4093 | 700 → 711 | 30 → 34 | 7/27 → 8/30 | 5/27 → 5/30 |
| 6101 | 847 → 845 | 15 → 30 | 7/14 → 13/28 | 4/14 → 9/28 |
| 8123 | 521 → 713 | 17 → 13 | 3/13 → 6/13 | 2/13 → 1/13 |
| Total | 2,068 → 2,269 | 62 → 77 | 17/54 → 27/71 | 11/54 → 15/71 |

Survival denominators include only births by tick 9,000. Continuous offshore survival for 600 ticks barely changed as a fraction, from 20.4% to 21.1%. Every offshore birth in the new runs was a direct birth. Just one offshore-born parent reproduced there without leaving.

![At tick 8,466 a ten-cell child appears to the upper left of animal 1635 in deep basin 12.](images/offshore-birth.jpg)

In seed 6101, #1635 was born at tick 7,809 at depth 0.963. Its ten cells reused 55.73 units during the first 600 ticks. The surrounding water supplied the remaining 44.27 units. #1800 arrived at tick 8,466. Both still lived offshore at 9,600. The child had only 57.05 energy left from a start of 390.

**Follow-up through tick 14,400.** The child exhausted its reserves at tick 9,720 and the parent at 9,857. Both were still in deep water on their last living step, at depths 0.957 and 0.965. Neither left any further traceable offspring through tick 14,400. The [family audit](../scripts/audit-offshore-family.mjs) follows the living links available at 9,600 and later arrivals through either parent. It cannot reconstruct every earlier relative. The final world matched a separate run with observation disabled. This family demonstrates a birth at depth, with no evidence of a self-sustaining colony.

```sh
node scripts/audit-offshore-family.mjs --resume at9600.ngz --id 1635 --ticks 4800 --native-gpu --expect 8499c94ca01e55ae577d241872afbae34a751a0a9c70c8f0c27b572918f5fd23
```

We replayed that single animal’s life from birth, changing only how strongly it expressed recycling. Its opening pose, sensory data and motor decision matched. The inherited setting yielded 1,525.97 energy from loose particles and 12.64 from light, with no energy from seeds or prey. The observed run reproduced the uninstrumented world exactly.

| Recycling expressed in #1635 | Births | Parent at tick 9,600 | Young alive at tick 9,600 |
| --- | --- | --- | ---: |
| Inherited, 69.95% | One at 8,466 | 148.13 energy | 1 |
| Off | None | Energy exhausted at 9,157 | 0 |
| Maximum | Two at 8,420 | Energy exhausted at 9,089 | 1 |

The maximum setting transferred 780 energy to offspring, twice the original transfer. These replays alter neither the inherited recipe nor the children's expression. Movement, meals and reproductive timing can change after the opening tick. This one selected family shows that expression can change outcomes. It does not show that stronger recycling is always better or that the animal learned to find food.

| Rules 120, share of total need | Reused | Fresh delivered | Unmet |
| --- | ---: | ---: | ---: |
| Shelf | 50.19% | 48.91% | 0.90% |
| Slope | 59.60% | 38.73% | 1.68% |
| Offshore | 69.00% | 24.89% | 6.11% |

Across 95,977,532 occupied tile steps, 1,899,500 involved multiple bodies. Of 822,670.90 material units requested, 23,082.54 went unmet. Shared tiles accounted for 1,468.55 of that shortfall. Summed cell deliveries matched the water withdrawn to within 0.003 material units after Float32 rounding. Offshore, 19.71% of the portion requested from water went unmet.

## Were the banks still different?

At tick 9,600, 348 of 2,269 body centers lay outside the original productive patches, up from 249 of 2,068. In the new worlds only 9 of 130 occupied bank pairs shared a living inherited form, versus 7 of 100 before. A form is a group of similar inherited traits, including candidates. The effective number of forms, the inverse sum of squared population shares, fell in two seeds and rose in one. Light was still the leading lifetime energy source for 1,984 of 2,269 animals.

Over the full 9,600 ticks the passage records showed 92 cross-bank sprouts, up from 71. Of those, 27 subsequently reproduced on the destination bank, up from 21. All recorded crossings came through seeds. We found no crossing among 2,424 pollinations with known geography in the new worlds. Some origins were unknown. The reference patches are fixed geographic labels, and a population center in a gap need not be isolated from food. Three runs cannot establish an enduring increase in diversity or an independent deep-water lineage.

## Checks and reproduction

Use the project’s native WebGPU setup. These commands run the original simulation with its full population, sensors, spring physics and fluid updates. The two surface audits create opening saves for the comparisons.

```sh
node scripts/audit-surfaces.mjs --native-gpu --rules 120 --seed 6101 --scale 8 --ticks 3770 --save before.ngz
node scripts/replay-sharing.mjs --native-gpu --resume before.ngz --id 850 --cell 7 --ticks 60 --expect fab37e319ffefc948d5e97da1dd7a77e86caece0b3c1f3f730135b3e3243b65c
node scripts/audit-surfaces.mjs --native-gpu --rules 120 --seed 6101 --scale 8 --ticks 7809 --save birth.ngz
node scripts/replay-recycling.mjs --native-gpu --resume birth.ngz --id 1635 --ticks 1791 --every 5 --expect deec733fa9422b15fefbb38cdf2e8218cc494e3603f9771ff920ce5e492608f9
```

For the cohort, save the world at 2,400, run `scripts/audit-recycling.mjs --native-gpu --resume start.ngz --ticks 7200` with Node, and separately save tick 9,600 using the surface audit. Run `node scripts/audit-banks.mjs --native-gpu end.ngz` for the full passage history and final geography. Repeat with both rule numbers and all three seeds. Each of the six final saves matched its original world digest after loading.

With seed 4093 at 8×, four interleaved trials per rule warmed up for 60 ticks and measured the next 240 with both intake and recoil history enabled. Rules 119 → 120 ran at 66.54 → 68.90 ticks/s. The later world processed fewer living cells per run, 1,608,551 → 1,512,298. Time per cell rose from 2.24 to 2.30 µs. The 95th percentile tick took 25.85–26.78 ms and 24.78–25.88 ms respectively. All four trials within each rule matched exactly. These are early headless runs, with no browser drawing or claim of an overall speedup.
