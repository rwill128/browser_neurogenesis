# Browser Neurogenesis development brief

The project aims to make evolution compelling to watch and investigate in enormous, active worlds. The question guiding development is how behavior, anatomy and ecology shape each other over generations. A release or a passing benchmark is a checkpoint in this work.

## What the simulation must make possible

- **Scale.** Keep the whole population alive and interacting, including outside the camera. Measure real occupancy, simulated time per second, throughput, memory, tail latency and movement between regions. Separate the number of live organisms from available space.
- **Learning.** Give individuals sensory input, internal state, a choice of motor outputs and the ability to learn across sequences of actions. Make neural capacity inheritable and metabolically costly. Allow a portion of acquired behavior to transfer to offspring independently of inherited anatomy and lifetime state. Compare against frozen and nontransmitting controls using the same seeds and trials. Changing weights alone is insufficient evidence.
- **Open-ended morphology.** Let a developmental program grow and remodel physical structures throughout life. Compare juvenile, mature and aging forms. Sensor placement, thrust, stiffness, feeding geometry and grip should matter physically. Do not assign a hunting strategy to a jaw, or a preferred behavior to an organ.
- **A physical world.** Include fixed and drifting obstacles, shelter, current, attachment and release. Show what happens when a body actually pushes against or clings to a surface.
- **Reproduction and dispersal.** Explore pollen-like carriers, compatibility, two-parent recombination, drifting dormant propagules and germination. Trace both parental contributions, distance carried by water, survival to germination and the success of new colonies. Keep the cost of reproduction and the risks of dispersal visible.
- **Observation.** Make the dynamics legible at continent, colony and individual scale. Follow individuals and descendants, compare anatomy and learned behavior, and record real runs. Distinguish illustrative detail, inherited potential, measured behavior and controlled experimental results.

## Depth, defenses and perception

