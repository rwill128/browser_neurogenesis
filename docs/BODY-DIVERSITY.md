# What survived in the crowded bay?

The 4× Archipelago in Chrome had reached generation 82. At tick 110,361 there were 4,809 living animals. The save identifies rules 150, Adaptive rhythms and seed 1321. It predates [local energy spending](LOCAL-ENERGY.md). The measurements below used copies of that save. Restarting from the same seed under newer rules will produce a different population.

## Two regions, one recurring combination

| At the save | Sheltered bay 5 | Deep basin 2 | Whole world |
| --- | ---: | ---: | ---: |
| Living animals | 2,634 | 1,979 | 4,809 |
| Three or four cells alive | 2,224 (84.4%) | 775 (39.2%) | 3,098 (64.4%) |
| Eight or more cells alive | 7 | 31 | 39 |
| Inherited eight or more cells | 0 | 19 | 20 |
| Inherited both a fang and a chloroplast | 2,164 (82.2%) | 1,783 (90.1%) | 4,119 (85.7%) |

Of those 3,098 small animals, 3,043 had inherited three or four cells. Most started small. The 441 mixes in the panel count distinct lists of inherited tissue types, ignoring order, geometry and frequency. In the bay, two mixes alone accounted for 1,118 animals. Both included a fang and a chloroplast. One had another fang, the other a swimmer. In the basin the most common mix had four fangs and a single chloroplast.

**Two ways to get big already work.** In the basin, #93744 inherited six cells, added nine and had four recorded offspring. Three living children with it as the first parent had inherited six cells each. In a separate line, #95894 → #96836 → #97733 → #98535 all inherited nine cells, spanning generations 79–82. One fang gave way to a repulsor between the first two generations. Use the Family button in the offline census to inspect the parents and offspring that were alive together.

## Are expanding mutations available?

In a control each of the 176 starting animals contributed exactly one direct descendant per generation for 82 transmissions. The normal constructor, mutation and blueprint viability checks ran. This removes placement, competition, sexual mixing, growth, aging and differences in fertility. Of 14,432 transmissions, 1,707 enlarged the inherited frame and 737 shrank it. The median grew from 10 cells to 21, with 170 of 176 lines at eight or more. This is a test of what the constructor can generate. It does not reproduce the conditions of the mature bay.

## Follow the newborns

In a separate WebGPU copy, observe all admissions over the first 1,000 ticks, then give each animal 1,500 ticks of follow-up or until death. Include deaths in the denominator. Count each recorded child while the parent lived, including pollen parenthood and successful germination. These are short-term results. Unhatched seeds, later descendants and offspring admitted after parental death can change the comparison.

There were 1,423 direct births and 73 germinations. The table groups direct births by inherited organs. Any other tissue is allowed in every row.

| Inherited organs | Newborns | Alive at 1,500 | Recorded at least one child |
| --- | ---: | ---: | ---: |
| Fang and chloroplast | 1,132 | 918 (81.1%) | 420 (37.1%) |
| Fang without chloroplast | 221 | 108 (48.9%) | 64 (29.0%) |
| Chloroplast without fang | 66 | 53 (80.3%) | 7 (10.6%) |
| Neither | 4 | 0 | 0 |

Light collection looks useful for surviving the interval. Animals with both organs also often produced a child. Location, ancestry, energy at birth and other tissues differ between groups. Isolating these effects requires paired experiments.

| Direct newborns | Three-cell plans with a child | Four-cell plans with a child | Five-cell plans with a child |
| --- | ---: | ---: | ---: |
| Sheltered bay 5 | 193 / 666 | 18 / 70 | 8 / 27 |
| Deep basin 2 | 24 / 104 | 43 / 131 | 70 / 222 |

Exactly 67 direct children inherited more cells than their parent’s plan and 67 inherited fewer. The larger mutants had lower survival (39 versus 50) but recorded more children (32 versus 20). Of 1,406 parent-and-tick groups, 1,389 produced one direct child and 17 produced two. Only six pairs differed in frame size. Five of six on each side survived. This is too little paired evidence for a universal size effect.

