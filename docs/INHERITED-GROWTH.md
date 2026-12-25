# Following inherited growth through a family

In a new world, go to **Ecosystem → Find an organism → Development**. “Has an inherited growth sequence” includes newborns. “Living cells from two or more stages” requires surviving tissue from two different steps at one site. An animal that grew eight matching eyes in one step still needs a second step to qualify.

Open **Organism → Development**. A step shows its tissue, earliest age in ticks, attachment and current count. Click a step to locate its surviving cells. “Inherited” above the inspector still shows the body at birth. The instructions for later growth are heritable too. Worlds created before rules 213 keep their previous development rules.

## How a body grows

A growth instruction can carry a sequence. Each step names the tissue to grow, earliest age, support, turn, length, relative radius and joint stiffness. It can extend the preceding tip, return to an earlier junction or make another branch from the original frame. The existing weapon traits determine whether a predator cell expresses a fang or a thorn.

A site can address a row of corresponding tips, two sides of a bare segmented spine, or one to eight directions on the inherited outline. At growth time the animal locates those supports on its moving body. A stage that grows from the previous tip uses the tip in the same branch. Surviving arms can continue after other arms are lost. A stage cannot jump to a convenient unrelated cell when its support disappears.

The initial distribution is a design choice. Each founder or new arrival has a 75% chance of starting with a sequence of two to four steps. Roles are drawn from the tissues available in that habitat. A birth mutation can add or remove a sequence, change an individual step, change how the copies are laid out, or change the amount of variation. Sequences range from one to six steps. Some permit additional random growth after the last step. Any inherited angular variation is sampled once per individual and stage, shared across copies and reflected where appropriate.

A due stage retries every eight ticks subject to the program reaching that instruction, maturation, cooldown, energy, chemistry, available space and the cell limit. Its placement uses the current spring directions. If the proposed group cannot fit or the organism cannot afford it, the cells and joints are rolled back together. A successful build pays the usual costs. The first bud emerges and the rest mature individually. A later bud can still lose its support or fail to emerge. The paid step remains spent. A permanent obstruction or loss of all supports can stall later growth.

## Repeating a plan under controlled conditions

Run from the repository root with Node. The audit restores four independent copies of each of 176 founders on a stationary scaffold. Each has a different identity and random stream. Energy is refilled every tick for 2,000 ticks. Growth still uses the actual placement, price and maturation code. An empty sequence cannot count as a match.

```sh
node scripts/audit-development-sequence.mjs --rules 212
node scripts/audit-development-sequence.mjs --rules 213
node scripts/audit-development-sequence.mjs --rules 213 --seed 502223776
```

| 4× Tidelands | Carriers | At least two stages in all four copies | Matching timed stages within that group | Matching full growth among all 176 |
| --- | ---: | ---: | ---: | ---: |
| 1321, rules 212 | 0 | — | — | 0 |
| 1321, rules 213 | 137 | 123 | 101 | 66 |
| 502223776, rules 213 | 125 | 114 | 100 | 75 |

Matches compare the ordered cell roles, material addresses, spring supports and ages at emergence. The full comparison includes any later random growth. These counts measure consistency of construction. They do not require identical poses, sizes or behavior.

## Moving bodies in Chrome

The trace uses the actual WebGPU fluid, parallel drift and normal costs. It records the gene at birth and follows buds when they physically attach. A paid step needs at least one emerged bud to count as expressed. Each member of a reported chain must express at least two steps and carry the same complete sequence and material seed at the same site as its direct parent. The trace follows the recorded parent only. It can miss inheritance via pollen.

```sh
node scripts/trace-development-sequences.mjs --seed 1321 --ticks 3600 --floor
node scripts/trace-development-sequences.mjs --seed 502223776 --ticks 3600 --floor
node scripts/trace-development-sequences.mjs --seed 1321 --ticks 12000
```

Add `--raw` to inspect individual records. These are observations from this machine. Timing and individual IDs may diverge in other runs.

At tick 3,600 with population floors enabled, neither world had introduced any organisms. The two worlds had 172 and 217 living animals, respectively. They had funded 796 and 745 buds in sequence steps. Of those, 760 and 721 had emerged by the cutoff. Some buds could still be waiting. All four checkpoints at ticks 1,200 and 3,600 loaded and ran another 40 ticks without any physics removals.

In 1321, segmented animal #124 grew eyes on opposite sides of one section at age 135. Two pairs of chloroplasts extended the branches at 368 and 727. Dye emitters grew on the ends at 1,063.

A longer run with introductions disabled followed the four-step sequence at site 109 through two offspring and a grandchild. Each entry below gives the age in ticks when the first bud of that step emerged. Later steps grew on the matching tip of the preceding step.

| Individual | Neurons | Jets | Mouths | Chloroplasts |
| --- | ---: | ---: | ---: | ---: |
| Earliest inherited ages | 82 | 363 | 668 | 943 |
| #109 | 82 | 363 | 668 | 1,607 |
| #184, child of #109 | 242 | 507 | 732 | 943 |
| #223, child of #109 | 90 | 443 | 812 | 2,479 |
| #267, child of #223 | 82 | 411 | 716 | 3,335 |

The same instructions can start with different numbers of surviving supports. The first three individuals grew four, three and five neurons respectively. The recordings compare animals at the same age through 1,434 ticks, so only #184 reaches the fourth step on camera.

Across all 12,000 ticks, 592 individuals began a sequence. Of those, 310 expressed two or more steps at a single site, including 253 born during the run. The world saw 1,004 births, 644 deaths and no physics removals. It ended with 536 living animals. Reloading that save and continuing to tick 12,040 preserved the sequence data.

The longest observed chain was #16 → #182 → #244 → #292 → #351 → #412 → #567. All seven grew emitters, then feet on the emitters, then repulsors from the birth frame. The first six also grew a second set of repulsors. The inherited frame class changed from bilateral to freeform at #244. The timing and number of surviving copies varied.

For site 109 specifically, 74 individuals carried the identical sequence and material seed by the cutoff. Of those, 29 expressed at least two stages and 19 reached all four. These totals include the original animal, those that died, and newborns that never had time to reach a later step. They cannot establish that this sequence was beneficial. A fitness comparison needs matched siblings in similar conditions and time to reach the same ages.
