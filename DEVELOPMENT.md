# Browser Neurogenesis development brief

The project aims to make evolution compelling to watch and investigate in enormous, active worlds. The question guiding development is how behavior, anatomy and ecology shape each other over generations. A release or a passing benchmark is a checkpoint in this work.

## What the simulation must make possible

- **Scale.** Keep the whole population alive and interacting, including outside the camera. Measure real occupancy, simulated time per second, throughput, memory, tail latency and movement between regions. Separate the number of live organisms from available space.
- **Learning.** Give individuals sensory input, internal state, a choice of motor outputs and the ability to learn across sequences of actions. Make neural capacity inheritable and metabolically costly. Allow a portion of acquired behavior to transfer to offspring independently of inherited anatomy and lifetime state. Compare against frozen and nontransmitting controls using the same seeds and trials. Changing weights alone is insufficient evidence.
- **Open-ended morphology.** Let a developmental program grow and remodel physical structures throughout life. Compare juvenile, mature and aging forms. Sensor placement, thrust, stiffness, feeding geometry and grip should matter physically. Do not assign a hunting strategy to a jaw, or a preferred behavior to an organ.
- **A physical world.** Include fixed and drifting obstacles, shelter, current, attachment and release. Show what happens when a body actually pushes against or clings to a surface.
- **Reproduction and dispersal.** Explore pollen-like carriers, compatibility, two-parent recombination, drifting dormant propagules and germination. Trace both parental contributions, distance carried by water, survival to germination and the success of new colonies. Keep the cost of reproduction and the risks of dispersal visible.
- **Observation.** Make the dynamics legible at continent, colony and individual scale. Follow individuals and descendants, compare anatomy and learned behavior, and record real runs. Distinguish illustrative detail, inherited potential, measured behavior and controlled experimental results.

## Working method

Preserve a playable version while testing more ambitious mechanisms. Keep any simplified experiments identified in the interface and separate from claims about physical or learned behavior. Do not fill a declining world with hidden immigrants. Verify outcomes in the browser and with reproducible comparisons across seeds, including adverse conditions.

Commit and push tested checkpoints to the `evolution-observatory` branch. Verify the remote tree and keep the prior history accessible. Keep `main` and the deployed site unchanged unless requested. Document the result, the limitations and the most important unanswered question for each checkpoint. See [the initial observations](docs/OBSERVATORY.md) for the original baseline.

## Ecological success criteria

Measure successful reproduction over many cohorts, divergence and coexistence after a bottleneck, spatially distinct ways of life, and changes in behavior within a lineage. Even descendants of a single survivor may diversify repeatedly. Ancestry is useful for reconstruction. The number of original ancestors left is not a measure of evolutionary success. Compare many seeds over long periods and observe recovery after disturbances. An occasional sweep or extinction is a useful outcome. Persistent collapse to the same strategy across runs is a signal to investigate the environment and tradeoffs.

Allow long periods of simple life. Abundant photosynthesis or a decline in inherited neural tissue can be entirely plausible, especially when useful neural control depends on several complementary structures and many generations of learning and selection. Set no target proportions for complexity, neurons, diets or body plans. Keep observations separate from diagnoses. Measure when a heritable capability first appears, how often it is lost and regained, and the survival and reproductive consequences in different environments. Distinguish developmental potential from injury, aging and expressed anatomy. Test that evolution can reach a capability before interpreting a long wait for it. Do not subsidize the outcome.

Use the [trait accessibility experiment](docs/TRAIT-ACCESS.md) to distinguish slow evolution from an unreachable trait. Preserve old saves with their original simulation rules when changing the model. Label deliberately reduced experimental fixtures and confirm ecology in full worlds.

Explore emitters as physical organs whose secretions move with the fluid and can change chemical exposure, visibility, signaling and the emitter's own surroundings. Feed sensed conditions, proprioception, contact and feedback into the controller. Test for acquired reactions to these signals with matched controls. Do not assign fixed meanings like danger or food to a color. Look for interactions between mechanisms, including shelter that changes both visibility and the settling of seeds.

## Fidelity takes precedence over real time

Scale the original continuous physical simulation. Every creature at every distance keeps its mass points, deformable springs, neural state, physical controls, aging and reproduction. Food, fluid, force and contact remain active outside the viewport. Keep useful broad-phase acceleration, GPU compute and renderer culling. Never replace organisms with a lattice, proxy agents, regional population estimates or an easier interaction model to hit a count. Report the actual number of simulated bodies, points, springs, particles, field cells and ticks. Slower time is acceptable. Record complete simulation runs for smooth later viewing and distinguish a visual playback from a resumable world save.

Use the [branch audit](docs/BRANCH-EVIDENCE.md) for turnover, continued births on each side, robustness to a single loss, and confirmed pairings. A form can persist after its original members die or its comparator changes. A count of inherited differences alone cannot establish an ecological niche or a species boundary.

## What should emerge

