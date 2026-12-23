# Can an animal spend less on movement offshore?

[Replay #97 and #126](depth-drive.html) in a browser. These are recorded 4× Tidelands runs with adaptive rhythms, seed 1323. The two panels use a shared spatial scale for each subject. They draw actual spring connections and cell positions every three ticks over the opening depth map. Gold rings indicate the current command of each swimmer or jet. The numerical depth is sampled at the body center. Each motor has its own reading. All other bodies, currents and interactions continued throughout the recording.

## Reading the response

Open **Organism → Inherited rhythm** in a new genetic or adaptive world. Select a swimmer or jet to see how much the depth under that cell would add to its next drive command. The last command can remain in force between decisions.

- The inherited value ranges from −1 to +1. Multiply it by the local depth between 0 and 1. A value of −0.4 contributes −0.1 at 25% depth and −0.4 at full depth. It contributes zero out of water. There is no threshold or target direction.
- Jets and swimmers sample the same terrain tile used for energy costs. A contractile spring averages its endpoint readings. The response enters the drive before the ordinary effort limit. A negative contribution can silence weaker pulses while leaving a stronger pulse or a response to touch. The direct term leaves grip latches, fangs, emitters and separate bending oscillators alone.
- The effort actually issued still carries the ordinary costs. No travel subsidy, extra propulsion or new food source was added.
- Rules 196 use separate founder draws for this gene and the neural input. The signed founding response is the cube of a uniform draw between −1 and +1. This deliberately favors weak effects at first while allowing either extreme. Descendants inherit and mutate the stored fraction on the usual linear scale. A pollen donor can supply it.
- An active adaptive circuit receives the mean depth of its living neurons weighted by local power. Each recurrent unit has its own inherited input weight. The existing learning rule adjusts its drive and turn outputs. A parent's learned changes can travel with that unit through reproduction. In a controlled test, a depth-dependent readout trained in one generation changed its child's output in deep water with the child's own exploration and further training off.
- In the full neural controller, each jet and swimmer has a separate local depth input. It occupies a previously silent sensory column and can also contribute to temporal memory. The network width stays the same. Earlier saves retain their original inputs, genes and rules.

## What happened in the controls

The groups below include 225 of 302 founders with swimmers or jets across three 4× Tidelands worlds. The remaining founders began on dry ground or between the two depth ranges. Each world ran twice for 600 ticks from a matching opening checkpoint. The comparison switched off the direct depth response during command evaluation for all animals. Neural depth input, the terrain and motor billing stayed intact. The two worlds could diverge through ordinary interactions.

| Initial center depth | Inherited effect | Count | Movement cost, off → on | Displacement, off → on | Reserve, off → on |
|---|---|---:|---:|---:|---:|
| At least 82% | Negative | 104 | 23.98 → 16.46 | 53.98 → 48.74 | 484.90 → 492.93 |
| At least 82% | Positive | 78 | 22.63 → 30.66 | 50.61 → 61.27 | 560.50 → 549.64 |
| Above 0% through 47% | Negative | 25 | 33.48 → 31.36 | 57.99 → 51.86 | 880.27 → 885.77 |
| Above 0% through 47% | Positive | 18 | 38.52 → 40.48 | 50.97 → 48.62 | 802.26 → 803.51 |

Values are means. Movement cost sums jets, swimmers, muscle work and tension. Displacement follows the unwrapped center of all cells and includes drift, shape changes and contact. Among the 104 deep starters with negative responses, 75 spent less on movement, 65 retained more energy and the median reserve difference was just +0.82. No motored deep starter died or had an observed child in these short tests.

### Two individual replays

I selected these cases after examining the group comparison. For each one I repeated the test with only the focal animal's inherited response silenced. It started with the same body, orientation, energy, neighbors and water in each run.

- **#97** had a feeding fang and two swimmers. It had no active neural tissue over the 600 ticks. With its −0.418 response it spent 5.30 energy on movement, ended 32.84 units away and retained 507.17. With the response silenced it spent 39.15, ended 50.85 units away and retained 467.12. Both stayed deep.
- **#126** had three jets, six swimmers and an active brain. With its +0.891 response it spent 45.68 on movement and reached 13.4% depth from 97.9%. Six photosynthetic links accounted for all 265.04 energy from light. It ended with 579.05. Silencing only its direct response left it at 98.2% depth, spending 1.46 and retaining 399.73. Its active response changed the opportunity to gather light. This observation cannot establish that it aimed for shore.

### Unassisted runs

In three separate 18,000-tick Chrome runs, WebGPU and three workers produced four crossings between distinct major feeding grounds via deep water, all in seed 1321. Ten of 343 departures into deep water followed a prey meal. Four returned to their earlier bank and none crossed to another. Prey supplied 0.150% of pooled gross energy. Of 1,878 recorded births, 37 had a living primary parent with some prey income and zero had one earning more from prey than from light and other food combined. The evidence supports a short-term energy tradeoff. It does not yet demonstrate reliable navigation, a reproductive advantage or sustained predation.

## Reproduction commands

The first two commands record individual comparisons. Omitting the ID runs the population comparison. The last command in the loop requires Chrome with hardware WebGPU.

```sh
node scripts/check-depth-drive.mjs --seed 1323 --id 97 --record
node scripts/check-depth-drive.mjs --seed 1323 --id 126 --record
for seed in 1321 1322 1323
do
  node scripts/check-depth-drive.mjs --seed "$seed"
  node scripts/survey-predation.mjs --habitat tidelands --scale 4 --seed "$seed" --rules 196 --ticks 18000 --travel
done
```
