# Who can make a living in deep water?

This study describes rules 103. Later versions added [directional bites and local coating wear](LIVING-SURFACES.md), [pressure tolerance, acclimation and nutrient affinity](PRESSURE.md), [stored food that can supplement the birth nutrient requirement](PROVISIONS.md) and [transport of food in the same currents as seeds](PARTICLE-CURRENTS.md). The proposed solvent chemistry and low-light receptors remain open questions.

An animal can inherit a good way to feed in darkness. Adults in rules 103 have no physiological setting for depth itself. The **Depth** layer measures the relief underneath a two-dimensional world. Animals move across that relief. There is no vertical swimming axis. The neural input called **Contact pressure** comes from impacts and contact with rocks.

The distinction matters for the [four-armed grazers](ARCHIPELAGO.md#two-families-in-the-same-sea). At tick 9,600, #922 and its child #1584 experienced just 1.7% and 1.9% sunlight at their centers. Both stood over depth zero to three decimal places. They lived on a dark **shallow** bank.

## What an offshore animal faced in rules 103

* **Less food and a higher cost of living.** [Local plankton supply](../sim-server/public/observatory/foodLight.mjs) falls to zero at depth 0.82. Currents can carry food across that boundary. In [the energy budget](../sim-server/public/full-sim/js/classes/SoftBody.js), base cell maintenance scales as 1/N and a whole ordinary particle yields 62 × N before dye effects and storage limits. N is local nutrient concentration with a floor of 0.1. At N = 0.2 a stationary body needs 25 times as many ordinary particles for base maintenance as at N = 1, assuming uniform exposure. Other organ costs, energy sources and the finite provision of detritus complicate actual survival.
* **A separate reproductive barrier.** A direct parent needs at least 0.58 nutrients at its center even with a full reserve. It needs no light. A [seed](../sim-server/public/observatory/dispersal.mjs) also needs 8–24% incident light, depending on inherited dormancy. Room to grow, time and embryo provision still matter. [Water uptake and pressure](SEED-TRAVEL.md#what-happens-on-descent) can already rupture a wet casing at first descent. An intact dormant embryo has no upkeep.
* **Seeing in the dark.** Every [eye](../sim-server/public/full-sim/js/classes/organSenses.mjs) needs a received signal of at least 0.03. A lit target may be visible from a dark patch. Tissue age, intervening dye and rock can make a target invisible. Eye placement, receptors for local dye, water flow, touch and energy feedback offer other selection pressures. There is no inherited low-light sensitivity curve.

## Crossing, settling and reproducing

These were ordinary 8× Archipelagos with native WebGPU water and full updates throughout the world. For this measurement the shelf ends at depth 0.45 and offshore starts at 0.82. Everything in between is slope. These are observer categories. The simulation applies continuous fields.

| World seed | Ticks observed | Offshore at end / all alive | Entries | Direct births offshore | Seedlings offshore | Longest offshore stay in ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1321 | 0–3,600 | 6 / 124 | 92 | 1 | 0 | 850 |
| 2015 | 0–3,600 | 1 / 92 | 90 | 1 | 0 | 1,138 |
| 7319 | 0–3,600 | 10 / 117 | 114 | 1 | 0 | 733 |
| 1321 | 0–9,600 | 14 / 508 | 284 | 7 | 0 | 1,027 |
| 1321 | 9,600–10,800 | 8 / 539 | 44 | 1 | 0 | 673 |
| 1321 | 19,200–20,400 | 9 / 821 | 61 | 2 | 0 | 808 |

The two windows from tick zero in world 1321 overlap. A body can enter more than once. Moving seabed can change its band. An entry excludes a birth. Birthplaces use the child's admitted center, which can be across a boundary from the parent. A stay counts consecutive start-of-step centers and ends on departure, death or the end of observation.

In world 1321 through tick 9,600, **486** direct children appeared on the shelf whose parent had itself been born there and stayed on the shelf until the start of the birth tick. There was **one** such child on the slope and **zero** offshore. This measures continuity within a depth band, even if animals traveled far along it. It misses parents born before observation, and tells us nothing about later survival of those children. Longer windows in more worlds could still reveal exceptions.

**#713 made the longest excursion in that run.** From tick 3,948 through 4,974 its center stayed offshore for 1,027 readings, traveling 537 world units along its path. The nutrient gate was open on just 11 readings. Between the first and last it collected 203.41 energy from loose food and 4.94 from light, with no seed intake, predation or offspring transfer. Reserve fell from 1,100 to 338.49. At tick 5,400 it was back at depth 0.109 with 636.62 reserve. This example was selected for duration. It cannot establish whether the animal steered, drifted or learned to return.

At tick 19,200 the offshore band covered 490,576 of 589,824 field cells (83.2%) and held 8 of 791 bodies. Just 1,310 offshore cell centers (0.27%) cleared the direct nutrient threshold. **Zero** also cleared the easiest seed light threshold. There were 247 ordinary particles, 253 fragments of detritus and 165 seeds offshore. During the next 1,200 ticks offshore animals obtained 469.83 of 566.64 eating energy from seeds. They also received 453.02 from light and 219.79 from predation. The seed share of eating was only 21% in the first 9,600 ticks. A small number of encounters can dominate a short interval.

## What a fang actually hits

The rules 103 fang feeds passively. Its inherited tooth size and its own dye response affect how much reserve it can draw. The victim pays from its whole reserve. The first eligible point of that victim encountered in the spatial search supplies the contact. The search makes no distinction between a neighboring eye, a neuron or a plated surface. One fang can draw once per victim per tick, including from several victims.

| World 1321, all depths | Paid transfers | Selected pair farther apart than the sum of radii | Additional victims of the same fang on the same tick |
| --- | ---: | ---: | ---: |
| 0–9,600 | 76,423 | 69,530 (91.0%) | 3,638 |
| 9,600–10,800 | 24,400 | 22,226 (91.1%) | 1,715 |
| 19,200–20,400 | 68,416 | 63,482 (92.8%) | 2,427 |

An extended feeding reach of 1.65 times summed radii is intentional. The count refers to the exact pair picked at transfer time. A different point could be touching the fang, and a prolonged encounter can pay repeatedly. These numbers cannot predict the loss of meals if reach changed. Keep the broad search and measure the actual exposed surface before introducing armor. Changing the global radius factor also changes birth spacing.

## What to borrow from Biogenesis Color Mod

These examples come from the [Color Mod guide](https://sourceforge.net/projects/biogenesiscolor/files/) and the [2.01 source release](https://sourceforge.net/projects/biogenesis/files/Color%20Mod/2.0/ColorMod%202_01%20and%20sourcecode.zip/download). The most useful feature is that an encounter changes what can happen next. The last column describes possible experiments here. None of these new mechanics run in rules 103.

| Color Mod interaction | What changes | Experiment in our world |
| --- | --- | --- |
| Orange, Sky, DeepSky, Maroon | A plant can spend energy blocking Orange. Its changed Sky segment then admits a Maroon feeder that could not have forced that opening alone. | A strike loosens one plate. A different animal can exploit the same wound before repair. |
| Bark and OldBark | An attack hardens productive tissue and ends its photosynthesis. | Mineral deposits protect the coated face while reducing light or filtration there. |
| Olive, DarkOlive and Gray | A defense can disable an attacker and itself weaken. A second strike before recovery matters. | A brittle spine splinters under load and jams a tooth. Both sides have to replace lost material. |
| Spike | The tip can drain. The shaft cannot. | Tooth orientation, exposed length and contact angle determine whether a stroke pierces, slides or glances off. |
| Lavender | Certain hits drain a shared shield. Striking the shielding tissue itself can replenish it at the attacker's expense. | A porous fringe captures a compatible secretion that would foul an exposed eye. Its position matters. |
| Lime, Forest and Purple | Isolation and close neighbors favor different light collectors. Decay can supply methane for another metabolism. | Overlapping fronds cast shade. Downstream filters recover matter shed by a colony even in darkness. |
| Eye, Vision, Teal and Cyan | Terminal placement changes the sensory role. Motor anatomy affects which reactions are available. | Let exposure and motion change the readings passed to the recurrent controller. Leave the response learnable. |
| Blue and Cyan spores | Different dispersal forms can wait or move before hatching. | Make the same coat influence wetting, optical signature and vulnerability to specific enzymes. Preserve free dormancy. |

For the first row, see the Orange and Maroon branches of `src/biogenesis/Organism.java` in the release, particularly lines 8987–9008 and 10486–10524. The example is conditional on the defender being able to pay and the tissue still being in the changed state. The attacker need not profit from opening the defense.

## Original proposal for living surfaces

The following sketch describes possible mechanisms. The [implemented contact model](LIVING-SURFACES.md#what-counts-as-sliding) measures projection width, incidence and sliding. It reduces a scalar coating level. It does not simulate cracks or leaks from wounds.

Imagine a filter feeding on the edge of a bank. A scrape cracks its mineral rim, exposing an absorbent surface. A current carries a stain out of the crack. Another animal can detect it in the dark with two widely spaced receptors. The filter can spend stored material sealing the wound, grow another frond or provision a child. A drifting seed of similar chemistry might draw the same attention. All of these outcomes depend on geometry, finite supplies and experience. No creature needs to recognize a species, a role or a map category.

1. **Find the exposed surface.** Test a short physical tooth projecting from its supporting joint. Use the existing broad search with enough margin for the full tooth. Intersect the stroke with candidate tissue in wrapped coordinates. Resolve the first surface by distance with a stable geometric tie break, before testing resistance. A blocked strike stops there. Compare a needle that concentrates force with a rasp that needs sustained sliding contact. Count blocked contacts, glancing blows, penetration, loss and repair separately. Keep seed and food contact passive.
2. **Give the surface a history.** Let a developmental stroke inherit a deposition rate, a pigment affinity and pore size. Expression follows the actual growing limb. Track remaining material per exposed cell. More covering resists puncture but reduces flux through that surface. A stiff plate can crack under repeated bending. A flexible film absorbs glancing blows but is easier to puncture. Repair must debit stored material or energy. New tissue starts with what was paid for. Keep transient injuries out of inherited weights and anatomical genes.
3. **Make depth a real physiological variable.** In an explicit bed-following experiment, use local depth as a pressure proxy at each cell. Let an inherited membrane setting determine at what pressure pores conduct best. Broader tolerance needs more maintenance. Measure transport at fixed light, food, current and nutrients as pressure alone changes. Then test high-affinity uptake separately, with a lower maximum rate on rich banks. An advantage at low nutrients alone is a different result.
4. **Let a deep food web balance its books.** First draw on drifting seeds, fragments left by pressure rupture and finite detritus. A filter that extracts material from a fragment leaves less for the next mouth. Try a small internal mineral store funded by this uptake. A parent with sufficient stores could pay for a child on poor ground, consuming the required material once, in addition to normal embryo energy. Preserve ordinary birth checks for everyone else. If exported food proves insufficient, test rare geological seeps with measurable, depletable flux on selected slopes. Keep long stretches of open water barren.
5. **Let chemistry cross boundaries.** Build on [selective digestion](SEED-FEEDING.md). Inherited enzymes already trade a narrow high peak against wider, weaker activity with genuinely incompatible coats. Give a solvent dye a similarly limited range. It might soften a plate or seed casing, also attacking the producer's own surface. A binding film can intercept the solvent until saturated. Opening a casing leaves the existing digestive test in place. Count where the remaining provision goes if a seed breaks.
6. **Show and sense consequences.** Display a rim where material accumulates, a break where it fails and a stain where fluid binds. Keep ancestry coloring separate. Expose only the photons that reach each eye and chemistry at the actual receptor. A high-gain eye could integrate dim signals slowly and saturate in bright water. A paid flash could reveal a target and its sender. Keep emitted light separate from usable sunlight to avoid a self-fueling loop. Direction, timing, shelter and repair behavior must come from the controller. Compare against frozen learning and shuffled cue timing with movement and encounter opportunity measured.

First run the surface selector as an observer during full replays from saves. Mirror the same plate and soft target, reverse spatial insertion order, cross a world seam and repeat after growth or loss of a limb. Require the same front surface and no payment through intact armor. Then test matched pairs in full-world continuations. Measure exposed area, real energy and material balance, behavior with and without the cue, and the cost per tick. Keep changes versioned so an old world replays under its own rules.

For evidence of a new niche, follow unrelated families through **two local generations**, including the fate of offspring, distance between births and every departure. Compare bank-to-bank travel, ordinary shelf survival and diversity against unmodified worlds. Check for a lasting tradeoff in reciprocal transplants. A rich shelf, a sparse slope and empty water can all be valid outcomes.

## Reproduce the measurements

Use a separate Node process per world and the [native GPU setup](HEADLESS.md). The first command includes every step of the excursion above. The second uses a saved world at tick 19,200. Substitute the actual save path. CPU runs omit `--native-gpu` and have their own trajectories.

```sh
node scripts/audit-depth.mjs --scale 8 --seed 1321 --native-gpu --ticks 9600 --id 713 \
  --expect b3e18fb4f15198b657a34d9ff8e5ad837dba3bca9e7b1a82909a4085f3f08754
node scripts/audit-depth.mjs --resume world-19200.ngz --native-gpu --ticks 1200 \
  --expect 0b2f8630ba4697cab3ef7e252881d2632c5bce733a5bf07943a9ba76e4cd0f27
```

The [audit](../scripts/audit-depth.mjs) samples actual field cells at the start and end. It assigns gross gains and deaths to each body's band at the start of every step, including an animal's last step. The centers of individual organs and particles can lie across a boundary. A selected animal's visits instead compare its first and last *living* readings inside the band, omitting entry and exit steps. A window boundary can truncate a visit. The script checks population balance per band, total births and deaths, and paid fang energy against the independent lifetime counters. The optional digest covers the whole resulting world, including learned state and water.

To check the cost of exposing the selected pair, four fresh processes restored world 1321 at tick 19,200 with the usual exchange observer enabled. Each warmed up for 120 steps and timed the next 240 including GPU completion, excluding loading, drawing and the offline audit. Median milliseconds per tick in order were 16.23 (checkpoint 260), 16.19 and 16.11 (updated), then 16.22 (260). All four ended at the same SHA-256, `48efc981e46f3af56cdb17fb64255414189f8069ccd13dfdeb652984efd42e0f`. This short comparison showed no obvious slowdown. A future surface search will need its own benchmark.
