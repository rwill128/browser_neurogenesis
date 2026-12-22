# What a fang can eat

Checkpoint 458, rules 178. Start a new world. Old worlds keep their original mechanics. The **Feeding** section of **Find an organism** can select a living animal that has ever eaten live prey, one whose lifetime prey intake exceeds light and food combined, or one that drew energy through a lodged fang within the last 60 ticks. The last filter needs observed bite history. Recent bites includes the amount drawn while lodged in the total received.

## Why so few meals?

In an archived 8× Archipelago at tick 48,000 (rules 177, seed 3396761542), 91 of 571 living bodies still had a feeding fang. Only 19 of those had ever drawn from another animal. Across the run, prey supplied 0.332% of gross intake.

In a separate 4× Archipelago (1321, ticks 3,601–7,200), 2,320 contacts on other animals yielded 1,104 impacts, 191 breaches and 112 transfers. Each tooth counts once per tick, so a single encounter can contribute repeatedly. Of 340 contacts where extension increased, 165 did no work. Extending the fang cost energy, but the impact calculation saw only body movement and rotation. A tooth that caught in a wound also lost all ability to feed until it came out.

## What changed

- An extended tooth can press against the first surface obstructing it. Its travel per tick is bounded by the obstructed length and by 0.52 divided by the square root of axial compliance. Tissue activity and angle limit how much reaches the contact. The motor pays normal impulse times added closing speed divided by 0.1, from the opening reserves available at the fang. It feels recoil and pays even if the armor holds. A limb that folds into the path can take the hit. Thorns get no motor.
- A tooth still seated in the original cell can withdraw up to a quarter of its remaining local reserve per tick. Depth, anatomy, tissue power, dyes, fouling, surface defenses and available storage limit the draw. The tooth cannot open a second wound while seated. Pulling free ends the transfer. Circulation can replenish the wounded tissue or feed the attacker through it.
- The pressure and flow constants are model choices. Reach, prey selection, controller, shell strength and the supply of light and food stayed unchanged. A separate longer reach trial increased injuries to folded limbs and was discarded.

## Matched encounters

In 4× Archipelago 1321 at tick 59, #140's fang was separating from #124's eye at 0.0292 units per tick. The socket added 0.0986 inward, spent 0.0161 energy and took 37.33 through an already worn patch. Disabling pressure for that pair left the eye untouched through tick 63.

In the same world #112 lodged a fang in #127's leaf at tick 15. It drew 32.81 over 22 lodged ticks. By tick 60 #112 had taken 141.21 overall versus 117.39 with only the ongoing draw disabled. Subsequent strikes had less available. At tick 33 the leaf worked at 74.7% power versus full power in the control. The two effects can change both the immediate meal and later opportunities.

## Whole worlds

Parallel WebGPU, three workers and Adaptive rhythms. Each row compares rules 177 → 178 from the same seed. Populations diverge after the first changed interaction. Gross intake counts light, food including seeds, and energy transferred by fangs, including animals that died. A transfer recirculates existing energy. The percentages measure diet, not net production. Self-wounds include thorns and fangs. Outside family excludes parents, offspring and shared parents, including pollen. It can include distant relatives.

| Habitat and seed | Ticks | Prey share | Living animals that ever fed on prey | Prey energy from outside family | Energy lost to self-wounds |
| --- | ---: | ---: | ---: | ---: | ---: |
| Archipelago 4× 1321 | 18,000 | 0.263% → 0.540% | 18/288 → 12/319 | 4,139 → 3,107 | 13,946 → 4,709 |
| Archipelago 4× 4093 | 18,000 | 0.209% → 1.280% | 27/582 → 91/573 | 4,977 → 27,453 | 420 → 6,413 |
| Archipelago 8× 3396761542 | 12,000 | 0.279% → 0.539% | 18/326 → 36/439 | 1,836 → 5,196 | 3,340 → 4,622 |
| Tidelands 4× 1321 | 18,000 | 0.174% → 0.182% | 15/485 → 14/381 | 3,103 → 3,505 | 1,213 → 7,688 |

Tidelands gross prey intake actually fell from 4,950 to 4,856. In the strongest response, Archipelago 4093, none of the 91 living animals that had fed on prey got a majority of their lifetime intake from it. This evidence supports occasional feeding in some environments. It leaves the persistence of predators unresolved.

## Does feeding on prey persist?

Across the two 4× Archipelagos we included every birth through tick 16,200, keeping early deaths in the denominator. We measured gross intake at ages 1–600, 601–1,200 and 1,201–1,800, using only completed windows. Under 177, zero of 1,853 had a majority from prey in any window. Under 178, four of 1,890 did. None repeated it in adjacent windows. Two still qualified after removing close family income and subtracting all energy lost to bites. Neither had a child enter the world at parental ages 601–1,800.

The other two were #299 and its child #351 in 1321. Each animal's entire lifetime prey intake came from its own parent. In its first 600 ticks #299 took 530.80 from #278 and 292.63 from sunlight. At ages 1,201–1,800 #351 took 427.59 from #299. It had already contributed pollen to #400 by age 993. A child's admission may precede a meal or follow a parent's death.

We reran to tick 9,000 with just one direction of this interaction changed. In every run #299 was born at tick 6,948.

| #299 biting #278 | Prey in first 600 ticks | Total prey by tick 9,000 | First child entered |
| --- | ---: | ---: | ---: |
| Ordinary | 530.80 | 1,385.51 | 8,679 |
| Disable pressure | 0 | 0 | 8,135 |
| Disable the draw while lodged | 436.72 | 1,137.08 | 8,735 |

Pressure enabled the meals in this encounter. The first child arrived earlier without it. Removing a force changes movement and subsequent encounters as well as intake. This comparison cannot isolate the value of calories or establish intentional pursuit. A useful next test is whether an animal locates a second victim outside its immediate family, and whether it still does so with the relevant eye signal withheld.

## Reproduce

Run from the repository root with hardware WebGPU in Chrome and playwright-core available to sim-server. Each command starts its own browser. The first emits one JSON line per interval. The second checks directed prey transfers against body counters including deaths. Save paths must be new.

```sh
node scripts/survey-predation.mjs --seed 4093 --habitat archipelago --scale 4 --rules 178 --ticks 18000
node scripts/survey-prey-cohorts.mjs --seed 4093 --scale 4 --rules 178 --ticks 18000 --save cohort.json
node scripts/survey-prey-cohorts.mjs --summarize cohort.json
node scripts/survey-prey-cohorts.mjs --seed 1321 --rules 178 --ticks 9000 --omit pressure/299/278 --save pressure.json
node --test node-harness/tests/bitePressure.test.mjs node-harness/tests/preyCohorts.test.mjs
```

Repeat the first two with rules 177 for the baseline and change seed, habitat, scale and duration as in the table. The cohort script covers Archipelago only. For the last pair comparison use draw/299/278 or omit the --omit option entirely. The raw records contain the three age checks, parent links, death and final intake.

Tests exercise recoil and cost on failed hits, contact across the wrap, pressure at oblique angles, depletion, release and reloading during a live puncture. Separate development probes checked 66,856 powered impacts for work and momentum balance and 50,000 encounters for energy accounting. A browser replay at tick 33 showed #112's 24.84 from the lodged fang within its 123.22 total. The clips and raw runs are local in artifacts/predation458.
