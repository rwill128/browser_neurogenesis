# Where the fang landed

These examples track whole sections of coating. [Rules 133 follow the edges of a contact within each section](CONTINUOUS-COATING.md).

**[Turn the coating on cell 5](rim-735.html)** and try **Half turn**. At tick 2,872, #727 took 50.71 energy from #735. With the same hit on the other half of the coating, #735 kept it all. This is a replay of a collision in Deep basin 20, seed 4093, in an 8× Archipelago under rules 125.

![A fang on the upper animal touches cell 5. The worn part of the rim is bare and the opposite patch still has 12.8% of a layer.](images/rim-profile.jpg)

## What is a scrape?

Neither animal receives that information. The attacker can register intake at the fang. The target can register local touch and impact. Changes in energy can affect learning. The animals have no direct reading of the other animal's tip diameter, the location of a gap, frictional work or a wound type.

A fang is a **rounded projection**. An inherited value and the cell radius determine the radius of the end. The living joints aim it and can pull it back into the cell. At first contact the [solver](../sim-server/public/full-sim/js/engine/toothLoad.mjs) measures approach and relative sideways motion at the meeting point, including rotation. Friction can add wear while the surfaces press together and slide. A projecting tip and rotational support on the target are required for that friction term. Sliding with zero closing speed supplies no work in this model.

Hardness makes **both** sources of wear less effective. The work to clear the contact is `0.015 × tip diameter × (1 + 3 × hardness) × mean thickness under the tip`. A narrower tip needs proportionally less work at identical thickness and hardness. Changing the actual gene can also change which cell the tip reaches and how much it can take. See the [19-width experiment](fang-497.html). There is no sharp edge, fracture or special advantage against hard tissue. The constants and the use of diameter are modeling choices.

## When the cell turns after a bite

[Replay a blocked hit and a bite that took 41.18 energy](where-it-hit.html). Choose **Last tick** to compare the direction toward the fang cell with the location of the same patch a few ticks later. **Impact** shows the rounded tip where it first touched the target. The tip has no independent body between strikes.

The old overlay centered a fixed 120° arc on the line to the fang cell. That line can already miss the true contact at impact. A projecting tip can reach around the side of the disk. Later the target can turn while the two bodies move apart.

In close Natural view, a short blue arc shows which sectors were touched in a blocked strike. A coral arc marks the footprint of a strike that took energy. The mint arrow points toward the fang that received energy. The arc can include sectors that were already bare. A complete halo identifies a participant without implying a contact direction. The on-screen balances add up to 60 ticks of transfers. The symbols last at most 12 ticks and use only the latest attempt for each attacker and target.

### Two individual strikes

| 8× Archipelago 5417, rules 130 | #884 on #790 | #1048 on #1031 |
| --- | ---: | ---: |
| Tick | 7,392 | 7,624 |
| Fang cell → struck cell | 15 → 4 | 7 → 10 |
| Tip diameter | 1.395 | 1.514 |
| Hardness | 39.91% | 91.78% |
| Sectors touched out of 32 | 5 | 4 |
| Local thickness at impact | 3.75% | 19.18% |
| Work needed to clear the layer | 0.001724 | 0.016349 |
| Work from closing | 0.000043 | 0.013224 |
| Additional work from friction | 0.001149 | 0.014693 |
| Local thickness after the strike | 1.16% | 0% |
| Energy taken | 0 | 41.18 |
| Thickness remaining with friction off | 3.66% | 3.67% |
| Energy taken with friction off | 0 | 0 |

The wider tip took energy through the harder coating in this pair of examples. It also delivered far more work. To isolate width, use the [matched width experiment](fang-497.html).

For each control, the simulation resumed from tick 7,200 with all organisms present. We matched the complete state immediately before the hit. In a separate test build we removed the friction impulse on only that fang for that tick. The target, tip geometry, starting coating, slip and closing work matched. Without the intervention, the measured tick matched an uninstrumented run exactly. The two sequences include all 21 poses from the two short windows. The whole-world replay then matched the existing tick 9,600 state.

### How often did the center line miss?

We used three saved 8× Archipelagos. The intervals were ticks 2,871–3,000 in 4093 under rules 125, 7,026–7,200 in 9533 under rules 126 and 7,200–9,600 in 5417 under rules 130. We counted the most recent feeding attempt per directed pair each tick. This includes blocked attempts with a feeding budget. Contact by a full animal can wear coating without entering this display. At zoom 8 the proximity limit is three fang radii plus the target radius plus one world unit. All three final states matched independent saves.

