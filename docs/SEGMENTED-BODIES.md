# Segmented bodies in Tidelands

Checkpoint 467 introduces rules 186 for new worlds. Saved worlds retain their original rules. Start a fresh 4× Tidelands world with seed 502223776. In **Ecosystem → Find an organism → Body plan**, choose **Segmented body**, **Paired limbs along spine** or **Different tissues at the ends**. Select a numbered cell on the Organism diagram to mark that cell on the moving animal.

The finder measures the longest surviving chain of directly connected spinal cells, with a minimum of three. A limb needs a live joint to its own section. A tip needs a joint to its limb. The pairs filter requires at least two complete pairs. The ends filter compares tissues at the ends of that surviving chain. These tests work in recordings too. The straightened diagram follows inherited order. An animal can travel in either direction and lose either end.

## An eight-cell worm develops fourteen mouths

![Six newborns sampled along the direct line from organism 135 to organism 515](images/segmented-line.png)

In this run the first five generations had an eye, six chloroplasts and a jet along the spine. At tick 4,056, #267 was born with a pair of chloroplasts beside the jet. Its child #289 added six pairs along the trunk. By generation eight, #398 had a new pair near the eye, a chloroplast in place of the jet and fourteen repulsors around the trunk and rear. All fourteen became mouths together in #482. Its child #515 inherited the arrangement.

The pictures show newborns from a single direct line in birth order, with intermediate generations omitted. Each pose is isolated from its neighbors, rotated with the first spinal section on the left, and scaled separately. The study follows actual parent IDs, preserves all eleven birth records and stops the trace if a link is missing or a second parent was involved.

At tick 14,000, #515 had acquired 4,040 units from particles and 371 from light. Both offspring had fourteen mouths at birth. In another branch, #546 was born with thirteen mouths. Two generations later all thirteen sites became attractors in #707. The last direct survivor of the two animals tracked at tick 12,000 died at tick 19,301. No pollen crosses involving them or their tracked descendants were recorded through tick 24,000. There were still 162 segmented animals among 288 living at that point.

This is a selected example. Intake includes food captured by filters. The run cannot tell us how much extra food the arrangement secured or whether it helped the branch persist. A useful control would keep each cell, spring and maintenance cost in place and change only which mouths can take food. Compare several starting poses and particle distributions.

## Inserting a section

![A six-section adult and a seven-section newborn in seed 1321](images/segmented-birth.png)

At tick 3,249 in seed 1321, #239 inherited an extra section in position five. The six original spinal cells retained their individual identities. The parent grew additional branches during life, so the seven-section newborn actually had fewer live cells. Two paired neurons also changed to eyes in this birth.

## How the plan works