Several mechanics warrant controls. A single aligned joint gives a fang [full geometric reach](../sim-server/public/full-sim/js/classes/livingSurface.mjs#L58). [Passive fangs](../sim-server/public/full-sim/js/classes/SoftBody.js#L4545) pay cellular upkeep with no separate activation charge. Extra tissue adds [maturation time](../sim-server/public/full-sim/js/engine/germline.mjs). A direct birth transfers [39% of the parent’s current capacity](../sim-server/public/full-sim/js/classes/SoftBody.js#L6125) regardless of the child’s actual size. A three-cell parent sends 117 energy units to either a three-cell or a four-cell child. The extra cell shares the same grant. Test provisioning by child mass with matching parent debits and compare delayed construction. Simply allowing a bigger brood in theory may do little given how rarely this population successfully places two.

## A new reason to grow arms

![The real four-cell plan of animal 96398 and its later ten-cell mesh with a dashed hypothetical filter between the mouths](images/filter-96398.png)

At tick 110,423, the gold mouths of #96398 were 28.9 world units apart. The particle in the diagram missed every cell. We measured whether it touched a hypothetical straight filament. The animal and particle positions, tissue types, radii and spring connections are from the feeding pass. The dashed filter is a proposal.

Over 480 ticks, the probe observed each feeding pose before a meal. It considered mouths with some power and animals with storage space. It counted a particle once in the existing processing order, skipping previously paid particles within the window and any disk touching the animal’s own cells. It tried a mouth-bearing joint first, then a gap between mouths that had no direct joint.

| Where the particle touched the test line | Distinct particles | Later eaten at least in part by the same animal |
| --- | ---: | ---: |
| Along a mouth-bearing joint | 151 | 79 |
| In the gap between separate mouths | 15 | 0 |

Of those 15, **13 occurred on #96398 alone**. The probe sampled instantaneous poses. It did not simulate membrane sag, interference from other animals or obstacles, collection, energy transfer or added drag. Particles still in the water at the end could be eaten later. The result identifies a test case, with no evidence yet that filtering would support a population.

## A testable cycle of attacks and defenses

**Follow-up.** [The filter experiment](FILTER-MEMBRANES.md) implements the two-mouth design in rules 152. It includes the three-way replay of #96398, a second test on an evolved family and a separate check of placement and provisioning.

The [Biogenesis Color Mod guide](https://sourceforge.net/projects/biogenesiscolor/files/) describes how Lime favors isolation, Forest profits from contact, and some strikes leave the attacking Olive segment weakened. The useful idea here is that what worked a moment ago can change the next encounter.

1. **Filters and currents.** Let a heritable secretion form a porous strand between feeding fringes. A short, affordable tuft can catch food on one joint. Separating arms increases the span. Flow loads the actual endpoints. A take depends on interception and transport to a working mouth. The same food cannot pay two animals. Test whether anchoring and active spreading help.
2. **Raiders and theft.** Let fangs cut loaded strands where they touch. Release the trapped particles into the current. A mouth nearby can steal them. Crowding around a successful filter may favor small grazers and raiders, including animals that never made a cut.
3. **Defense with a weak point.** A sticky strand could foul a passing fang. Repeated cutting should wear the attacker, and an emitter near the edge could protect it with the existing cyan chemistry. Amber reduces mouth intake, so a neighboring emitter could obstruct a filter while leaving a raider’s fang effective. A saturated strand adds drag, can tear and must be rebuilt. Use visible bowing, loaded particles and recoil on rupture to show the outcome.

These were the original experimental designs at checkpoint 365. [Dye chemistry](DYE-CHEMISTRY.md) already exists. Start with the same animal and current, comparing a functioning filter, an equally costly strip that creates drag without catching food, and the original animal. Then vary the frequencies of the resulting forms across seeds. Look for a rare form gaining ground against the resident population and losing that advantage as it becomes common. Measure descendants, energy sources, span, branching and survival through maturity. Preserve the possibility that a compact organism wins.

## Repeating the study

Use a local WebGPU checkpoint, Chrome and playwright-core. Set `SAVE` to the path of the .ngz file. The census is a self-contained HTML file and requires a fresh output name. The saved world stays local.

```sh
node scripts/body-census.mjs "$SAVE" bodies.html
node scripts/neutral-frames.mjs 150 1321 82 > control.json
node scripts/track-littermates.mjs "$SAVE" 1000 1500 > tracked.json
node scripts/summarize-littermates.mjs tracked.json > summary.json
node scripts/audit-filter-spans.mjs "$SAVE" 480 > spans.json
node scripts/record-basin.mjs --resume "$SAVE" --camera follow --follow 96398 \
  --span 61 --ticks-per-frame 2 --fps 24 --seconds 5 --width 1280 --height 800 \
  --metadata fan.json --out fan.mp4
```
