# Can a pair of fangs become a jaw?

At tick 14,629 in a 4× Archipelago, two teeth of #1453 took energy from different cells of #1237. They fed together on eight ticks in a 192-tick recording. The fang at site 1 had three supports, including a triangle. The fang at site 5 had a single joint.

![The two fangs marked on the animal at tick 14,629, beside their measured extension histories](images/paired-fangs-1321.jpg)

The two inward contact normals were 134° apart. The teeth themselves pointed only 45° apart. Their bases moved 0.023 units closer over the step, from a gap of 7.061 to 7.038 units. Curved prey surfaces can produce opposing forces even with two forward-facing teeth. This was a **paired bite**. We have yet to establish an evolved jaw.

## Follow the family

![Four successive body plans in the same family, from the acquisition of a third fang to two mouths and a single fang](images/fang-family-1321.svg)

Site 5 changed from a repulsor to a fang in #1234. Its offspring #1453 kept all three teeth. The joint layout and rhythm genes stayed the same while the retraction bias changed from 0.637 to 0.625. The animal had an eye and no neuron. It had taken 979 energy from prey and 1,991 from light by tick 15,000.

Pollen from #1568 fertilized #1453 at tick 15,382. A seed traveled a net 606 world units and sprouted as #1942 in Deep basin 1 at tick 15,726. The nine sites and nine connections survived the cross. Four sites changed tissue, including two fangs that became mouths. By tick 18,000 the offspring had taken 140 energy from prey, 139 from loose food and 215 from light. It had no offspring yet. The region change records movement between named areas. Whether these populations regularly exchange genes needs a longer record.

## What changed in rules 153

Start a new world and open **Ecosystem → Find an organism → Fangs and defense → Fang on a triangle**. Select an animal and open **Organism → Fang mechanics**. The two neighboring cells forming a triangle are also connected to one another. An animal can resist recoil without a triangle. The finder also lets you isolate self-injury, retraction, worn edges, root strain and toxin. Existing saves keep their previous rules.

- **Recoil.** The existing impact solver applies one impulse to the contacting tissue and distributes the reaction through the cells that aim the tooth. A new local calculation estimates how much the socket flexes under that impulse. It uses the current directions, length, thickness and stiffness of the supports. An off-center impact twists the root. A thick link in line with a hit can carry more of its load than a sideways link. No shape gets a multiplier just for forming a triangle.
- **Wear and repair.** A gold zigzag marks root strain. Pale scratches mark edge wear. Both reduce the fang's ability to feed. Mechanical work and penetration wear the edge. Wear also makes it harder to cut a coating. Repair spends reserves at the fang itself, and a fully retracted edge sharpens up to four times as fast as an extended one. The underlying springs remain intact. Root damage is a reversible loss of function.
- **Own tissue.** The first cell or filter in the way can be the animal's own. Only a closing impact does work. An open self-strike drains the cell it punctures, even when the animal is full. It gives no meal, predation credit or positive feeding feedback. Armor absorbs work first. An animal can tear its own food filter. The detached food reenters the environment.
- **Control.** A heritable resting bias combines with a motor command. Individual teeth can move on different clocks, respond to contact and use the direction of eye signals. Adaptive rhythms share a learned correction when neural tissue is active. The neural controller has separate outputs for each fang. Moving costs local energy. Holding a position is free. Fully withdrawn teeth and teeth with no usable support direction cannot strike tissue. Core collision remains physical. Seed feeding still requires a compatible seed and scales with extension.
- **Toxin.** Some animals pay to stock defensive chemicals locally. A puncture releases a finite dose that can enter a biting fang, including the animal's own. A lime center marks an exposed tooth. Inherited resistance carries an upkeep cost and works best on a well-supplied tooth. Toxin dissipates with time. This is a contact defense, separate from dye in water.

## Separate a single hit from its consequences

Matched replays preserve the initial positions, response velocities, random state and payment at the named hit. Each intervention affects only that hit. Future contacts, wear and energy costs evolve normally.

| 4× Archipelago | Event | Result |
|---|---|---|
| Seed 1322, tick 3,412 | #215, fang 12 struck #93 for 36.95 energy on one support | Strain reached 89%. Toxin disabled the tooth at the end of that tick in both runs. After 60 ticks activity had recovered to 1.5% with fatigue and 19.8% when just this shock caused no fatigue. The fang took no more food in either 180-tick window. |
| Seed 1322, tick 6,430 | #367, fang 6 struck its own cell 16 on a folded limb | The target lost 23.54 energy. Five supports carried the reaction. The fang incurred 2.26% additional strain and did another 94.61 energy of self-injury in 180 ticks. |
| Seed 1321, tick 6,198 | #349 punctured #249 for 40.90 energy | Blocking only that dose from binding let the same tooth take another 146.72 energy from #249 over 180 ticks. With the toxin it took 125.39. Both animals survived both runs. |

