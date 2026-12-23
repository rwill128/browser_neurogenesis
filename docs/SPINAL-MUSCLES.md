# Can a segmented animal swim by bending its body?

Checkpoint 468 · rules 187

In a 4× Tidelands world with seed 502223776, organism #402 was born at tick 8,034. Its six inner joints all started in phase. Within a few seconds, the pull at section 2 led the pull at section 7 by nearly a second. The animal had eight cells, including two jets. To find out whether the spine could move the body on its own, I tested copies with those jets turned off.

![Muscle effort travels from the front toward the rear of organism 402 while the ends bend more than the middle](images/spine-wave.svg)

These are the first nine seconds in the live world with all organs, neighbors and currents intact. On the third cycle the positive peaks in muscle effort occurred 259, 267, 278, 288, 300 and 318 ticks after birth. The peaks in the actual angles were less orderly. Section 5 barely bent. The tail hinge swung through about 80° from one extreme to the other.

Use **Find an organism → Active spine muscles** to find animals spending energy at over 1% effort in at least one joint. In the Organism tab, white shows the local rhythm, mint shows the paid pull and gold shows the physical bend. The display follows the longest connected part of the spine. Hover for the exact angle beyond the 30° gauge range. A current can bend a passive joint. An active joint can also produce almost no displacement.

## What can evolve

A body can now have 48 cells in total, including up to 40 spinal sections. One section has a central cell and up to two patterned cells on each side. A single mutation can extend one-cell limbs on both sides across an entire region. Additional branches, joint lengths and posture can make a wider animal. Every cell counts toward the same total. A 40-cell spine has room for only eight more cells. Nine complete five-cell rows leave room for three cells. Existing saves retain their own limits. The energy cost reference for growth stays at 14.

Each center can inherit strength, pace, coupling, preferred phase difference and sensitivity to its own bend. A shared edit can change a row of joints. Individual centers can depart from the shared pattern. A copied segment inherits its source's genes. Each newborn starts with equal phases and zero pull. A quarter of the initial muscle templates have zero strength. New clocks have no memory of their parent's gait.

Only connected inner hinges can exert torque. Their oscillators read the previous phases of the immediate neighbors and local strain. A silent, disabled or missing joint interrupts the signal. The pivot spends local reserves on tension and positive angular work. Forces balance across the three cells of the hinge. Nothing prescribes a travel direction, a sequence of poses or a reward for swimming. These are inherited local oscillators. There is no learned steering in this mechanism.

Cell drag alone gave almost no net travel. Submerged links now experience an additional load across their width, based on their motion relative to the local water. Both endpoints share the load and the opposite impulse goes into the fluid, subject to the fluid solver's wake cap. This affects all linked organisms, including unsegmented ones. Land, girth, length, coupling and branching affect the response. The midpoint calculation is an approximation of drag, with no hydrodynamic mesh around each cell.

## Does timing cause propulsion?

Fresh copies of #402 started at rest in separate 64 × 64 periodic tanks. The fluid started still and evolved with the animal's wake. Each test used three seconds to settle and measured the next 12 seconds at 60 ticks per second. Distances below are center-of-mass displacement along the original tail-to-front axis divided by initial end-to-end length. The assay retains masses, muscles, bending, springs, water interaction and mechanical energy charges. It omits the ecosystem, feeding, growth, neural decisions and ordinary metabolism. Grips, jets, swimmer cells and powered shortening of springs were disabled.

| Timing on the same body | Signed travel in body lengths | Energy spent by spinal muscles |
|---|---:|---:|
| Inherited | +0.258 | 97.9 |
| Equal pace, zero offset and no bend feedback | −0.015 | 95.5 |
| Only the phase preference reversed | −0.352 | 97.1 |
| Neighbor coupling removed | −0.181 | 101.8 |
| Spinal muscles off | 0.000 | 0.0 |

All five tests ran without an acceleration clamp. The uncoupled animal still moved. Different local clocks and strain feedback can also generate relative timing.

The parent #356 and child #402 had the same six hinge locations. Two coupling values and one preferred phase difference changed. Transferring only the phase preference at section 7 from child to parent increased the parent's travel from +0.048 to +0.293 lengths. The reciprocal edit reduced the child's from +0.258 to +0.034. Swapping all three values gave +0.261 and +0.038 respectively. Each edit kept the recipient's physical body and other genes. The result isolates a large mechanical effect of one inherited change. It does not establish that #402 survived or reproduced because of that effect.