Do not define a menu of behaviors or mix predefined strategies. Selection acts on inherited development, neural structure, plasticity and physical capabilities. Individuals should be able to discover sequences of actions from observations, memory and the consequences of previous actions. Instead of declaring a creature a hunter or a grazer, observe trajectories, sensory histories, energy sources, shelter use, movement against the current, mating and responses to other organisms. Look for behavior we did not anticipate. Test whether learned changes actually help in unfamiliar variations of a task, and whether descendants benefit from the learned component when separated from innate weights.

A founder ID is a genealogy label. It says little about evolutionary diversity. Preserve ancestry through *both* parents, including delayed germination after a parent dies. Investigate divergence within families, hybridization across families and convergence between unrelated groups. Track whether inherited differences persist across reproductively successful generations, whether contemporaneous populations still exchange genes and where they live. Distinguish parallel branches from replacement of one form by another. Show the evidence behind each inferred split, its history and uncertainty. A mutation, a new label or a count of body types does not establish speciation. Inference is for observers only and must never decide who mates, what an animal does, or which form survives.

For each work session, check the live goal, latest user direction, repository status, tested checkpoints, and new evidence. Continue the highest-impact unfinished work. Retain failed hypotheses and measured limitations along with results. Revisit earlier decisions when large-scale runs reveal new behavior. Preserve one continuous effort even if the application resumes in a fresh context.

## Minimum playable scale

Keep the 4× option for faster browser observation, the 8× default, and the larger environments. The user asked for a little more space between organisms at the start. New worlds use 44 instead of 58 starting organisms per 600 × 440 area, with unchanged reproduction capacity. Every habitat runs in one connected physical world in the same app. There is no separate ocean demo. Small, fast fixtures are useful for engineering tests only. The minimum ecological test is enough room for distinct regional ecosystems to persist with little interchange over long intervals. Measure local births, survival, generations, habitat conditions, lineage composition, transport and exchange of organisms, pollen and seeds. Observe extended periods of isolation, occasional crossings and the fate of immigrants. Don't tune for population alone or assume widely separated regions differ just because their backgrounds look different.

## Engineering requirements from observing the larger world

Remove founder rankings from the main view. Keep stable names for inferred persistent branches that can form repeatedly within the last surviving population. Record both parents, living contrasts, the age and scale of the change, and uncertainty about isolation. A long run that has lost every initial population but one should still be scientifically interesting.

A high-fidelity run may take hours. World time, recording cadence and viewer refresh are separate. Keep inspection and interventions responsive while computation advances slowly. Support resumable checkpoints and time-indexed viewing, including neural history, local resources, suspended development, drift, RNG and reproductive queues. Use wall-clock benchmarks on complete large worlds to prioritize engineering. Compare exact seeded outputs for speed-only changes. Measure the cost of solver synchronization, spatial queries and allocation. Preserve learning, physical detail, remote updates and opportunities for unexpected behavior even when those are expensive.

## Evidence and remaining performance work

Compare actual ticks per wall second separately from camera callbacks and from the playback rate of a movie. Preserving floating-point order matters for a long evolutionary run. Use full-field comparisons and complete checkpoint equality where possible. A short matching sample is useful evidence, with limits. Measure both initial and mature ecosystems, including resumed worlds. Include buffers when quoting browser memory. See [large-world evidence](docs/LARGE-WORLDS.md) and [long-run instructions](docs/HEADLESS.md).

The 8× experiment reached nine inferred branches by tick 2,400. Test whether multiple reproducing branches coexist through many turnovers and whether different habitats reward distinct ways of living. Track tissue inheritance and expression, sources of energy and the fate of migrants across those turnovers. Distinguish voluntary grip from effective learned use of an anchor. Test whether partial transfer through pollen and seeds improves behavior under matched conditions. Rules 3 carry connection changes from either parent. Test whether hybrids can use those changes when sensory and motor organs have diverged. Rules 4 remove the clear-water hue response. Rules 5 couple eyes to light at the target. Compare matched test streams to distinguish general effort from using a cue at the right moment. Revisit the readability of crowded regions at world scale and the range of viable body plans. These are open questions.

## Development and local density

In the historical 8× CPU run at ticks 1,200, 2,400, 4,800 and 6,000, the proportion of survivors aged 600–1,159 ticks that had grown at least once was 20.34%, 17.13%, 0.83% and 1.06%. Those are observations from one seed. The old engine suppresses tissue growth to 5% near the world population ceiling, then blocks it completely. In addition, new organisms divided a 10,000-tick schedule among two to four stages while initial cells lived for 1,160–1,610 ticks.

Rules 7 separate an organism's growth from global birth capacity. Founders start with stages spread across the expected lifetime of their original cells. Boundaries remain heritable and mutable, with the base profile available outside the windows. Growth keeps its energetic costs, cooldown, dye sensitivity, physical clearance checks within the body and cell limit. Unspecified instructions leave the inherited tissue weights alone, mirrored additions consume plan slots and the interpreter no longer pays energy for executing varied instructions. Earlier worlds preserve their historical rules.