| Time since last attempt | Nearby with both cells alive | Same coating frame still available | Direction to fang missed the contacted sectors |
| --- | ---: | ---: | ---: |
| At impact | 11,556 | 10,536 | 2,097 (19.9%) |
| Five ticks | 1,390 | 1,290 | 367 (28.4%) |
| Ten ticks | 997 | 937 | 313 (33.4%) |

For the same 937 attempts still visible after ten ticks, the center line missed 225 times at impact. Even when the line missed, the old broad arc usually still overlapped the struck sectors. It missed completely in three of the 937 final observations. The same animals can appear repeatedly, and most observations come from 5417. These figures describe a display error in those recordings.

The [observer](../sim-server/public/observatory/biteFlow.mjs) records the start and count of sectors from the actual contact. It checks that the same cell and its original coating frame still exist when producing a display packet. The [painter](../sim-server/public/observatory/biteMarks.mjs) uses the current angle of that frame. A newer strike elsewhere cannot relocate the mark. A replacement cell, a fresh coating frame or an older recording without the measurement gets no directional mark.

## One collision, 32 orientations

Fang 12 on #727 met cell 5 of #735. The tip was 1.166 world units across. Hardness was 95.23% and the average thickness around that cell was 11.36% of a full layer. The solver measured 0.003795 work from closing and 0.002431 from friction. Closing alone would have cleared the actual patch. Even the combined work of 0.006226 fell short on the opposite side.

| Coating facing the fang | Before | Work to clear | After | Energy taken |
| --- | ---: | ---: | ---: | ---: |
| As encountered | 1.107% | 0.000747 | 0% | 50.713 |
| Turned 180° | 12.756% | 0.008604 | 3.525% | 0 |

The [replay](../scripts/replay-coating.mjs) starts each trial from the same saved tick. It rotates only the material on that cell. It checks both poses, masses, contact geometry, loads, available reserves, bare payoff and random draws. The ordinary trial must match the untouched world's digest. The sweep reconstructs the pre-contact coating from unaffected sectors in opposite trials and checks all 32 results against it. The diagram enlarges thickness for visibility.

Only −11.25°, 0°, +11.25° and +22.5° let the fang feed. All four yielded 50.705 to 50.713 energy, very close to the 50.713 available on a bare surface. The response saturates quickly here. The other 28 yielded zero. We selected this encounter for a clear contrast. The 32 trials measure sensitivity to orientation in this pose. They give no estimate of how often an attacker aims for a gap.

**[Change the fang instead](fang-727.html).** In a second experiment we kept the original coating in place and varied only the fang gene during the contact pass. The six narrowest tips missed. The original reached three sectors and took 50.71 energy. The widest reached five and took 76.05. The gene affects feeding capacity as well as geometry. The larger meal cannot be attributed to tip width alone. The unmodified trial reproduced the same world digest in both experiments.

![The bite inspector reports the transfer of 50.71 energy between the two animals.](images/rim-attack.jpg)

## How wear moves

- In rules 125 the [coating](../sim-server/public/full-sim/js/classes/shellRing.mjs) can vary across 32 equal sectors. The first hit centers the patch on the contact normal. Its width in sectors is the effective contact diameter divided by the length of one sector, rounded to the nearest integer and limited to 1–16. The solver removes a common fraction of the material in those sectors. A broad tip can straddle a gap. The entire patch must clear with work left over for feeding.
- Once per tick, the [rotation fit](../sim-server/public/full-sim/js/engine/turnShell.mjs) compares the connected spokes before motion with the surviving spokes after impacts. A free cell keeps the last orientation because a disk has no independent spin. This is an estimate of tissue rotation. There is no independent bending or tearing of the coating.
- A uniform cell needs one number. A nonuniform cell also retains the sectors. The mean drives costs and effects on light collection and feeding. Growth dilutes the material. New deposition costs energy and waits 24 ticks after the last wear anywhere on that cell. In this encounter deposition resumed at tick 2,897. Offspring inherit the recipe and start without parental damage.
- Saves retain full precision. Display packets and recordings use compact thickness samples that distinguish zero from a thin layer. Older saves retain their original rules. **Organism → Living shell** shows current thickness at the last worn patch and opposite it. **Recent bites → Through a thin spot** compares the measured work with the clearance cost opposite the contact at the time of the bite. These can differ after repair.

## Three full worlds