[Checkpoint 270](docs/LIVING-SURFACES.md#what-counts-as-sliding) shows the actual contact disks, projected tip and relative sliding direction for the selected animal’s last coated bite. Keep the distinction between computed contact geometry, chosen material coefficients and behavior the controller has demonstrated. The example at tick 441 establishes an effect of sliding on a payment. It does not establish an intentional maneuver.

[Checkpoint 269](docs/PROVISIONS.md) lets animals store a heritable share of actual meals to supplement direct births in nutrient-poor water. The replay of #710 shows a child only when that store is accessible. All ten supported offshore children with 600 ticks of follow-up died by age 401. Next separate what food is physically within reach, what is sensed and what cells can use before changing survival costs. Track both the parents and the children. Keep the unproductive gaps and avoid awarding energy for depth itself.

[Checkpoint 268](docs/LIVING-SURFACES.md#what-counts-as-sliding) exposes measured contact geometry, relative motion and actual coating loss in Recent bites. At fixed geometry, six of 62 shell breaks in the 2,400-tick run needed the sliding term. Treat physical measurements, chosen material-response curves and the signals accessible to a controller as separate claims. The red fang marker does not display the projecting tip.

[Checkpoint 267](docs/PRESSURE.md) introduces inherited pressure tolerance, gradual acclimation and nutrient affinity in ordinary new worlds. In the paired replay #772 lived 166 ticks longer with adjustment, while only the held animal had a child on the crossing. All six 8× comparisons still had zero continuous offshore births. Keep the independent light and particle fields, empty gaps, and costs of specialization. Further work includes selective solvent and binding chemistry, wound traces, and low-light receptor gain with saturation and integration time.

[The depth and defense study](docs/DEPTH-AND-DEFENSE.md) distinguishes dark banks from deep channels and follows animals through actual crossings. Keep large unproductive gaps. Check whether pressure tolerance, uptake of scarce material and the ability to provision offspring can evolve separately. Measure locally born parents reproducing in turn. Use the same accounting for food, repair, lost tissue and seed provision.

[Living surfaces in checkpoint 262](docs/LIVING-SURFACES.md) put the first part of the Color Mod study into ordinary new worlds. Rules 104 resolve the first tissue a fang can actually reach. Each animal inherits a tendency to coat particular parts of its growing body. A physical layer costs energy, wears locally and changes feeding and touch. In seed 2015, #733 opened a gap used by its great-grandchild #828. Restoring just the final chip in a full-world replay reduced #828's next draw from 1.099 to 0.265. Those same teeth also attacked each other. The evidence supports an incidental benefit from shared wear. Any coordinated behavior remains unproven.

Keep watching whether predatory lineages can persist. Across three 8× Archipelagos through tick 3,600, total predation fell from 43,489 under rules 103 to 13,707 with directional teeth and bare founders, and to 8,735 in ordinary rules 104. The counts include sustained contact in crowded groups. Examine encounter frequency, approach angle, separation, self-protection and later offspring separately. Keep defense and attack open to the existing controller. Avoid scripted tactics, extra food or a guaranteed reward for using a fang.

[Checkpoint 263](docs/LIVING-SURFACES.md#did-the-animal-react) lets us withhold only the damage signal from one cell. #738 changed its discharge one tick after injury. Muting that mouth added one strike with ordinary training and none with further updates frozen. The frozen animal had already moved differently before the encounter. Next compare prior learning at the same starting pose across independent encounters and measure outcomes after repair.

[Checkpoint 264](docs/LIVING-SURFACES.md#who-is-getting-the-better-of-a-bite) shows net energy from bites, blocked strikes and remaining reserve in a close Natural view. Select one animal or track a pair. At tick 4,903, #828 had gained 1.04 against #733 while losing 54.70 across all opponents in the same 60 ticks. Keep the distinction between recent transfers, reserves and lifetime fitness. A gain can coexist with severe damage from another animal.

[Checkpoint 265](docs/LIVING-SURFACES.md#when-does-a-bite-land) resolves foreign bites at one physical instant after impacts. Probe both directions of travel and the world joins when changing contact code. In Ecosystem, Watch bite locates a live encounter from the overview. Preserve the original clock when following one. Keep rules 104 worlds on their historical update order.

[Checkpoint 266](docs/MEALS-AND-OFFSPRING.md) follows intake through reproduction. Removing a meal from #938 delayed a birth and changed a brood of two to one. Two animals repeated a prey majority in consecutive age windows in one of three worlds. They were parent and child. Keep kin transfers separate from evidence for pursuit.

## Light and particle supply

[Rules 103](docs/ARCHIPELAGO.md#where-light-and-food-diverge) let water clarity and drifting food vary independently on the same shelf. Check the field, actual local intake and offspring separately. At 8× the clearest contrasting examples were a four-armed family eating on contact at 2% light and a three-armed photosynthetic family with no mouths. Keep that difference free to emerge or disappear. Never select a diet, behavior or population size based on an observer's map category.

[Replaying further learning](docs/LEARNING-REPLAY.md) changed physical strokes and later meals for three related animals. One parent survived longer with further updates withheld while its direct child died earlier. A second gained more energy with learning and died on exactly the same tick either way.

[Particle pursuit](docs/FORAGING.md) tests what the eyes and the acquired weights contributed separately. In the 8× Archipelago at seed 1321, #1822 collected more plankton with its acquired weights even when directions were scrambled. A favorable early response to food bearings faded. #966 still caught all eight original targets when each was hidden individually. Do not label a sighting, a meal or a higher motor rate as learned pursuit. Next compare equally active movement with and without timely feedback. Enroll unrelated families before inspecting outcomes. Keep unpaid contact, spare storage, birth transfers, opening distance, currents and deaths in the analysis. Preserve the unmodified replay as a byte-level control. Count a successful animal without neurons as a valid outcome.

The Light & food square now reports [resident diets](docs/ARCHIPELAGO.md#do-these-communities-persist) alongside current supply. In five 8× runs four had direct births in dim water with abundant particles through tick 6,000. One had none, and by tick 19,200 in seed 1321 only six bodies lived in those conditions. Next separate arrivals, local births and uninterrupted residence across moving gradients. Compare fresh particle intake per unit of mouth contact and per acting animal against actual maintenance costs. Check whether seeds can establish at different light levels without assuming every patch should become populated.

## Time to learn before reproducing

[Life history](docs/LIFE-HISTORY.md) in rules 96 measures time, fresh decisions and actual recurrent updates through an animal’s first admitted child and beyond. A longer common maturation period and a larger reserve give the same physics and controllers more ticks. Keep evaluating colony expansion and adult displacement. Test whether learning changes behavior usefully with matched observations and interventions that preserve the same draws. Keep late development and successful reproduction without a brain as legitimate outcomes.

Track the first meaningful decisions of actual newborns separately from the starting population. At a reference 30 ticks per wall second compare age at death, time to first direct child, first donor and recipient events, net displacement and path length in body lengths, fresh motor choices, accepted impulses and nonzero neural updates. Keep the physics and feedback cadence intact. Distinguish having opportunities to learn from evidence of a useful learned response. Test each candidate against survival, local lineages, multiple living banks, pollen and seed success, and the time it takes a colony to fill its surroundings.

## Long dormancy and seed consumers

Keep testing the user's two linked concerns in the ordinary Archipelago. Large groups of islands should have deep gaps that no single seed can cross, with shorter local routes and slowly changing ridges elsewhere. Check physical distances across the world joins. Measure successful reproduction after arrival, persistent separation and regional differences in bodies and diet. A drop in the total number of seeds can simply reflect less habitat. Track the dormant stock per resident, resting versus drifting, the rate of new deposits and the fraction consumed. Protect free dormancy and avoid arbitrary ages, stock limits and assigned diets.

[Grouped banks and deep channels](docs/ARCHIPELAGO.md#deep-straits-and-short-local-crossings) in rules 94 limit some waterborne routes while retaining short-range exchange. Follow crossings to successful reproduction. Compare seeds still on the bed, seeds fully eaten and actual sprouts at matched times. A seed that first sank in deep water may later meet an eater or a changing ridge.

Rules 95 test [casing pressure at first descent](docs/SEED-TRAVEL.md#what-happens-on-descent) in Archipelago. Keep the distinction between a broken casing, an actual meal and a seed staying dormant for a long time. Continue tracking stock, nutrient return and establishment over multiple generations. Neither this nor an increased feeding rate guarantees an equilibrium.

Rules 93 let [fang and mouth anatomy](docs/SEED-FEEDING.md) exploit the same inherited range of compatible coats. Compare first contact, filling up, partial meals and full depletion. Identify where seeds accumulate beyond the reach of feeding tissue.

The parent pays to make a seed. [A dormant seed](docs/SEED-TRAVEL.md) has effectively zero metabolic cost whether it is drifting or resting. Time alone must never consume its stored energy or end its viability. Evolve dispersal and germination traits separately. Watch for long journeys, quick local establishment, viable seeds that wait through changing conditions and populations that meet after generations apart. Keep actual contact, landing, germination and descendants in the receiving habitat distinct.

Rules 84 introduce [selective feeding on seeds](docs/SEED-FEEDING.md). Follow the inherited coat, digestive preference and breadth through both birth routes. Compare the local coat supply with realized contact, digestion, and reproductive success over several generations. A single feeding adaptation should leave some coats inaccessible. Keep contact physical, retain ordinary feeding feedback, count energy actually taken, and account for any edible material left over. An incompatible encounter or a full animal must leave a viable seed intact. Measure predation separately from germination, and check whether local consumers respond to the seeds that persist there. Avoid an automatic cleanup rule or a target bank size.

Preserve every surviving embryo and its inherited neural state through long waits, changes in habitat and saves. Measure memory outside the JavaScript heap, archive size and the time spent checking dormant seeds. Make long dormancy practical through storage and scheduling improvements.

## Developmental genetics and body plans

Rules 91 preserve [matching learned responses through birth](docs/REPEATED-FRAMES.md#when-new-tissue-changes-the-wiring-at-birth) when tissue receives permanent addresses. Keep exact material identity separate from provisional wiring rank. The small change in #770’s jet at tick 106 survives a same-noise replay and disappears when only its 33 recovered coefficients are muted. Rules 92 give sensory and motor decisions [a shared direction tied to surviving tissue](docs/PROPULSION.md#how-a-body-keeps-its-bearings). Check a learned response before and after tissue turnover. A stable reference makes that comparison possible, but does not show that learning was beneficial.

Rules 88 allow [a repeated arm to arise in an unmarked body](docs/REPEATED-FRAMES.md#where-a-new-pattern-can-come-from) through one local duplication. Continue tracing what happens to each copy through reproduction, body deformation, independent changes in organ role and the acquisition of motor control. Check both the material address and organ identity. A position can persist after its function changes.

Make it possible for one heritable change to alter an entire arrangement of tissues. Investigate the earlier drawing experiment where a mutation adds, moves or erases a stroke in a texture. The texture guides physical construction. Compare that approach with a repeated, locally oriented growth program and a field evaluated at potential sites. Test reflection, several orders of rotation, repeated segments, asymmetric variation and combinations of those transformations. Let a change to a shared instruction reach multiple sites while retaining a way for one copy to diverge.

Permit an intact module to pass through generations without expression and later reappear through regulatory change. Age, developmental state and local conditions can gate expression. Test the same genotype before and after a regulatory change. Follow its descendants, including pollen crosses, through growth, injury, saving and reloading. Preserve stable neural identities where the same tissue recurs. New limbs can carry any compatible organ. Their usefulness must emerge from physics, sensation, learning and selection.

Measure intended geometry, actual construction, energy and space constraints separately. Compare the physical organisms in the same large worlds with the stable rules, including failed proposals and dying lineages. Inspect symmetry in a body-relative frame through development. Avoid imposing symmetry on the movements of a grown animal or giving it a scripted response.

## Reach and allometry

Study the range of body sizes and the reach of individual organs in mature, long-running Archipelago populations. Compare inherited frames with what actually grows. Measure body span relative to cell diameter and mass, lengths of articulated branches, the organs at their tips, joint motion and persistence across births. Check whether growth, collision or energy costs systematically prevent long limbs from forming before changing mutation rates.

If the existing range stays narrow, investigate heritable changes to joint length, segment repetition, stiffness and the placement of particular organs at the ends of limbs. Test whether an eye, mouth, gripping organ or motor on a long joint can develop, move and transmit load. Leave the use of those structures to sensory input, learning and selection. Keep the stable reference and avoid imposing particular body designs or a fixed distribution of sizes.

## Movement, feeding and feedback

[Physical contact](docs/BODY-IMPACTS.md) must change the trajectories of both participants. Measure penetration of visible cells, crossings through the gaps in a body, momentum, spring strain and cost at population scale. Compare the same actual encounter with a fixed camera. Preserve openings, flexible tissue, glancing blows, anchored reactions and the ability to feed. Test fresh starts separately from inherited tangles.

Keep [feeding on contact](docs/CONTACT-FEEDING.md) independent of neural control. A brainless body can eat. A full body leaves the remaining resource available. A grip on a feeding cell has its own control. Distinguish each approach, physical touch, positive transfer and amount stored. One held contact can supply many consecutive payments. Compare effects on first encounters and on continued access separately. A quiet interval in the energy record alone cannot prove an encounter is new.

[The learned touch replay](docs/BODY-IMPACTS.md#a-learned-response-to-a-collision) isolates two connections acquired during one animal’s life. The [offspring replay](docs/BODY-IMPACTS.md#can-offspring-use-a-learned-connection) follows their transmission and isolates their effect on one later decision. Compare inheritance from birth over longer runs before drawing conclusions about fitness. Keep sensory input, learned wiring, motor commands, physical travel and reproductive success separately measurable.

[Movement](docs/PROPULSION.md) should allow active travel, passive transport and long coasting after a push. Keep water coupling, mechanical transmission, morphology and motor control independently heritable. Measure net translation and turn of the whole body alongside local flexion. Compare matched impulses against passive drift, preserve the cost of real work and allow rest. A sensory change that alters one command, a successful encounter and a reproductive advantage need separate evidence. Never teach a prescribed role, reward a specific motion or spawn a matching behavior for a new piece of anatomy.

[Motor aging](docs/PROPULSION.md#when-a-motor-ages) now affects jet strength on the same schedule as the existing effort charge. Keep commanded effort, accepted water input and body motion separate. Track whether an organism with an aging actuator learns to change its output, shifts work to younger tissue or simply drifts. Use the same sensory input and random draws when isolating learning.

## Interpreting the ecology

[Landmark 235](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-235) preserves the December 18 version the user liked with opposite edges joined and repeated strokes in the initial body. Keep the stable branch and its independent local copy in `artifacts/stable-235` fixed. The 4× Archipelago with seed 1321 opens with a forked pair on #1, five rays on #8 and four on #12. Append `?size=4&habitat=archipelago&seed=1321&paused=1&follow=12` to the Observatory URL to inspect a starting body. When comparing future builds, distinguish the inherited pattern, the arms actually present, and the shape a body holds in motion. Measure these in ordinary descendants, including births from dormant seeds. Avoid guarantees of survival for particular forms.

[Checkpoint 214](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-214) is the December 18 stable reference for reproduction, inheritance, lifespan and the physical model. Preserve that playable world. Measure age, causes of death, offspring per event and lifetime success before considering changes to those mechanisms.

Prioritize larger, sparser worlds with distinct ecosystems in continuous water. Vary actual light, nutrients and food production. Leave long stretches that a resident cannot sustain itself in, rich banks that can support dense populations, and occasional narrow routes between them. Determine which crossings, if any, lead to descendants on the other side. A map of resource supply alone cannot establish migration, isolation or mixing.

Uneven abundance across regions is expected. A nearly empty channel and a dense reef can both be natural outcomes. Do not equalize regional headcounts, add migrants to balance a map, or favor a diet or brain type to produce a preferred distribution. Measure whether local resources, encounters, movement and heredity explain what happens. Test for artificial coupling when changing the population far away changes a local decision without any organism, substance or signal crossing the distance. Keep local sweeps, repeated adaptations, specialization and long intervals of isolation observable.

## Succession at the edge of a colony

Treat a dense population of small, rapidly dividing bodies as a possible early phase of succession. Watch what later generations can do at its edges. An abundant local population may provide resources or opportunities for other organisms. An association with the colony does not establish what an animal eats. Check actual intake, encounters and descendants before describing producers, prey, grazers or predators.

Track how long individuals and their descendants persist with few neighbours, including births in the same sparse habitat. Separate sparse parts of rich banks from depleted shores and exposed water. Distinguish a through trip from sustained residence. Compare cohorts at the same age, allow them time to reproduce and account for changing relief and common ancestry. Follow more than one world and look for changes across long intervals. Record when the observation ends while an individual is still alive.

Leave open the possibility that this happens under the existing energy, developmental and reproductive rules. Do not lower crowding, shorten a bloom, promote a complex body plan, prescribe a food web or subsidize survival in deep water to make a particular succession appear.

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

Checkpoint 237 reserves one physical cell field for the ancestry of a deeply grown bud. The proof is assigned during growth, before a cell can see or feed. New and restored cells can now share the same layouts. The proof stays absent from the archive until needed. Unknown field orders and explicit undefined values retain their original representation.

In Chrome WebGPU, an 8× Archipelago save from rules 87, seed 1321, tick 6,000 took 60.77 → 56.12 ms per tick against checkpoint 236. Reversing process order gave 59.88 → 53.65 ms. Each comparison used `scripts/bench-restored-worlds.mjs` with 58 warmup and 144 measured ticks in alternating blocks of 18. All four runs ended with the same 2,095 bodies and the same 396,334,561 bytes at tick 6,202. These timings include GPU completion and exclude rendering and file I/O. Recheck on fresh worlds too. The first 111 ticks of a 4× Tidal Basin showed no clear benefit.

Checkpoint 244 removes the second JSON round trip for inspector groups during Chrome recording. Compare a paused Chrome runner against a shallow copy whose `inspectGroup: (start, end) => runner.inspectGroup(start, end)` invokes the array path. Capture the same tick with a new writer for each file, alternate order, compare hashes, then open the last file and inspect residents from different groups. See [capture measurements](docs/HEADLESS.md). Keep custom inspectors on the host validation path.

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

## Growth in moving water

On rules 17 the appendage genes also influence what a living organism builds. Each permitted growth event chooses a branch or a triangulated addition according to the inherited appendage bias. A branch follows a real spring, turns by the inherited bend and takes its length from the unloaded edge and the current growth distance range. Taper changes radius and mass. Continuation can extend the new tip within the same event. The depth limit caps successive bud segments. Tissue roles come from the existing age and instruction weights. There is no assigned motor sequence. A flexible segment can carry forward the source spring's contraction capacity and receives independent motor outputs when a controller is present.

Bilateral growth uses an axis from the pre-growth center toward the first surviving cell away from that center. This axis turns with the organism and can change after tissue loss. The mirrored side can fail independently. A new site must clear walls, nearby tissue and rock silhouettes, including its links, and pays for the actual material added. Accepted cells start at the attachment point's velocity and reserve space for the rest of that tick. Failing the energy check rolls back the entire addition. No new cell can fix itself in open water. Real grip still requires contact with a rock.

In a 4× WebGPU basin at tick 1,200 (seed 1321), 252 of 1,323 living organisms carried a branch grown after birth, 57 carried a second or deeper segment, and none contained a fixed point. In the rules 16 run, 100 of 1,481 had a fixed point, including 98 with no contact at a fixed point. The two rules consume different random sequences. One organism in the new snapshot carried a contractile spring involving a grown segment. We need longer observations to establish how often such structures get used and whether the same developmental sequence recurs in offspring.

## Time and risk of development

Under rules 19, a successful growth instruction pays for a complete proposal up front. Only the first small bud enters the live mesh. Its radius, inertial mass and the unloaded length of its links rise over physical time. The solver moves the living point. The interpolation changes the amount of tissue and rest lengths, never its coordinates. A longer arm takes longer to extend. The growth timescale uses six length units and 1.75 radius units per simulated second, with a minimum of a quarter second per cell. These are modeling choices. A new cell starts sensing or acting as soon as it joins the organism. Its paid energy storage is available immediately.

Each subsequent site is expressed relative to an existing edge in the new pose. It must still clear neighboring cells, rock surfaces and the walls. A blocked site can wait one simulated second. Lost supports cancel downstream development. A failed segment has no neural ports, contact area or food value. Its committed budget dissipates. Growing tissue can collide, bend, feed, sense or be shed. This creates a testable distinction between the inherited plan, what an organism could afford and what it actually managed to build.

The living diagram reports the current organ and elapsed fraction of its growth time. A partial mint ring follows that cell. The count of pending buds excludes the cell currently growing. A checkpoint includes active tissue, links, outstanding plans, paid shares and progress. In a 4× native WebGPU basin (seed 1321), 61 of 1,306 living organisms were expanding a cell at tick 1,200. At tick 2,400, 59 of 1,423 were expanding tissue and one was waiting for space. The next question is whether successful development recurs in a descendant and whether the controller can make use of the same new organs across generations.

## Contact at a basin edge

Rules 89 revisit a rare jam where successive shifts at a rock leave a cell center embedded or carry an embedded center behind its previous support. A bounded translation and rotation have to clear all nearby rocks, links and other bodies. Keep the impulse already exchanged. Rotate velocity relative to the center of mass and release any grip left behind. If the solver has insufficient evidence, if a previous turn has already moved another body or if a bystander blocks the sweep, the existing contact response stands.

In the 8× Twilight Reef CPU replay with seed 1321, #938 and #2740 had crossed links for 53 consecutive ticks from 73 through 125 under rules 88. Under rules 89 the same window had no crossings. Both runs had 2,964 living organisms, 190 births and 42 deaths at tick 125. This covers one failure mechanism. The final guard scans the live population only for a feasible deep correction. A side experiment enabling that guard on the older 8× Archipelago at tick 12,000 found 114 multiple-contact candidates over 96 ticks and none needed the scan. Profile jammed terrain before indexing this path. The earlier impact grid can miss both displaced bodies and newborns.

Rules 20 apply the solid boundary at the cell rim. A cell can slide along it, and a cell moving back toward open water keeps its velocity. Only an incoming normal component reverses, with 40% of its incident speed. A later rock correction can push another cell out of bounds. The mesh gets a bounded local correction after that pass. A cell squeezed between rock and wall can slide toward the nearest opening without gaining speed from the correction.

In two paired windows from a mature 4× rules 19 world (ticks 4,801–4,980 and 6,001–6,090), the new contact pass eliminated measured rim crossings. Maximum penetration into rock fell from 1.93 to 0.49 and from 0.67 to 0.61 world units. The mesh can still deform under pressure. Peak spring stretch relative to rest length rose from 1.72 to 1.98 and 1.55 to 1.59, and mean pairs of organisms with overlapping cells rose from 26.38 to 28.32 and 46.52 to 49.58. These observations support a boundary repair. They leave crowding in the interior an independent ecological question.

## A brain that survives growth

Among 5,091 living controllers in a rules 19 world (8×, seed 1321, tick 2,400), 1,468 had already lost their recurrent state to a change in anatomy. Their bodies recorded 4,089 resets. The previous representation saved weights but discarded the memory of recent observations and decisions at each such change.

Under rules 21, if the same recurrent core survives, observations and action pairs in the training window follow the same organ identities as the learned weights. A new sensory channel contributes zero to gradients for earlier ticks. A new motor has no prior decision. Losing an effector removes its sampled actions from the gradient, and losing a sensor removes its column. Hidden states remain the ones the creature actually experienced. The next observation settles any outstanding reward using the original energy reading. Malformed histories and incompatible neural dimensions still trigger a reset.

A test inserts an emitter and grip on either side of an existing set of motor channels during an active learning window. The update to every surviving weight matches a control trained on the original body, and the new weights are unchanged by that history. The other tests cover tissue loss, replacement of the controller, reproduction, delayed rewards, compatibility and exact continuation from a save. A descendant receives a fraction of learned changes to matching parameters. It starts with its own empty memory. At this point a parent's learned channels for tissue that only appears after birth still lack a reliable way to reach the equivalent channel in an offspring.

## Learning that waits for a body part

Rules 24 give each GROW instruction an inherited identity, a proposal seed and a mutable probability of reusing the inherited proposal. The program, available material, sensor preferences and local environment still determine what can develop. Reusing a proposal stabilizes choices such as an attachment, tissue type and handedness across individuals. The same instruction can build differently if a support disappears or the site is obstructed. Later placement attempts draw fresh alternatives. Failure of a patterned event allows a fresh retry without advancing the count of successful uses.

A matching organ must originate from the same instruction, successful use, slot, side and material supports. A brace uses both endpoints. A one-link tip uses its directed source edge, which also defines the physical frame of a delayed bud. A reflected tip takes a local reference on its own side. Later remodeling matches actual sensory and motor channels, including eye target, role and both halves of an action distribution. A very deep key beyond 216 characters or ambiguous material falls back to identity within one lifetime. Growth itself remains possible.

A controller can receive a private copy of relevant parental parameters before its future tissue exists. For pollen the snapshot is fixed at release. For direct reproduction it is fixed at conception. Once a matching channel emerges, its innate value and one quarter of the learned deviation become available once. Unmatched tissue gets fresh connections. The child retains its own hidden activity and prior learning. No parent observation, remembered state or action sequence is copied. An embryo that never develops the tissue cannot use this information, and a replacement controller cannot claim an earlier controller's pending weights. This mechanism currently requires a controller in the child at conception.

Tests cover material identity under rotation and storage reordering, physical support loss, independent pollen releases, interrupted development, replacement of neural tissue and single-use transfer. A controlled family developed matching tissue at different ages (383 and 99 ticks). An enclosing rock prevented emergence and left the imprint unused. A weight match measures transmission. Its effect on real decisions, survival and reproduction requires separate evidence.

## What a body color or an inheritance count means

The normal view colors the inherited form assigned at birth. That form can follow either parent and can be a short-lived variant. Color alone establishes neither a reproducing branch nor reproductive isolation. The twelve colors recur. Diet still uses actual lifetime intake. Old frames without form information retain their prior color convention. The display packs the form swatch and four observation flags into the existing byte per body. No changes to saves, ancestry or simulation events are needed.

The finder includes delayed learning when counting organisms that received learned changes. A body with both early and later transfers counts once. The growth filter requires at least one actual deviation from the inherited baseline on the current controller. The inspector reports cumulative parameters at expression, including output weights and biases. It cannot establish that the change survived later training or was useful. In a census, inheritedLearning remains the birth-only count. The new inheritedAtGrowth and inheritedMotorAtGrowth counts can overlap it.

## Neural tissue outside the primary controller

Starting in rules 25, each additional neuron has one to four local recurrent units according to its size gene. Size also affects the cost of running it. A grown neuron draws that size from the same developmental proposal as its other traits. The primary controller still sets the dense hidden width. The extra cells can sense their own dye, contact, flow, pressure, light and energy change, exchange signals with the controller on each decision and integrate information over time. They have no predefined response or assigned motor. A neuron promoted to replace a lost controller starts a new policy.

The policy update differentiates the two directions of coupling, self connections and local sensory coefficients over the same delayed reward window as the main network. It clips the combined gradient and bounds incoming recurrent connections. Local records in a training window follow the physical organ, including when the input order changes. Missing tissue is masked out of earlier decisions. Retiring a circuit discards its local history. The core keeps the previously observed hidden values.

Direct offspring and pollen can carry coefficients for matching units. An inherited growth program can unlock these connections when matching neural tissue develops. Each unit uses the same partial learning transfer as the primary controller. It inherits neither activations nor episodes. The pollen payload shares only the immutable baseline and the origin list. The audit in [the headless guide](docs/HEADLESS.md) also removes newly applied local deviations in its detached comparison.

Finite differences on a seven-step test compare all core and local gradients against a fixed sequence of sampled actions, including idle steps and tissue that appears mid-window. This verifies credit assignment. A changed command in an ecological replay establishes an immediate effect, but neither result measures long-run selection for neural complexity.

## What should limit births

Variation in population density is expected. What broke the experiment in the long 4× run was a fixed count of organisms. Once a distant organism filled the last slot, local parents could lose a reproductive opportunity. Drifting pollen and seeds had a separate shared limit. When it filled, later donors in the iteration order could no longer release pollen, even with sufficient energy and open water around them.

Rules 26 retain the same starting abundance and geography at each scale. Births, seed settlement and pollen release still depend on individual physiology and local conditions. Neither global count has a density cutoff. Only the JavaScript array representation has an upper bound. A shift toward smaller bodies can support more individuals, and extinctions or nearly empty areas are still possible. Existing saves continue under their original rules.

The [headless runner](docs/HEADLESS.md#runner-safety-stops) can stop an entire world between ticks. It saves the completed state, including simultaneous births. This preserves the event order for a later restart on a machine with room to continue. Resource monitoring cannot guarantee a save in every failure mode. Keep periodic checkpoints. The browser worker cannot use the Node heap monitor.

## A motor command and its physical result

The jets and swimmers once shared a backward-facing animated tail, including when a cell was idle. Both displays now use the signed velocity input passed from a motor to the water solver after inhibition and local caps. A swimmer exerts force on its own body and sends its water input the opposite way. A jet inputs water along its command angle. The existing jet model has no explicit opposite impulse on its own body. It can move itself indirectly through flow and drag. The discharge drawing illustrates an input, and the current map shows the resulting mixed flow.

In the Organism panel, choose a motor to mark the cell and its outgoing direction, including when the body conceals the plume. The Finder can locate either kind while active. New worlds record the last measured discharges beside each organism’s observations. Earlier saves need one step to measure current discharges. Neither measurement enters the controller or the force calculation. The direction and magnitude alone do not establish that the animal navigated successfully or learned a useful policy.

## Recovering a browser run

A user can enable recovery per run in Worlds. The first save is immediate. After that a five-minute timer queues one save if anything changed, even while paused at the same tick. Manual writes, brushes, physics steps and restores share one serial queue. A write failure releases the lease, reports the problem and leaves the world running. Loading a different file or starting a world does not turn on recovery for the replacement.

The browser stores two committed compressed streams per run. The worker writes an independent generation and closes it before updating the catalogue. A crash can leave a staging file, cleaned when a later visit obtains the exclusive lock. If the newest copy is damaged, the loader tries the previous one. The next save retains the copy that actually loaded. A UUID distinguishes tabs with identical seeds. A second tab cannot overwrite an active run.

The web build uses private origin files where available. Some browsers expose that API on local files yet reject opening it. The fallback writes bounded chunks into IndexedDB. A downloaded HTML file can share that storage with other local files in the same browser profile. The app explains the risk before opt-in. Neither storage path guarantees durability under browser eviction. Use exported files or the headless runner for experiments that need a permanent record.

## Learning beyond a training window

[Delayed feedback experiments](docs/DELAYED-CREDIT.md) describe the new eligibility traces, alternatives that failed, physical tests, offspring comparisons and reproducible commands for rules 26 and 27. Receiving a late payoff for an action is distinct from holding a sensory cue until the next decision. The latter remains weak across long delays. Look for genuinely useful responses to cues and compare retention, effort and energy under counterfactual tests. Avoid adding behaviors or rewarding a named action to make a demonstration succeed.

## Observe regional persistence and exchange

[Regional ancestry](docs/LARGE-WORLDS.md#regional-ancestry) follows both parental paths from a user-chosen tick, independently of branch naming. A comparison still works when all the individuals originally observed have died. Compare at several timescales. A single widespread ancestor can eventually connect most of a basin. Distinguish a crossing, repeated local reproduction, and the lasting transmission of a trait. Only the second has a specific consecutive-birth indicator here. Uneven abundance is expected and the observer has no effect on reproduction, settlement, energy or training.

## Heritable changes within a body plan

[Inherited shape](docs/INHERITED-SHAPE.md) reports the original geometric restriction, new mutation operators, clearances and a controlled pilot. Look at the distribution of reach, degree, tissue allocation and mechanical leverage *within* comparable inherited cell counts. Keep changes to physical structure independent of selection for any behavior. Confirm actual motor use and learned transfer separately. Test adult placement with real disks because an empty bend inside a long arm can be large enough for a newly placed organism.

## Learning from changing sensations

[Sensory history](docs/SENSORY-HISTORY.md) describes the rules 33 changes, paired feeding experiments, inheritance and the weaker effect with continuous training. Keep the distinction between a changed command, a useful choice in a chamber and reproductive success in open water. To measure the first, hold the recurrent state and actual motor noise fixed and remove only the direct sensory contribution to each freshly sampled action. Cooling actuators keep their last command.

[When a new fang changes its reach](docs/A-LEARNED-BITE.md) traces one new motor, its transmission into a dormant embryo, and three decisions in a full 8× basin. Test for missed opportunities as well as successful transfers. Track what actually enters the reserve and distinguish a live descendant from an unhatched seed.

## Timing and repeated development

[When a body builds a new part](docs/DEVELOPMENT-TIMING.md) follows physical structures through successive generations, tests longer visits to a growth site and describes how to audit a saved world.

## Locality of a decision

[How far should a skipped action reach?](docs/LOCAL-RANDOMNESS.md) records distant-intervention tests, the motor noise change and the remaining limits of comparisons between worlds.

## When a repeated part survives its first owner

[Follow a copied arm](docs/REPEATED-FRAMES.md#follow-a-copy-after-the-first-animal-dies) separates new mutations, inherited positions and currently expressed organ differences. The 12× seed 7319 study shows two transfers of the same branch between reference banks and two independent changes to neural tissue. The 4× seed 1321 replay isolates an inherited sensory response on a new swimmer. Keep studying whether descendants with different functions at matching sites persist, and whether lifelong changes measurably alter movement or feeding. Preserve natural extinction and avoid assigning a premium to brain tissue or symmetry.

[Find living arrivals](docs/ARCHIPELAGO.md#find-living-arrivals) combines bank crossings with a second trait at the current tick. Keep historical survey totals independent of who survives. Use the static reference map for comparable endpoints through changing conditions. In the 12× Archipelago at tick 7,800, 235 living arrivals had a child on the receiving bank. The next question is how often offspring persist there and interbreed with residents. Check small fertile patches below the survey area threshold before interpreting an unlabelled location as barren water.

[Small islands](docs/ARCHIPELAGO.md#small-islands) shows current residents on the rich patches excluded from the large-bank table. Compare a pulse of newly germinated seeds with islands where families span several generations. Age, arrival route, parentage, birth site and uninterrupted residence are distinct. In a separate prospective study of 4,368 births, an 8× and a 12× world both showed higher early survival near other organisms. This association may reflect resources, location, parentage or other differences. Preserve open competition and measure tissue turnover and local births before changing energy or reproduction costs.

## How much time is there to learn?

[Compare newborns at equal ages](docs/LIFE-HISTORY.md#comparing-newborns-across-generations) before drawing conclusions from the adults still alive. Keep early deaths, animals that have yet to reproduce and those with no learning updates visible. Next, compare the consequences of learning with the same animal continuing from the same state with only further parameter changes withheld. Check whether the brain assigns the costs of automatic tissue growth and reproduction to an unrelated movement. Preserve the actual energy costs and freedom to evolve without a brain.

The [feedback breakdown](docs/LIFE-HISTORY.md#what-feedback-did-the-preceding-action-receive) separates the paid cost of automatic growth and reproduction from the consequences of a motor command. Keep the animal’s budget and sensory input intact. Compare paired effects on displacement, survival and children, including negative or unchanged outcomes. In the next movement study measure range in the organism’s own diameters, distinguish starting size from growth, and check cancellation and turning before assigning progress to propulsion or a learned strategy.

[Follow an individual from birth](docs/LIFE-HISTORY.md#following-a-life-path) and compare reach at first child with later travel. Interpret a tight loop alongside the water response, motor effort, body size and angular motion. A map of positions alone cannot establish learned steering. Keep the record bounded for very long runs and do not resample the numerical totals when reducing the displayed polyline.

[Silent motor commands](docs/PROPULSION.md#when-a-command-is-too-weak-to-move-water) must not change the shared impulse limit when the solver can prove they will produce no thrust. Continue measuring dispersion, rotation, travel at first birth and motor effects under identical physical conditions. Changing one real impulse can change which embryos later germinate. Compare causal effects before comparing the makeup of large populations.

[Check learning at full reserves](docs/LIFE-HISTORY.md#learning-with-full-reserves) before interpreting a high update count. Keep ordinary costs, delayed credit and movement intact. Count which decisions create an actual impulse, how often learning changes those decisions on the same observations, and how many precede a first child or death. Use paired continuations to distinguish outcomes from update counts. A longer life can still be spent drifting.

[Earlier choices](docs/DELAYED-CREDIT.md#which-past-movements-could-matter) shows how long an action can affect delayed learning. Compare the same command or mechanical intervention in saved worlds before attributing a successful meal to learning. Keep comparisons at equal age and report births, deaths and still-childless animals separately. Different fade times are allowed to succeed in different regions. Check how quickly newborns die and how many times a successful small organism actually reproduces before changing the life cycle again.