- Roughly 26% of founders attempt a spine. The remaining draws keep radial, mirrored and irregular plans available. Failed placements can fall back to other layouts. A spine starts with four to ten sections, up to two cells on each side of a section and up to four regions. Rules 186 and 187 favored sensors and feeding organs toward the front and propulsion toward the rear. They reserved a trunk row for mouths or chloroplasts. [Rules 188](#where-eyes-and-motors-appear) remove those placement preferences.
- A cell has a section number, side and depth. A separate group determines which sections share organ instructions at each depth. A region can split, expand into a neighboring section or release an individual site. Mirrored fangs reverse their local angles. Each cell retains its own control identity, reserves, injuries and sensory input.
- A structural mutation can duplicate or remove an interior section, carrying its branches and joint materials with it. Another can copy an existing organ into paired limbs along a bare region, relative to the local direction of the spine. A newly repeated branch on an unpatterned body can itself become a spine. All use existing mutation opportunities. The default mutation strength remains 75%.
- A coordinated joint edit can change the length and sweep of a row. Distal tips follow attached roots, braces must still fit, and the whole edit fails if the placement is obstructed. Large edits compete for the existing 24-cell budget. Ordinary growth, loss and local edits can break symmetry. The simulation uses the normal spring solver, damage, circulation, controls and contact mechanics. Front and rear are free to specialize or converge.

## Where eyes and motors appear

In new worlds under rules 188, the front and rear labels identify the order of the body plan. Either end can lead during movement. Both ends independently draw from the same range of limb lengths and outward angles. Either can have the larger terminal cell. One randomly chosen organ row supplies mouths or chloroplasts. Every other eligible row uses the same organ pool regardless of position. Adaptive rhythms reserves no neuron. The other controllers place their single starting neuron at a random spinal cell, independent of any repeated tissue.

![Organisms 195, 209 and 233 in the same Tidelands world with two, seven and six living eyes respectively](images/tidelands-eyes.jpg)

These are three successive generations alive together at tick 6,000 in 4× Tidelands, seed 1321, Adaptive rhythms. Each is shown separately at its own magnification. The dark pupils in pale blue cells are eyes. The dark blue rings down the middle are jets.

- #195 inherited no eyes and grew two during its life.
- In #209, the three pairs of chloroplasts flanking the jets became eyes together. An extra eye brought the total to seven.
- #233 lost one of the six paired eyes and gained a chloroplast at a new site. The other five and the extra eye remained.

Run `node scripts/segment-placement.mjs 64` to compare 4× Tidelands seeds 1321–1384 under Adaptive rhythms. Count each independent tissue choice once at birth, including the guaranteed food row. A pair mirrored along three segments counts once.

| Tissue | Rules | Front | Trunk | Rear |
|---|---|---:|---:|---:|
| Eyes | 187 | 17.3% | 4.6% | 5.7% |
| Eyes | 188 | 5.8% | 6.4% | 6.4% |
| Jets or swimmers | 187 | 11.6% | 9.6% | 31.9% |
| Jets or swimmers | 188 | 13.1% | 12.4% | 12.9% |

Removing the extra organ weights also lowered the share of segmented founders with any eyes from 1,292 of 2,949 (43.8%) to 917 of 2,894 (31.7%). The two sets of launches share seed numbers but consume different random draws. The family above shows how a pattern can change across births. Establishing a survival advantage requires tracking many independent families.

## Two uninterrupted runs through tick 12,000

Both ran in private Chrome with WebGPU, three helpers, adaptive rhythms and ordinary births. No feeding, forced reproduction or population corrections were used. Both began with 176 organisms. The final segmented populations consisted entirely of descendants. Neither run recorded a removal for physics instability.

| Seed | Segmented at start | Living at 12,000 | Segmented | At least two pairs | Highest segmented generation |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 54 | 305 | 28 | 3 | 6 |
| 502223776 | 52 | 140 | 63 | 11 | 10 |

| Seed | Comparable births | Inserted sections | Removed sections | Births adding paired limbs | New axes on previously unsegmented plans |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 47 | 3 | 0 | 0 | 2 |
| 502223776 | 126 | 0 | 4 | 7 | 0 |

Comparable births have a living direct parent, no pollen donor and at least three inherited spinal sites in both generations. An insertion or deletion requires both terminal identities and a shift of the surviving sites behind the edit. A new pair requires two previously absent addresses on opposite sides of a retained spine. New axes are counted separately, outside the comparable births. The large difference between these seeds warrants more runs before changing the costs of large bodies.

In a separate sequential 8× check on an Apple M5 Max, seed 1321 began with 704 animals under both rules. Rules 185 started with 8,370 cells and averaged 44.0 ticks/s over ticks 101–400. Rules 186 started with 9,075 cells and averaged 41.3 ticks/s. This short sample includes different anatomy and survival in each world. It does not isolate the cost of the new code. No per-cell bytes were added to recorded frames.

## Reproduce the observations

Run the Chrome commands sequentially from the repository root. Use fresh output directories when saving. The final command continues a checkpoint. It follows direct offspring of the supplied animals, tracks pollen births separately and compares counts of connected sections, pairs and mouths. Identical counts can hide differences in placement and function.

```sh
node --test node-harness/tests/segment*.test.mjs
node scripts/study-segments.mjs --out artifacts/spines-a --seed 1321
node scripts/study-segments.mjs --out artifacts/spines-b --seed 502223776
node scripts/study-segments.mjs --out artifacts/splice --seed 1321 --ticks 6000 --pair --save
node scripts/study-segments.mjs --out artifacts/limbs --seed 502223776 --ticks 6000 --row --save
node scripts/study-segments.mjs --out artifacts/line --seed 502223776 --ticks 12000 --root 135 --trace 515 --save
node scripts/record-basin.mjs --resume artifacts/line/segments-12000.ngz --camera follow --follow 515 --span 85 --seconds 8 --fps 24 --ticks-per-frame 2 --out artifacts/line/515.mp4
node scripts/follow-segments.mjs --resume artifacts/line/segments-12000.ngz --ids 482,515 --ticks 12000,14000,16000,18000,20000,24000
```