Each 8× Archipelago began with 704 animals. All regions ran through tick 7,200 with native WebGPU flow. Across 68,726 geometric contacts, 34,895 did mechanical work. Of these, 15,926 transferred energy, 15,697 had room to feed but were blocked, and 3,272 had no feeding budget. Of 3,558 newly cleared patches, 371 cleared without a feeding budget.

| Seed | Contacts doing work | Transferred energy | Opposite coating would block transfer | Hard coated tip contacts¹ | Of those, fed | Of those meals, needed friction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 9533 | 8,678 | 5,932 | 2,032 | 232 | 17 | 2 |
| 5417 | 7,420 | 2,110 | 1,664 | 1,591 | 194 | 72 |
| 7243 | 18,797 | 7,884 | 6,704 | 10,488 | 1,353 | 436 |
| Total | 34,895 | 15,926 | 10,400 | 12,311 | 1,564 | 510 |

¹ A projecting tip did work on a patch with positive coating and hardness at least 75%. Hardness describes the target. The friction comparison holds the pose and earlier contacts fixed and uses only closing work at that contact. The opposite comparison uses the measured load against the same width of material half a turn away. Seven blocked contacts had enough work to clear the opposite patch with some left over. These are local calculations. Attacking from another direction could also change the load.

Repeated contacts dominate. Of 3,187 openings made with a feeding budget, 2,188 were used again on a later tick. The original attacker took 9,177 subsequent meals through those exact sectors. Another animal took **two** through one opening. In seed 5417, #798 cleared five sectors on #929 at tick 6,688. At tick 6,707, #756 took 0.524 energy there. The opposite patch still had 10.41% coating. This conservative count requires the same material sectors on the same cell within the repair delay. It misses partial overlaps and breaks at the checkpoint boundary.

| Seed | Living, 124 → 125 | Births, 125 | Deaths, 125 | Furthest generation, 125 | Living on loose particles alone, 124 → 125 | Gross energy from prey, 124 → 125 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 9533 | 290 → 293 | 398 | 809 | 8 | 36 → 55 | 33,790 → 26,553 |
| 5417 | 209 → 280 | 422 | 846 | 8 | 2 → 0 | 13,268 → 14,601 |
| 7243 | 397 → 500 | 737 | 941 | 11 | 1 → 2 | 26,700 → 35,953 |

Gross receipts include living and removed animals. Diet counts require positive particle intake and zero light, seed or prey intake. Worlds with matching seeds diverge once wear changes. These three runs give mixed outcomes for both gross predation and exclusive particle feeders. They do not establish a general advantage for either diet.

## Reproduce

Use the optional WebGPU dependency described in [native-flow.mjs](../scripts/native-flow.mjs). Run from the repository root with unused output names.

```sh
node scripts/audit-surfaces.mjs --rules 125 --scale 8 --seed 4093 --native-gpu --ticks 2851 --save before.ngz
node scripts/replay-coating.mjs --resume before.ngz --at 2872 --attacker 727 --fang 12 --prey 735 --target 5 --native-gpu --sweep > readings.json
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 20 --save at2871.ngz
node scripts/audit-fang-width.mjs --resume at2871.ngz --native-gpu --id 727 --cell 12 --genes 0.2,1,2,3,4,5,6,7,8,9,10,11,12,13,14 --html > fang-727.html
node scripts/audit-surfaces.mjs --rules 125 --scale 8 --seed 9533 --native-gpu --ticks 3000 --save part.ngz
node scripts/audit-surfaces.mjs --resume part.ngz --native-gpu --ticks 4200
```

Repeat the last two calls with 5417 and 7243. Add the final contact totals from each interval. Use the final population as a snapshot. Uninterrupted runs matched the audited and resumed digests at ticks 3,000 and 7,200 in all three worlds. The ordinary #735 replay matched the untouched tick 2,872 digest `a42180d78632809c65f9d9f91e4268e96195364ca97fd978088e359d823e74f8`.

Two timing series used seed 4093, 8×, native flow, food and recoil histories, 60 warmup ticks and 240 measured ticks per launch. Each interleaved four launches per rule. Median throughput for 124 → 125 was 45.01 → 43.98 ticks/s and 43.46 → 44.20 ticks/s. Median time per cell step was 3.529 → 3.610 µs and 3.655 → 3.593 µs. The first launch of each series ran much faster. The results give no consistent speed difference on this machine.

**[Follow the fang after it feeds](TOUCH-DIRECTION.md#did-the-fang-leave-and-return).** In 8,392 of the 9,177 repeat transfers to the original attacker, the same fang kept selecting the same cell. Rules 126 add a direction of pressure that a controller can learn to use.
