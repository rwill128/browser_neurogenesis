# What changes when a bud has to try a second location?

A bud may need to try several angles and attachment points before it can fit. In a 4× Archipelago with seed 1321 under rules 146, #94 grew a mouth at tick 1,209. Its seed offspring #196, with pollen from #186, grew an attractor at the same place in the development program at tick 1,807. Both programs started with the same role choice. The parent needed a second placement attempt. That changed the role as well.

New worlds use rules 147. When the inherited pattern is active, each slot keeps its first draws for cell type, target of an eye, presence of a gripper and neuron size through the whole placement search. A growing arm can try a different anchor or direction. Edge properties, symmetry and branching keep their original treatment. All spatial checks and costs still apply.

The same draw can produce different cells at different ages or after the inherited distribution changes. A failed proposal can still lead to a fresh visit. Site fidelity still governs how often an organism follows the pattern. Periodic builds already reused these draws. Mirrored tissue and strokes retain their shared choices. Older saves keep their original rules.

## Eight runs through tick 6,500

[Full counts and world hashes](data/placement-roles.csv) cover seeds 1321, 8053 and 9461 at 4× and 6113 at 8× in Archipelago with WebGPU water. Count ordinary primary buds that actually emerged. Leave out mirrors and strokes to avoid treating one repeated choice as several independent events.

| Measurement | Rules 146 | Rules 147 |
| --- | ---: | ---: |
| Heritable nonperiodic slots that required more than one placement attempt | 276 / 450 | 300 / 498 |
| Of those, final tissue differed from the first draw | 239 / 276 | 0 / 300 |
| Corresponding slots with the same role in direct parent and child | 62 / 183 | 120 / 233 |
| Same role when both used an inherited pattern | 54 / 103 | 106 / 116 |
| Same role and same material address | 33 / 183 | 47 / 233 |
| Same role when the child grew a jet or swimmer | 15 / 34 | 15 / 44 |
| Same role when the child grew a neuron | 1 / 16 | 5 / 14 |
| Living at the cutoff | 499 | 441 |
| Births in the four runs | 772 | 700 |

The first draw is the role the slot's inherited quantile would select from that visit's active distribution. A geometric rejection can occur before the simulation evaluates the role. The observer computes that first choice without consuming a random draw. In the earlier runs, 88 of the 103 patterned pairs agreed at that point. Only 54 agreed by the time they grew.

For direct offspring, pair a site, paid use number and slot only if the parent grew it before the birth. The parent may have lost the cell since then. Exclude crosses because their frame, growth program and neural source can have different donors. The material address further checks the joint type, orientation and support ancestry. Neural inheritance still requires its own matching channels.

These are different populations after the first changed choice. Repeated cells within families share ancestry. Overall role agreement rose, while the fraction for motors fell. Three of the four worlds ended with fewer living organisms. This experiment establishes more repeatable differentiation inside a placement search. It cannot establish an advantage for complex shapes or lasting lineages.

Run `node scripts/audit-placement-roles.mjs artifacts/placements` with native WebGPU available. It writes the observations there and prints the CSV. Use `--summarize-only` to recompute the table from those observations.
