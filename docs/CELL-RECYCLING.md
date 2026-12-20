# The catch and the near miss

[Play two lives of #902 side by side](catch-902.html) in a local browser. Start at **Catch**, then tap **Near miss**. On one run the mouth crossed the edge of a grain by 0.249 world units at age 104. On the other run it came closest two ticks later, missing by 0.065 units.

The two runs start from the same birth save. The only intervention was switching off one animal’s ability to recover material from its own cells. How could that change which grain it ate?

![Twelve cells of animal 902 at tick 3815. The selected pose costs 34.2 energy per simulated second with recovery and 94.5 without.](images/cell-recycling.jpg)

## Follow the movement

The animal began with 468 energy. The opening sensory readings and motor commands were identical. The first upkeep charge was **0.0401 higher** with the inherited mechanism. New cells start empty and already pay for the hardware. On the next step, the controller received different energy readings and issued a slightly different command to its one swimmer. By the first catch, mouth centers were 0.611 units apart.

We replayed the same 180 ticks twice more. Each time, the brain continued running. For the swimmer alone we substituted the other run’s recorded effort, magnitude and world angle just before charging energy and moving. The two crossed runs reproduced the corresponding mouth paths exactly on all 180 ticks. The remaining energy still depended on metabolism.

| Recycling in #902 | Swimmer command source | First grain | Second grain | Reserve at age 180 |
| --- | --- | ---: | ---: | ---: |
| Inherited | Own | +44.73 | +38.10 | 272.92 |
| Off | Own | Miss | +38.09 | 69.06 |
| Inherited | Off run | Miss | +38.09 | 229.88 |
| Off | Inherited run | +44.73 | +38.10 | 112.08 |

Both eyes tracked other animals. The grain was outside their target category. The experiment shows that changing the motor sequence changed the catch. It cannot tell us the animal learned to hunt. In the ordinary continuation, #902 died at age 364. Turning recovery off produced death at 205. Full expression gave 366. The difference includes altered food intake and movement.

## What a cell can retain

Under rules 119 a body inherits a continuous recycling trait independently of its other membrane traits. It can mutate and pass through pollen. Living cells each have their own store. New tissue and offspring start empty. An animal that sheds a cell loses that store. A dormant seed carries only the recipe. Older worlds stay on their original rules.

In **Organism → Base upkeep**, compare **Here now** with **Without recycling**. Both use the positions and water in the current frame. The meter shows material on hand and the rates at which recovered and fresh material would meet base demand. A unit covers one cell’s basal needs for one simulated second. These are simulation units.

- A cell turns over one unit per second. At the end of the step it retains up to 0.9 times its trait as a fraction of turnover. Storage capacity is 1.5 times the trait, with overflow discarded.
- Fresh supply is the local [membrane transport rate](PRESSURE.md). One stored unit can supply one unit per second. These rates divide the demand proportionally, limited by stock at the beginning of the step.
- Fresh material costs the reciprocal of transport. Recovered material costs the reference rate of 1. The machinery adds 0.18 times the squared trait. These coefficients are modeling choices. The usual base rate and membrane overhead multiply the result.
- This changes the energy cost of basal maintenance only. Eyes, neural tissue, other organs, movement and reproduction retain their own charges. A final bill can exceed the remaining energy. The stock cannot be eaten, spent on offspring or converted directly into energy.

**Rules 119 only.** The stock is finite and tracked per cell. Fresh demand is priced against the surrounding water. The nutrient map still charges a patch around the body center according to cell count every 12 ticks. A cell’s savings do not reduce its neighbors’ depletion in these runs. [Rules 120](LOCAL-EXCHANGE.md) introduce competition between cells for a finite local supply.

## Where the cost changes sign

The first direct newborn on the shelf after tick 2,400 in seed 6101 was #806. Its inherited machinery saved 22.07 base energy over the next 600 ticks. A shallow center does not guarantee a rich supply to every tissue.

To test the opposite condition we also followed the first direct newborn with a fresh price below 1 at **every cell** at birth. That was #808. Its inherited mechanism cost 105.11 in base maintenance over 600 ticks. Buying fresh at the same poses would have cost 103.63. Under full expression it cost 126.11 compared with 107.75 at those poses. These comparisons hold each run’s exposures fixed. Its actual energy at 600 also reflects movement and light.

## Do offshore lineages persist?

Three native GPU 8× Archipelagos ran from birth to tick 9,600. The comparison window opens at 2,400. We enrolled direct births through 9,000 for the 600-tick endpoint. Offshore means the center stayed at or beyond depth 0.82 on the relevant observations. Depth thresholds are reporting conventions only.

| Seed | Living at 9,600, rules 118 → 119 | Offshore births, 119 | Eligible | Alive anywhere at 600 | Continuously offshore at 600 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 4093 | 370 → 700 | 30 | 27 | 7 | 5 |
| 6101 | 549 → 847 | 15 | 14 | 7 | 4 |
| 8123 | 438 → 521 | 17 | 13 | 3 | 2 |
| Total | 1,357 → 2,068 | 62 | 54 | 17 | 11 |

Under rules 118 three of 32 eligible offspring stayed offshore through 600. In both sets, only one observed offshore newborn became a direct parent, after leaving. We observed **zero** uninterrupted local births to parents followed from their own offshore birth. No new offshore sprouts appeared in the three rules 119 windows. Population and exposure histories diverge. These counts describe six worlds and cannot isolate a selection advantage.

Across 4,678,277 offshore cell updates, recovered material covered 63.4% of basal demand. The resulting charge was 45.8% of the fresh-only quote for those same updates. The corresponding ratios on the shelf were 46.2% and 77.4%. On 35.2% of shelf updates the machinery cost more than it saved. A long animal can span several depths in one step. These numbers use cellular positions at payment, independently of the whole animal’s center.

## A parent with energy to spare

In seed 6101, #949 stayed offshore for all 2,956 ticks of its life. At maturity it had 876.51 energy against a threshold of 754. It had set aside 5.16 from meals and needed 7.55 to make up the local nutrient shortage. It failed the resource check 707 times and had no children.

For one **alternate inheritance experiment** we increased this newborn’s existing packing allele by 0.04. That moved the share of a meal reserved for direct births from 0.96% to 1.96%. Its recycling trait and all world settings stayed unchanged. By maturity the two animals had eaten the same 537.77 from particles. The alternate had 10.53 set aside and correspondingly less liquid energy. It passed the resource check.

![The offspring in the alternate replay six ticks after birth. Its parent remains visible above it.](images/offshore-child.jpg)

At tick 5,126 it spent 8.55 of that food and transferred 390 liquid energy to #1079. Both stayed offshore. The parent died 997 ticks earlier than in the original run. Its offspring lived 951 ticks, ate 84.97, and reached at most 198.69 energy as an adult against a threshold of 757. It had no observed offspring. This is evidence that an existing genetic change can enable one local birth. A self-sustaining population remains an open question.

## Reproduce the comparisons

Use the [native GPU setup](HEADLESS.md) and run from the project root. Repeat the first two commands with seeds 4093 and 8123 and separate filenames for the population counts. Hardware and solver matter for the recorded trajectories.

```sh
node scripts/audit-surfaces.mjs --rules 119 --seed 6101 --scale 8 --ticks 2400 --native-gpu --save start.ngz
node scripts/audit-recycling.mjs --resume start.ngz --ticks 7200 --native-gpu --expect 9280fb41dd6558d44e241d809abaa27632a59109119d18a02d0f53a237488b82
node scripts/audit-surfaces.mjs --resume start.ngz --ticks 1311 --native-gpu --save at3711.ngz
node scripts/replay-recycling.mjs --resume at3711.ngz --id 902 --ticks 600 --every 5 --native-gpu
node scripts/swap-swimmer.mjs --resume at3711.ngz --id 902 --swimmer 1 --mouth 10 --particle 4200808006637857 --ticks 180 --native-gpu --expect b56359be978441372cf87985d165db8e6dc5df56666213801ec312232653fbbc
node scripts/audit-surfaces.mjs --resume start.ngz --ticks 1713 --native-gpu --save at4113.ngz
node scripts/replay-provisions.mjs --resume at4113.ngz --id 949 --ticks 2956 --packing-delta 0.04 --native-gpu
```

For #806 and #808 use 15 and 45 steps from the opening save respectively. Each intervention starts with the same complete world. The untouched and observed continuations must agree on their end digests. Experimental expression overrides leave the germline unchanged. Their end states are for comparison only. The packing experiment changes the actual inherited allele and can transmit it.

## Runtime and verification

Eight alternating native GPU 8× runs of Archipelago 4093 with food and recoil history enabled used 60 warmup ticks and 240 measured ticks per run. Rules 118 and 119 averaged 54.09 and 48.97 ticks/s. Each sample processed 1,442,956 and 1,608,551 cell updates respectively. That works out to 3.075 and 3.047 microseconds per cell update, including the rest of the world. The 95th percentile tick took 24.78–30.89 and 26.34–34.24 ms. All four end digests matched within each rule. The earlier set of eight runs gave 53.97 and 48.59 ticks/s. Increased occupancy is a real cost even with similar time per cell. This measurement cannot isolate the extra arithmetic.

All six terminal 8× saves reloaded with matching digests. The offline Chrome build played a rules 109 recording and the 49-sample rules 119 life of #902, including the comparison at tick 3,815. The cellular store and energy quotes also passed desktop and phone display checks.
