# Where does a new arm start?

A growth instruction can name the same joint on each inherited arm and turn a branch relative to the spring that reaches it. In a new world, use **Find an organism → Development → Matching joints for an enabled stroke**. Follow a match to open its exact instruction. Rings mark the starting joints. Dashed paths show where growth would head in the current pose. The preview cannot reconstruct an earlier pose, predict a growth roll or test available space.

![Organism 23, its living tissue and a preview from matching second joints](images/growth-joints.jpg)

## One family over seven births

![Eight measured poses in one unbroken parent to child chain](images/growth-descent.png)

I followed the original and copied instructions through eight direct relatives in 12× Archipelago 1337. The image uses sampled positions, radii and spring endpoints. Each panel shows a different individual at the indicated tick. The joint labels show inherited preferences. Even a paid instruction can build ordinary tissue outside its stroke window.

- At tick 1,756, #23 used the second joints. By tick 3,000 it had four new swimmers and two mouths.
- Its child #1756 acquired a copy of site-23-0 named site-1756-1. Both retained the second joint and the same angle. The two groups of cells surviving at 6,000 each contained a mouth, a fang and an emitter.
- The copy shifted to joint one in #2793. The original also changed its angle, then lost the joint preference in #3180. The copy kept its angle of about −65°.
- #5714 produced #6237 at tick 13,654. Only later, at 13,989 and 14,831 respectively, did parent and child use the copied instruction. Both paid 34.92 energy from five-cell bodies. Both had two matching roots. In both, a jet, an attractor and a neuron grew in a single chain from the same side. At tick 15,000 the parent was past its stroke window and the child's was still open.

The child could inherit the instructions before the parent's branch existed. The pictures do not show whether that branch helped either animal reproduce. These are related individuals chosen because their correspondence was unusually traceable.

## What changes in rules 164

A third of starting growth sites with a stroke receive a preference in expectation, using a separate stream. The first or second joint is equally likely. The initial angle ranges from −90° to +90°. At birth a preference can appear, disappear, move one joint at a time out to seven, or change angle on a full circle. Copies, pollen and dormant embryos carry the preference. Existing saves keep their rules.

The body must have the right number and handedness of arms and a complete path of original, living springs from the hub to every requested joint. Forks and later braces cannot substitute for that path. The heading follows each incoming spring. Mirrored arms use opposite signs, including the stroke's normal provision for varying one copy. On an incomplete match the stroke uses the existing outer-edge placement. With a complete match, a blocked tip cannot try a different attachment in the same proposal. Separate tips still face their own clearance checks. Purchased buds can wait for room during maturation. A bud follows a moving shaft and can be lost with it.

## Why leave room for both placements?

In a preliminary rules 162 replay I checked 72 two-arm proposals in 51 relatives in one region. Choosing the outer edge put both starts on one cell 12 times. Trying the second joints with the local spring angle plus the signed stroke spread on the same poses cleared 68 of 144 first tips, versus 62 originally. This gained tips on 23 occasions and lost them on 17. Both methods cleared both tips on distinct roots 14 times.

In a second test only the first eligible placement in one animal changed. #7269 went from a paid build to two blocked tips. #7468 went from two mouths and an eye on one root to three mouths and a neuron across two. The original paid 62.74, lived to tick 18,000 and had two children. The alternative paid 82.49, died at 17,946 and had one child.

Each version's filter caught just one particle. The alternative caught plankton worth 91.69. The original got 0.297 from #7215's self-inflicted thorn wound. The same particle was tracked from its creation at tick 17,483 to capture at 17,514 and delivery at 17,515. That meal covered about 3% of the filter's 10.24 energy cost. The film replay matched the original uncompressed world at tick 18,000. Such different receipts from two single catches are a reason to follow more worlds before drawing conclusions from filter intake.

## How often did the joints matter?

These counts include every stroke proposal up to tick 15,000 in two independent 12× Archipelagos. Only a proposal whose roots matched **and** for which the body paid contributes to the final column.

| Seed | Living | Furthest generation | Proposals | With preference | Complete matches | Paid at matching joints |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1336 | 2,387 | 16 | 527 | 175 | 1 | 0 |
| 1337 | 1,957 | 18 | 836 | 339 | 43 | 11 |

At tick 12,000, 132 enabled multi-arm sites carried a preference in 1336. None matched a complete frame. In 1337, 32 of 141 matched and nine were also within their age window. The finder includes matches outside the age window. A living match does not guarantee that the program will visit it again. The final instruction in particular can keep executing after all earlier sites have been passed.

Among matched inherited sites in the five samples from each run, 165 gained a preference, 155 lost one and 1,865 retained both values. Another 143 changed only the joint, 193 changed only the angle and 14 changed both. These counts include preferences on silent instructions and exclude pairs without a preference in either generation.

## Repeat the observations

Use empty directories, Chrome with hardware WebGPU and the normal adaptive controller. The census compares surviving sampled instructions at three-thousand-tick intervals and can miss entire short lives. The solver log contains the actual proposals, initial roots, placement failures and costs.

```sh
node scripts/clasp-evolution.mjs a 12 1337 15000 3000 --rules=164 > a.log
node scripts/clasp-evolution.mjs b 12 1336 15000 3000 --rules=164 > b.log
node scripts/site-census.mjs --check-pollen a/tick-*.ngz > a-census.json
node scripts/build-review.mjs --webgpu --out a.ngv a/tick-3000.ngz a/tick-6000.ngz a/tick-9000.ngz a/tick-12000.ngz a/tick-15000.ngz
```

I resumed 1337 at tick 6,000 in a separate process. All five 600-tick blocks of proposal records agreed and the complete uncompressed stream matched the original at 9,000. Wall times varied with concurrent studies. The two 600-tick blocks ending at 15,000 took 90.3 and 70.6 seconds in seed order. Use an isolated machine for performance comparisons.
