# A long crossing or a long wait

In a new world from rules 83, look under **Ecosystem → Life in the water**. The seed bank shows how many are afloat and how many have settled. The oldest seed is still waiting. The longest wait to sprout belongs to an embryo that actually became a living organism. Both clocks start at fertilization.

Find a living organism with **Two parents**. **Seed journey** records its actual time in the current, time on the bed and straight-line displacement. A rock can shift a seed after its first landing. **Seed traits** shows the inherited capacities that shaped that trip. Direct offspring also carry and can pass on those genes.

From rules 84, [selective seed feeding](SEED-FEEDING.md) can remove energy in a physical encounter. A partial meal leaves the same embryo able to sprout with its remaining reserve.

## Crossing deep water

In an Archipelago from rules 94, a casing takes on water as the seed travels through a deep channel. In **Organism → Seed journey**, compare deep-water exposure with straight-line displacement. A loop in rough water can soak a seed without taking it far. Long trips through shallows remain possible. In **Ecosystem → Life in the water**, the colored strip accounts for each seed once. A waterlogged seed can later sprout or be eaten, so the number brought down by deep water overlaps those outcomes.

The engine integrates the proposed drift through every crossed depth cell before resolving reef contact, including a wraparound step. Per unit of travel the wash rises smoothly from zero at depth 0.6 to one at depth 0.9. It is multiplied by `1 + v² / (v² + 100²)`, with speed in world units per simulated second. At 600 accumulated units the seed loses flotation at the crossing point. Still water adds nothing. The inherited settling time and early rooting on a suitable site still apply. Neither waiting nor waterlogging spends any of the embryo’s calories.

The distance limit is specific to the water being crossed. A continuously deep path at depth 0.9 or greater permits at most 600 units of drift, less in rapid currents. A dry shallow route has no such limit. Other habitats and older saves retain their own travel rules.

## Four questions about the same seed

1. **Who pays?** The pollen donor and the recipient pay at release and fertilization. The embryo is formed once, including its inherited neural state. Floating or waiting costs no energy. There is no age limit on a dormant seed. Pollen still expires.
2. **How does it move?** After the initial impulse, the seed samples four nearby cells of moving water. The target velocity uses the same conversion from fluid velocity to world distance as dye transport. A strong current can carry one seed away while a slower-responding seed continues along its launch direction. The inspector reports the time to halve the difference from a steady current. Rocks can deflect the seed. From rules 86, [opposite edges join](CONTINUOUS-WORLDS.md). A floating seed keeps its momentum when it crosses and can make several circuits. A seed can still catch on a rock. Earlier worlds retain their solid shores.
3. **When does it stop?** A root-ready seed can lodge as it passes a suitable site. Otherwise it drifts until it loses buoyancy and then waits on the bed. Buoyancy and inertia are independent loci. At a cross each can come from either parent. Direct offspring copy them, with mutation where enabled. The flotation limit ranges from half a second to 256 simulated seconds. The velocity response time constant ranges from 0.08 to 2.56 seconds. Both scales are geometric.
4. **What lets it sprout?** The existing dormancy gene determines when the roots are ready (1.8–6.6 seconds after fertilization) and the light threshold (0.08–0.24). A probe needs sufficient light after shading, at least 0.58 effective nutrients and room for the actual embryo. Earlier admissions occupy space. A failed probe costs no resources and leaves a floating seed free to continue. It checks again about a quarter of a second later. The journey counts attempts starting at first landing. Germination debits the local substrate once.

The times and thresholds are simulation parameters. A favorable destination is never selected in advance. The same genes can have very different outcomes depending on the water, the seed's launch position, nearby bodies and the order of arrivals.

## Reading a run

A [crossing survey](ARCHIPELAGO.md#following-pollen-and-seeds-across-the-water) includes failed journeys in the first-landing counts and tracks local reproduction after successful arrivals. The survey uses the original map to label endpoints. These labels never enter the physical or germination tests.

Under the earlier rules, 1,368 launches followed from tick 60,000 in a 4× Archipelago with world seed 1321 had a median flight time of 1.67 seconds and median displacement of 3.39 parent spans. For the 1,317 trips whose integrated velocity explained every step, median contributions to displacement were 34.31 world units from the initial impulse and 6.36 from the water. These are separate vector magnitudes. The parent span is the largest distance across a pair of its live disks at launch.

Two observed journeys in the first moving-water prototype illustrate different outcomes. The seed that became #1721 traveled 564.5 units between banks 2 and 4 and sprouted on landing at tick 7,127 with 107.64 energy. The seed that became #2104 sank after 1.13 seconds. It germinated on attempt 370 at age 102.05 seconds, with its original 57.49 energy. These observations preceded the solid-shore correction. The correction can change later encounters and identities.

Earlier saves retain their original rules, including the 11–25 second seed lifetime and gradual reserve loss. A new run can accumulate many viable seeds, each with a complete embryo. Measure saved bytes and [dormant seed memory](SEED-STORAGE.md) as well as the living census when planning large runs. A seed that has yet to sprout is still an unresolved observation.
