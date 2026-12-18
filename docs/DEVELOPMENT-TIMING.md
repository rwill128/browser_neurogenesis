# When a body builds a new part

A body inherits a spring network and a program that can add tissue over its lifetime. Pollen can bring one from each parent. A new part can change what the animal senses, which way it can push, or whether a learned connection has a physical target. Each of these is a distinct observation.

## One instruction, several arms

![Six living meshes from the moving-water experiment, with copies of the same growth stroke in different colors](images/growth-strokes.png)

These are measured cell positions, radii and spring endpoints in six organisms from the first moving-water prototype. The rings mark flank cells. The gray cells include the older body and any material from other builds. The panels share a scale. Two details changed after this experiment. An enabled site now waits for its onset without using an attempt, and a tight cell limit cannot award the last flank to the first arm in the loop.

In the Ecosystem finder choose **Multiple arms from one stroke**, open an organism and choose **Track** on a growth site in Development. The diagram aligns the roots so that the inherited geometry is easy to read. Selecting a build highlights only the cells still present. Each arm count is a distinct direction and reflection within that single paid build. A surviving flank still counts when the axial cell has gone. **Tissue from a growth stroke** also finds single arms and fragments.

### How a stroke becomes tissue

The [Biogenesis genetic laboratory](https://biogenesis.sourceforge.net/manual.en.php) shows how rotating or reflecting a shared segment chain makes one edit affect a whole outline. [Sims’s connected parts](https://www.karlsims.com/papers/siggraph94.pdf) illustrate how a repeated part can keep a different attachment at each use. The earlier [mesh lab](../sim-server/public/mesh-lab.js) here samples a painted field. The living model borrows ideas from all three.

- A growth site carries a short curve. The body supplies a reference axis from its center toward its first off-center cell. Each copy rotates the curve and can reflect its turns. An independent angular offset can break symmetry on one copy. Each root starts on the existing outline, so an asymmetric scaffold can produce an asymmetric result.
- Up to eight copies share one to six axial steps, a pitch, width and taper. A scalar field sums contributions from the copies. Each curve contributes its strongest local segment, including round ends. A staggered sample with density at least 9/16 can add a flank cell and two real links. Even two individually weak fields can meet that threshold together. The field is evaluated during construction, with no per-organism grid to maintain.
- The instruction can mutate, stay silent, turn on, or be copied to a new site. Enabled sites wait at the instruction until the opening age. During the window the existing growth program controls the opportunities. Outside the window after onset, and at disabled sites, ordinary growth applies. An earlier halt, cooldown, injury, short lifetime or lack of resources can prevent expression altogether.
- Copies share draws from the active tissue distributions. Cells have separate physical and neural state. A stroke supplies reach and turning in place of ordinary placement parameters. Chains stop at depth eight. The 24-cell body limit, contact checks, construction price and serial maturation still apply. Cells already paid for can emerge after the window closes. A later obstruction can cost a bud and its descendants.
- A neural address retains the site, paid use, sector, step, flank, reflection and supporting material. A changed attachment can invalidate a learned transfer even if the new organ looks similar. A controlled test delivers a recognizable weight change through a direct child and a dormant pollen/seed route, while withholding it from a different support. That test checks identity and transport, leaving behavior and fitness to separate experiments.

### Moving-water census

Native WebGPU, Archipelago seed 1321, rules 79. Every 100 ticks an observer grouped live cells by organism, site and paid use. The table counts each individual once, by its largest simultaneous set of surviving copies. Brief appearances between samples can be missed.

| World | Last tick | Observed with stroke tissue | At least two copies | At least four | Most copies | Living at end, all bodies |
|---|---:|---:|---:|---:|---:|---:|
| 4× | 8,200 | 137 | 74 | 0 | 3 | 287 |
| 8× | 7,200 | 710 | 314 | 40 | 6 | 2,398 |

At the final 8× census, 96 bodies still had stroke tissue and 30 had multiple copies. This is evidence of repeated construction and loss. It does not measure an advantage for any shape. Earlier worlds keep their original growth and random streams.

## What persisted in large worlds

![Five related organisms at their recorded sizes with the matching grown jet circled](images/developed-jet.png)

All five started without a jet. At ages 279, 147, 497, 413 and 135 ticks they built one using site `site-2087-0`, the same two material references and the same orientation. Each jet appeared before the next offspring in the series arrived. The last two births involved two relatives carrying the same site. Either could have supplied it. A matching structure tells us where to look for a learned transfer. Establishing that it changed a decision requires a comparison of the controller's outputs.

![A divided spring forms a four-sided loop in successive descendants](images/inherited-loop.png)

A different family inherited a new cell between two neighbors. All four edges recurred along 11 parent-child links while the new cell's role changed. Across this run, 193 observed divisions formed a polygon. Of those, 91 had a sampled descendant with the same polygon and 29 had at least five. We tracked one shortest path connecting the old neighbors around the inserted cell, requiring every edge in each intervening birth plan. The chosen family is an example of persistence. Some bodies subsequently lost an edge as they aged.

Both runs used 8× Tidal Basin, seed 1321, WebGPU, with snapshots 600 ticks apart. The jet series used rules 28 and the loop series used rules 31. Sampling misses short lives and tissues lost between snapshots. Relatives share both genes and local conditions. These examples precede the changes below.

## Why finite programs so rarely grew

A plan could try once, wait, try a different site once and finish. A small chance per tick made a successful one-off attempt unlikely. In contrast a simple loop could run hundreds of times. At tick 6,600 in the loop study we isolated 527 plans whose owners were age 600–1,159 and had executed GROW only one to five times.

Each plan ran twice with independent growth draws. We reused those two streams for each treatment. The copies began at full charge in an empty arena with no feeding or replenishment. Only development advanced for 1,000 ticks. Site clearance, energy, chance, maturation and cooldown remained active.

|Maximum tries per visit|Copies that built tissue, out of 1,054|
|---:|---:|
|1|2|
|96|242|
|256|495|
|512|718|

Another 262 plans that had never reached GROW still failed to grow in every treatment. On 931 simple loops the average number of actual attempts rose from 466 to 885 with a 96-try limit. Less time on jumps gives a loop more opportunities as well.

To separate timing from extra calls, we compared 359 pairs of copies with naturally different sites that reached 512 calls per copy under every treatment. An experimental clock prevented the new program from trying earlier than the corresponding original call. About 90% of the calls coincided exactly. With visits of up to 512 attempts the number of pairs building matching tissue on matching material supports went from 46 to 59. Matching at least two such parts went from 14 to 24. In a separate control with two initially identical sites the material matches barely changed, from 154 to 155 among 929 pairs, even though exact site identities matched more often. These isolated trials cannot establish a survival advantage or predict how often long windows evolve.

## Rules 34

* A nonterminal GROW can inherit a limit of 1–512 eligible attempts per visit. New founders still start at one. At 80% mutation, each site has a 9.6% chance of a signed change of up to 102 attempts, rounded and clamped. At one, a negative step has no effect.
* Each eligible tick can try once. A failed energy check, chance roll or placement consumes an attempt. Active maturation, a full body and cooldown suspend execution. Payment and the first live bud or expiration of the visit advance to the next instruction exactly once. Later buds can still fail. A final GROW already repeats and ignores the limit.
* Half of GROW insertions try to copy an existing site, including its timing and pattern. A copy gets its own identity and cannot claim the old site's learned connections. Other branch targets follow their instructions through edits. Removing the target redirects to its successor or the last line.
* Each offspring starts at the beginning. A saved individual retains its current progress. Earlier worlds keep their original mutation draws and execution rules.

## Reading a run

Run `node node-harness/ecosystemCensus.mjs path/to/world.ngz`. The world and each region have a `development` record. It counts sites, nonterminal sites with longer visits, bodies carrying them, visits in progress and sites that have built tissue. Attempts, paid events, cells added and energy spent include each living resident's whole life, even before migration. The separate `sensoryHistory` counts describe current connections, lifetime updates and transfers at birth or growth. These groups can overlap.

In the first 4× WebGPU run of rules 34, seed 1321, 216 of 1,564 residents at tick 3,600 carried 224 nonterminal sites with longer visits. Of those sites, 64 had produced tissue. Bodies #879, #1563, #2197 and #2570 each built from the same 55-try site across three direct births. This establishes transmission and use. The next question is how often several different sites build a persistent, functional structure in the same family.

## Repeated differentiation from rules 37

Even when a growth instruction successfully built two new branches, the same instruction used to draw fresh cell functions for each visit and each placement attempt. In the rules 34 Bud and Crown runs, 12 observed body/site combinations showed two surviving two-cell tip chains from the same instruction. None repeated a pair of different roles in order. That is a small sample, and loss of cells or traceable origins can hide earlier structures.

A growth instruction can now gain, change or lose a cycle of one to three successful builds through mutation. The cycle reuses positions in the inherited probability distributions for cell count, construction style, cell functions, target, grip, size, link and symmetry. The same position can specify a different result when the age profile changes. A site's fidelity determines whether the pattern is expressed on a visit. A failed patterned proposal leaves a fresh retry available. Only a paid construction advances the cycle.

Placement still depends on the available anchors, space, body frame and local geometry. The two organs in corresponding slots of separate builds have different material identities. Each gets its own sensory and motor channels where applicable. An offspring can inherit experience at a matching physical address. A similar-looking limb elsewhere is insufficient.

### Paired developmental experiment

These are tests of construction under controlled conditions. Each pair used the same initial body and simulation seed with either no period or a one-build period. The chamber provided light, nutrients and an initially full reserve. Each run advanced the actual soft body, controller and water at 60 steps per simulated second until the second build matured, the body failed or time expired. Each count includes unsuccessful trials in its denominator. The measured effect requires two real tip springs on distinct original roots, with the same ordered pair of **different** functions on both branches. Mirrored copies are excluded.

|Conditions|Pairs|Two mature builds, control → cycle|Matching differentiated branches, control → cycle|
|---|---:|---:|---:|
|Sampled founder genes, 960 ticks|96|26 → 22|0 → 0|
|Full expression, 24 tries, fourfold chance scale|96|74 → 77|0 → 4|
|Same with full tip bias and continuation, depth two, no mirror|96|77 → 77|0 → 18|
|Two-slot tip fixture, guaranteed rolls, 540 ticks|128|128 → 128|0 → 85|

In the last condition, 92 controls and 93 carriers built two separately rooted chains of any composition. At seed 10 both spent 63.93 units and finished by tick 263. The control grew a jet followed by an eye and a mouth followed by a jet. The carrier grew a jet followed by an eye twice. No instruction selected those functions by name.

For each repeating parent, the experiment followed the largest change from innate to live input weight on hidden row zero for each new organ. Across unmutated offspring, 297 of 340 probes reappeared with exactly a quarter of that change. Sixty offspring matched all four. Missing material addresses cannot receive the corresponding connection. This tests transfer of particular weights. It does not establish useful coordination, natural prevalence or improved survival.

Run `node --test node-harness/tests/developmentModules.test.mjs` to exercise paid advances, placement vetoes, two-root construction, delayed neural transfer, a mixed seed and a full save/reload with live pollen. The paired seed sweeps above use broader conditions than this regression suite.

### Following a build in a living world

Choose **Built from a cyclic plan** in the organism finder. This requires payment for growth at a site that carries the instruction. **Revisited a growth phase** requires more paid builds at one site than the cycle length. Neither alone shows that the same tissues grew twice. In Development, use **Track** and choose a build to mark only its surviving cells. The colored phase letters repeat even if cells were shed. A mirror remains part of the same build. Builds without a traceable living cell can be missing from this list. The whole-site build count includes them.

On native WebGPU at 8×, seed 1321, rules 37, 231 of 4,255 living organisms carried a cyclic instruction at tick 600. Thirty had paid for a build there and none had revisited a phase. At tick 1,200 those counts were 617 carriers, 141 with a build and 11 with a return among 5,588 living organisms. For #4593, three paid builds from a one-phase site still had both primary cells. The first and third were a repulsor followed by a chloroplast. The second was two chloroplasts. This is a repeat in slot order. It does not by itself imply two independent articulated branches, inherited coordination or a selective advantage.

![Second of three builds isolated on organism 4593](images/growth-cycle-4593.jpg)

## When an instruction makes a copy

In three late 8× snapshots, 2,596 of 12,058 residents aged 600–1,099 ticks carried multiple GROW instructions. Of those, 595 had spent energy growing at least once. Only 26 had built from two distinct sites. The 24-cell limit had blocked no growth attempts in these snapshots. The runs used seed 1321 at tick 7,800 under rules 43 and tick 10,800 under rules 41, and seed 7319 at tick 19,800 under rules 38. This is a description of those cohorts. There is no target fraction of organisms that should grow.

A copy placed before a loop might run once. One placed after a backward jump might never run. From rules 46, half of the existing duplication interval puts the copy immediately after its source when the source has a successor. This can give both sites access to the same loop. A terminal source keeps the uniform insertion draw because it already loops on itself. Dispersed copies can still escape inactive code. Old jumps follow their original targets. Copying introduces no extra random draw, energy, time or chance of immediate construction.

The new site records the source address and receives a distinct identity. The two can mutate independently. They do not share a counter, a tissue assignment or a claim on learned connections. **Compare sites** in Development marks the cells still present from each instruction. A direct connection means an actual spring joins the two sites' tissues. The finder **Cells from multiple growth sites** requires living cells from at least two paid sites. Old recordings lack that finder bit. The viewer never infers copying from similar tissues or seeds.

### What changed in the trials

Across 24,000 paired mutations of 44 starting genomes from seed 2015, both versions produced 895 programs with multiple GROW instructions. Of 332 apparent copies with an unchanged expression seed, the number where both sites ran more than ten times rose from 106 to 210. The interpreter got up to 840 steps with a fixed energy ratio of 0.8. This measures access to the instruction.

Two pairs of full 4× CPU runs used seeds 1321 and 7319 through tick 1,800. Matching new copies by expression seed gave 30 candidate births under rules 45 and 28 under the new placement rule. Zero controls and two candidates paid for both sites. Both were from seed 7319. Overall, fewer offspring paid for any growth in the new runs (824 versus 848). The same-seed screen misses copies whose seed mutated. A second pass with source addresses confirmed both examples. The trials cannot establish a long-run fitness or diversity effect.

![Organism 2000 has a physical connection from the gold-ringed fang to one cyan-ringed jet](images/growth-sites-2000.jpg)

In that 4× Tidal Basin, #1656 passed both instructions to #2000 at tick 1,685, before building a jet at 1,719 and a mouth at 1,782. The child inherited a 19-try variant of the copy. At 2,100 its copy had built an attractor and three jets. At 2,191 the older site added a fang supported by one of those jets and an inherited cell. Inspect #2000 at tick 2,400 for the connection. These construction events alone tell us nothing about how well the animal could use those parts.

### A pollen cross exposes a silent instruction

**Compare sites** includes a growth sequence in live worlds and newly made recordings. **Next** identifies the next instruction when development is eligible. A waiting period, maturation, cooldown, a full body or death can delay or prevent a call. **Bypassed** is stricter. No route from the start leads to that instruction, even when both outcomes of every condition are allowed. A route alone cannot establish that the organism used it.

![Pollen donor 1556 jumps back to the first growth site at step two](images/bypassed-site.jpg)

At tick 1,447 of the 4× run above, #1556 carried a copy that first appeared in #1308. Both organisms had a jump back to step one before the copy. Across their last observations, they had made a combined 1,578 growth attempts. None could reach the copy.

The stored pollen from #1556 had both sites. The other parent #1187 carried only the original. A floating embryo combined the scaffold from #1187 with the two-site program from #1556. Its second instruction now lowered a counter. The copy at step three became accessible. The repeat period also changed from three to two builds. Substituting just the counter operation for the jump in the isolated donor program changed the number of calls to the copy from zero to 838 over 840 eligible steps. This checks access without identifying the particular genetic edit or predicting which tissues would result.

![Descendant 2112 has an emitter, an eye and two mouths produced by that copy](images/expressed-site.jpg)

The offspring #1823 was born at tick 1,457 and reached the copy at 1,460. It produced #2112 at 1,858, before its first payment at that site at 2,147. By 2,400, #1823 had built two mouths and a jet from the copy. Its child #2112 had built an emitter, an eye and two mouths. The copy survived in another branch even after #3231 lost the original. These observations trace a growth program. Inferring a learned transfer would also require matching physical addresses and neural weights.

At tick 3,600, #3172 had paid for a copy behind an energy test. At about 61.7% energy or above the test sent execution back to the first site. Lower energy allowed the copy to run. Testing only high-energy conditions would give a misleading account of its accessibility.

## How many cells can grow together?

The original age profiles allowed one, two or three cells per proposal. The physics accepted up to five, but mutation only changed how often the three initial values were drawn. With rules 47, a quarter of the existing mutations to a size weight also try to change that entry's count by one. Either direction is equally likely. Counts stay between one and five. An entry at a boundary can stay there, so the initial profiles have more room to grow than to shrink. The intervals keep their order even when two counts coincide. No additional random draw is made. Older saves keep their previous rules.

In **Development**, the build sizes are the choices at the animal's current age. Ageing can change those choices after construction. Select **Four or more cells from one build** in the finder, then select a site and a build. The rings mark surviving cells from that one payment, including mirrors. A growing bud counts when it joins the physical body. Unplaced cells and lost tissue do not count. The number of cells alone says little about whether the animal grew a long limb, a brace or multiple short tips.

![Organism 972 with one repulsor, one attractor and two emitters from a single build marked in gold](images/four-cell-build.jpg)

In 12,000 paired mutations cycling through 44 starting genomes from seed 2015 with random seeds 77323 through 89322, 2,539 changed at least one entry. Across base and age profiles, 1,680 counts increased and 1,141 decreased. A four-cell option appeared in 565 genomes. The rest of the genes and the random cursor matched the earlier rule on every pair.

In a 4× CPU run with seed 7319 through tick 4,200, 23 proposals drew four. Eight paid for all four cells, 14 built a smaller queue and one failed. At tick 1,065, #972 still had all four cells from its first build. By then its age profile offered only one, two or three.

The one five-cell proposal in this run illustrates the risk. At tick 3,303, #2163 spent 58.34 energy. An eye began growing. At 3,329, the animal lost the jet needed as an anchor for the mouth and a reference for the swimmer. The fang depended on that swimmer and a new neuron needed the jet and mouth. When the eye finished at 3,348, none of the four remaining cells could emerge. The animal had already produced two offspring. The five-cell tip in the automated test uses a deliberately constrained genome to exercise successful maturation and save recovery. It is not an observation from this run.

## Building on previous growth

An animal can add to a structure it started earlier in life. Starting with rules 67, each growth instruction has a separate inherited tendency to begin its next build on material it made during the previous one. The trait can change by mutation, survive duplication or travel in the program inherited through pollen. The child grows its own parts. The parent's physical locations and its count of completed builds stay behind.

Choose **Linked successive builds** in **Find an organism**, then **Track** under **Growth sites**. A cyan line marks a living spring between consecutive builds from this site. Pick a build to isolate its cells. A link can form through ordinary growth too. The percentage beside **Prefer previous build** describes the inherited proposal, independently of what made the connections on screen.

Each new site in the starting population draws a value between zero and one. For each paid-use number, a value derived from the site's seed is compared with that preference. Relatives with the same seed and preference can repeat the same proposal. The ordinary anchor is drawn first. Only the first attempt for the first new cell can switch to the highest surviving primary slot from the preceding build. It skips reflected copies, ambiguous origins, detached tissue and a tip already at its depth limit. Later attempts use the usual placement process. A failed visit gets a fresh retry. Energy, clearance, maturation, tissue selection and the physical joint rules still apply.

### One growth decision in the basin

In a 4× CPU Tidal Basin with seed 7319, animal #1020 inherited a preference of 86.1% from #89. At tick 708 its next value was 13.4%. The first choice changed from a neuron already at its depth limit to a shallower neuron built during the preceding visit. The world paid 36.256 energy for a jet and an eye. The jet matured at tick 766 and the eye at 824. At tick 900 the eye's measured light transmission of 0.785 reached the network. The jet had delivered 75 nonzero impulses after maturation.

In a replay omitting just this one preference, the first proposal failed the depth check. The normal retries bought a swimmer and a neuron for 36.322 energy. The swimmer grew from the original frame. As of tick 900 the new neuron had yet to emerge. On the 28 ticks when both mature motors fired, their mean absolute moment arms were 10.22 and 5.33 world units respectively. This is one example of a developmental choice changing a working structure. Tissue, location and later decisions all differed, so the comparison cannot isolate an effect on steering or establish a survival advantage.

To inspect this example, use the rules 67 build and run the command below. Open the recording containing tick 900, enter 1020 and track Site 1. The original and instrumented replays agreed on all 218,067,614 uncompressed checkpoint bytes at 900.

```sh
node scripts/run-world.mjs --out artifacts/growth --scale 4 --seed 7319 --ticks 900 --checkpoint-every 300 --keep 0 --review-every 30 --review-keep 0 --no-stdin
node --test node-harness/tests/anchorAffinity.test.mjs node-harness/tests/buildConnections.test.mjs
```

### What changed across the population

In 3,496 pairs of proposals on 437 existing poses, allowing the new preference raised first admissions at least two springs from the inherited frame from 348 to 582. The pairs that reached three or more springs went from 20 to 47. The number of paid builds changed from 2,807 to 2,815. These were detached trials using the same poses with a zero preference and with a fixed random preference for each site. They test what is possible at placement.

For living populations, sample the 4× CPU basin every 600 ticks through 3,600. Count an animal each time it has surviving mature growth. Follow the shortest spring path from each grown cell to the surviving original frame. For a free arm, start at a tip and follow unbranched, two-neighbor grown cells back toward the body.

| Observation | Rules 66 | Rules 67 |
| --- | ---: | ---: |
| Animals with mature growth across six samples | 2,707 | 2,593 |
| Spring linking consecutive builds of the same site | 310 | 323 |
| Growth reaching at least three springs from the frame | 27 | 31 |
| Free arm of at least three segments | 22 | 24 |
| Living at tick 3,600 | 2,231 | 2,375 |
| Highest living generation at tick 3,600 | 10 | 11 |

The observations include repeat sightings. The two worlds diverge after the first different placement. Long free arms remained uncommon, and these small differences in one seed do not establish a population trend. A useful next comparison follows each branch through development, damage and reproduction, including those that never reach maturity.

## A light new cell on stiff supports

![Five measured poses of the same six-cell animal. A light jet grows on two supports and diverges in the earlier solver.](images/jet-steps.png)

In a 4× Archipelago with seed 1321, organism #45126 grew a jet at tick 58,483. Its new cell weighed 0.1. Both supporting links had stiffness 1,418.97. A single recorded jet pulse followed by zero external force reproduced runaway motion within six ticks. The body was gaining energy from a numerical oscillation. It could cross several banks and throw other bodies along the way.

From rules 82, the solver estimates how quickly each mesh can oscillate. A light cell with several stiff links can need shorter integration steps even when each link looks safe in isolation. Most bodies take one step. On affected bodies, the solver repeats spring, bend, self-contact, rigid and wall calculations at shorter intervals. It applies the tick's external force over the same total time. The water, control network, motor commands, feeding, growth and reproduction still advance once per tick. The first length of a contracting spring remains the reference for muscle work. Earlier saves keep their original dynamics.

The estimate uses a bound on the linearized axial spring modes, including damping. It leaves a margin below the Verlet stability limit. The solver limits subdivision to 64 steps for pathological input. Interactions with rocks and other bodies still run once per world tick. A brief contact along a curved path within that tick can go unseen. The estimate cannot guarantee stability through every possible nonlinear contact. Check the forces, incoming velocities and structure of a fast-moving organism before assigning a cause.

### Replaying the incident

Run `node --test node-harness/tests/elasticSteps.test.mjs` to replay five captured states and isolate the jet pulse. The [fixture](../node-harness/tests/fixtures/jet-brace.json) records the poses and applied loads just before the mechanical update. The tests check the original coordinates, momentum under applied forces, unchanged water impulses, active muscle length, save continuity and the fast estimate.

In two separate native WebGPU continuations we changed only the mechanical update on existing organisms, so both sides began with the same individual and surroundings. Speed below means the largest magnitude of a cell's position minus its Verlet history, in world units per tick, sampled after each completed tick.

| Organism | Start tick | Last tick checked | Earlier peak speed | Revised peak speed | Earlier acceleration clamps | Revised clamps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| #38680 | 52,480 | 54,000 | 172.32 | 0.15 | 1,906 | 0 |
| #45126 | 58,480 | 59,120 | 169.25 | 0.91 | 923 | 0 |

The earlier #45126 was last alive at tick 59,100. The revised run used more than one step on 3,770 of 843,084 body updates in that window. Around #38680 it did so on 9,847 of 1,963,063 updates. These are incident replays. Changing early motion also changes later encounters, births and the assignment of individual IDs. Independent worlds need cohort comparisons.