The first two impacts differed in force and geometry. Their strain values cannot isolate the effect of a fifth support. A controlled contact test changes stiffness at fixed pose and velocity. The impulse and initial payment stay identical and the stiffer support incurs less fatigue. A separate U-shaped fixture verifies that two opposing teeth can physically bite the same cell. No such fixture is seeded into a world.

## Do the supports persist?

Each control omitted **only** root fatigue. It retained full recoil, edge wear, toxins, retraction, self-injury, fluid and soft-body dynamics. Each pair began with the same world seed and adaptive rhythms. The census at 18,000 ticks counts each individual once per column. The two percentage columns use different denominators. One looks at individuals with a live fang. The other reads individuals whose inherited plan contains a fang.

| 4× seed | Fatigue | Living | Highest generation | Triangular fang support in live mesh | In inherited plan |
|---|---|---:|---:|---:|---:|
| 1321 | On | 665 | 15 | 457/535 (85.4%) | 498/553 (90.1%) |
| 1321 | Off | 723 | 15 | 360/585 (61.5%) | 365/591 (61.8%) |
| 1322 | On | 602 | 17 | 112/186 (60.2%) | 121/138 (87.7%) |
| 1322 | Off | 616 | 16 | 61/126 (48.4%) | 64/69 (92.8%) |

The live difference had the same sign in both seeds. The inherited difference reversed on seed 1322. Growth, lost tissue, drift and shared ancestry can all move these fractions. Closely related animals do not supply independent replicates. The results warrant more seeds and longer follow-up before claiming selection for bracing.

The standard 4× runs produced 519 and 69 same-tick payments by pairs of fangs on a common victim. On seed 1321, seven pairs passed a stricter screen for inward contact normals at least 120° apart and five of those also had closing bases. Replaying ticks 12,001 through 15,000 on seed 1321 captured all seven of these contacts among 127 paired bites. Zero had opposed tooth axes. The uncompressed world at tick 15,000 matched the uninterrupted run byte for byte. The updated audit separately counts the directions of the actual axes. A candidate must also have both axes facing each other, at least 120° apart, to qualify for further study. A passive squeeze could still qualify. Test repeated opening and closing on multiple prey and compare with the animal's motor drive disabled before drawing conclusions about control.

In an independent 8× Archipelago on seed 1324, 271 of 322 fang-bearing animals had a live triangle at tick 18,000. There was just one same-tick pair and no opposing contact. The local and whole-body energy totals agreed to within 0.000001 at every 600-tick census in all five worlds through that point.

## Reproduce the measurements

Use Chrome with hardware WebGPU and the repository's Playwright dependency. Use fresh output folders for the population experiments. The runs use the ordinary parallel water solvers. The scripts install measurement callbacks in separate worlds. The unstressed control is an experimental override that must be reapplied when resuming a control.

```sh
mkdir -p artifacts
for seed in 1321 1322
do
  for mode in normal unstressed
  do
    node scripts/jaw-evolution.mjs "artifacts/$mode-$seed" 4 "$seed" 18000 "$mode" 3000 > "artifacts/$mode-$seed.log"
  done
done
node scripts/jaw-evolution.mjs artifacts/large-1324 8 1324 18000 normal 6000 > artifacts/large-1324.log
node scripts/replay-fang-pair.mjs artifacts/normal-1321/tick-12000.ngz 1453 1 5 14540 14731 > artifacts/pair.json
node scripts/replay-fang-impact.mjs artifacts/normal-1322/tick-3000.ngz 215 12 3412 87 180 > artifacts/impact.json
node scripts/replay-fang-impact.mjs artifacts/normal-1322/tick-6000.ngz 367 6 6430 86 180 > artifacts/fold.json
node scripts/replay-fang-toxin.mjs artifacts/normal-1321/tick-6000.ngz 360 180 .05 > artifacts/toxin.json
node scripts/record-basin.mjs --resume artifacts/normal-1321/tick-12000.ngz --follow 1453 --camera follow --start 2540 --span 66 --ticks-per-frame 1 --fps 24 --seconds 8 --width 1280 --height 800 --out artifacts/paired-bite.mp4
```

The matched browser timing alternated the preceding build, current build, current build and preceding build. Chrome on M5 Max ran 8× Archipelago at 4× speed for at least 420 ticks per sample, with WebGPU and three helpers. Current runs measured 49.4 and 45.3 ticks/s. Preceding runs measured 36.5 and 42.9. Background worlds were running and the populations diverge. These short measurements check for a gross startup slowdown. They cannot establish a speedup or predict mature-world throughput.