Measure the consequences for survival, reproductive success and growth in matched age intervals. Investigate crowding separately at initial placement, direct birth and germination. Compare real cell overlaps and long-term occupancy across different habitats. Avoid forcing a uniform distribution. Physical opportunities for colonization, cooperation, clustering, predation and isolation all matter.

## Connectivity after tissue loss

In a seed 1321 engineering fixture with the rules 8 spacing checks, 50 individuals lost connections as their cells aged. In 10,065 out of 170,390 individual observations through tick 1,680, pieces with no connecting spring could still sense, act and share the same store of energy. Rules 9 kept every surviving body connected in 168,847 observations of the matched fixture. Verify this in long, full-size worlds.

When a cell expires, the largest connected piece retains the identity and the inherited blueprint. Equal-size ties use original point order, independent of organ function. The remaining energy, capped by living tissue capacity, is divided by live cell count. Each detached cell can become a drifting food particle worth at most its debited share. A full particle pool or expiry can dissipate that energy. Surviving neural connections retain their organ identities. This is tissue loss. Viable fission would require separate reproductive accounting and independently functioning descendants. Whole-body death still uses the older particle supply rule and needs a separate energy audit.

## Inherited articulation

Before rules 12, new structural mutations added a triangle across an existing edge. A cell with one link could appear through damage, but the normal construction path could never produce an unbraced chain. Rules 12 let the existing structural mutation draw choose a local extension or the triangulated form according to the inherited appendage bias. The chosen edge supplies a local axis. Bend, length ratio, taper, continuation and depth shape the chain. Each new segment copies local organ genes and spring properties. A copy gets a fresh neural identity. Recentring a plan preserves the identities of surviving organs. Mutations can also prune single-link tips. The safety ceiling is now 24 cells, with the prior cost curve through 14 cells. Old saves retain their original rules.

At tick 1,200 in matched 4× WebGPU runs of Tidal Basin, seed 1321, 0 of 1,825 living organisms under rules 11 and 116 of 1,826 under rules 12 had a one-link cell in their inherited plan. Those 116 had 39 recorded offspring in total. All living bodies in both samples were connected. Individual 2058 had a three-segment swimmer extension. The shape alone does not establish directed propulsion, a useful learned stroke, or a fitness advantage. This is a single early observation. Compare growth during life with inherited structure, test actuator control against passive drift, and track the persistence of distinctive structures in surviving descendants.

## Crowding after the first generations

The 4× option and 44 organisms per 600 × 440 area leave more open water at the start. Reproduction can still fill the map. Inspect local competition before changing capacity. The field uses rectangular grid cells. Previously maintenance depleted a patch with radii about 25.8 and 18.9 in physical units, depending on direction. Rules 13 use a circular patch of radius 30 at every map size. The peak debit per living cell, regeneration, food supply and birth limit are unchanged. The integrated per-cell demand rises by about 87%. A neighbor can now draw on the same patch from farther away. Feeding cannot raise a poor channel to the ordinary depletion floor. Existing archives keep the historical raster and floor.

In 4× WebGPU pilot runs with seed 1321 and the same initial population, there were 2,303 residents at tick 2,400 under rules 12, 1,827 at radius 27.5 and 1,600 at radius 30. The latter had 927, 323, 231 and 119 residents across the four regions. Each region saw births in both sampled intervals. The pilots preceded the poor-channel floor correction. A wider radius also reduced the number of surviving inherited cell combinations at that tick. This is a local competition experiment, with no promise of equilibrium or greater diversity. Rich habitats can still fill. Measure later turnover, regional mixing, body size and persistent divergence.

## Neural control of shape

Rules 14 introduce reversible contraction genes on flexible springs. Read [the controlled muscle experiments](docs/CONTRACTILE-SPRINGS.md) for the mechanics, costs, comparisons with frozen weights and evidence of transfer to offspring. The changing-light experiment now includes masked inputs and tests where the inherited response costs energy. Measure expression, cost, persistence and learned coordination in the connected worlds. An increase in muscle count is not a success criterion.

## Energy after death

On rules 15, the edible energy released by a dying body is limited by its remaining reserve and a share of its paid construction costs. A cell stores half of the energy spent on its construction. That fraction is a modeling choice. A direct brood shares the actual overhead debit, a fertilized embryo retains part of its own overhead, and growing cells draw on the paid growth cost. Initial tissue has no credit. Neither inherited drawings nor learned weights carry energy.

The final cells supply positions and drift velocities for the particles. A detached fragment can release its own paid tissue even with an empty reserve. Each release consumes that claim once. Partial age loss can dissipate tissue, as can particle limits, expiry and unused food. Ambient food, light and manual feeding remain external supplies.

In a paired 4× seed 1321 trial with rules 13 uptake, the old payouts put 46,351 units into scavengers by tick 3,600. Of those, 35,754 exceeded the entire reserves and traced tissue of their respective sources. The bounded trial transferred 7,296 with no measured overdraw. All regions reproduced. Overall abundance was 1,830 versus 2,006. Alternate approaches to recycling consume different random draws and create different local cues, so the population difference does not isolate an effect of energy. These trials preceded the muscle change and an extra test for detached cells with empty reserves.