## How common was it?

Two unassisted 4× Tidelands populations ran through 12,000 ticks under Adaptive rhythms with WebGPU and three helpers. Both began with 176 organisms and a maximum of 23 cells.

| Seed | Largest live body at tick 2,400 | Largest at 6,000 | Living at 12,000 | Active spines | Over 24 cells at 12,000 | Physics removals |
|---|---:|---:|---:|---:|---:|---:|
| 1321 | 34 | 26 | 273 | 8 | 2 | 0 |
| 502223776 | 28 | 32 | 138 | 25 | 0 | 0 |

A constructed 48-cell test animal also completed growth, reproduction and save checks. Large animals remained uncommon in the independent worlds.

For a wider screen, save up to the first 80 newborns per world with at least three spinal hinges. Exclude fixed or detached cells and animals without positive muscle strength. Of 94 eligible offspring, 15 moved at least 0.1 body lengths in 12 seconds in an otherwise still reservoir with wakes continuously removed. Twelve of those reversed their signed direction when the preferred phase differences were reversed and traveled less than 0.05 lengths in the synchronized control. #402 was chosen for a closer look after this screen. This sample contains relatives and favors segmented animals.

## Starting with no coordination

In a separate artificial selection test, keep the ten-cell anatomy of founder #125 from seed 1321 fixed. It lacks jets and swimmer cells. Set every hinge to zero strength, zero coupling, identical pace, zero preferred lag and zero bend feedback. Mutate just the five muscle traits with the usual mutation routine and 75% default modifier. Keep the farthest of the parent and 12 candidate offspring per round for 36 rounds. Reject candidates that hit the acceleration clamp. Follow a single unselected offspring per round as a drift control.

After four seconds of settling, the four selected lines traveled 0.913, 0.347, 0.195 and 0.708 lengths over 20 seconds in the wake-free reservoir. Synchronizing the joints reduced those to 0.007, 0.006, 0.048 and 0.003. Disabling link drag left at most 0.002. Only the first line reversed its travel when the phase preference was inverted. More than one timing pattern can produce propulsion. The displacement criterion exists only in this experiment.

## Cost and next question

One sequential 8× test per revision on Apple M5 Max, Tidelands seed 1321, WebGPU, three helpers, no rendering, ticks 101–400, measured 40.6 ticks/s on rules 186 and 38.4 on rules 187. Both started with 9,075 cells. The newer world had 7,353 cells at tick 400 versus 6,918 before. That short comparison includes the different populations. Profile link sampling at matched occupancy before attributing a precise overhead to it.

A useful next test is to follow direct relatives that differ in muscle timing across several habitats, then replay their births with the timing exchanged. Check food intake, time spent in favorable water and surviving offspring, along with muscle cost. Fast swimming into open water could be a disadvantage.

## Reproduction

Use a fresh output directory for each study. Run the Chrome jobs sequentially. The browser tools need hardware WebGPU and Playwright. Film export also needs FFmpeg. Browser and hardware differences can change the identities present at later ticks. Check census.json before assuming #402 is available.

```sh
node scripts/study-flexion.mjs --seed 1321 --out artifacts/spine-a --save
node scripts/study-flexion.mjs --seed 502223776 --ticks 0,600,2400,6000,8034,12000 --out artifacts/spine-b --save
node scripts/measure-flexion.mjs artifacts/spine-a
node scripts/measure-flexion.mjs artifacts/spine-b
node scripts/wake-flexion.mjs artifacts/spine-b 402
node scripts/swap-flexion.mjs artifacts/spine-b 356 402
node scripts/select-flexion.mjs artifacts/spine-a/selection.json
node scripts/trace-flexion.mjs artifacts/spine-b/world-8034.ngz 402 540 artifacts/spine-b/trace.json
node scripts/film-flexion.mjs artifacts/spine-b 402 artifacts/spine-b/comparison.mp4
node scripts/record-basin.mjs --resume artifacts/spine-b/world-8034.ngz --camera follow --follow 402 --span 80 --seconds 9 --width 1152 --height 768 --ticks-per-frame 2 --fps 30 --out artifacts/spine-b/habitat.mp4
```
