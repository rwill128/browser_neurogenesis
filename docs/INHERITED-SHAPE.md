# Inherited shape

Choose **Ecosystem → Find an organism → Reshaped at birth**. Compare the inherited drawing with the live body at the same scale. The gold link marks the joint chosen for a change. Its numbers show the spring's unloaded length before and after the change, in world units. A gold ring identifies a cell that received material from its neighbor. A whole-frame spacing change can happen in the same conception. These marks describe changes to the new plan after structural additions and losses. They stay on the plan as living cells age, grow and disappear.

**Reshaped with inherited learning** narrows the list to individuals that also received a measured change to matching neural parameters. That filter does not imply that the inherited behavior uses the changed joint or that a change improved survival. Follow what the living body does, then compare its offspring.

## Observing the moving body

Select **Follow** on a living individual. The camera fits its actual extent around the tracked center. Selecting an organ brings it closer. You can then adjust zoom without fighting the tracker. After substantial growth you may want to frame the organism again.

In a close Natural view, compare the last sighting in each eye with the direction of water expelled by a motor. The pupil points along the measured bearing in world coordinates. The target may have moved or disappeared by the time you see the frame. A centered pupil means no direction is available, including when connected to a host that predates this measurement. On the selected animal, a gold contact pad marks a grip along the last measured rock surface normal. A bright intake flash applies to the whole body. The inner shapes distinguish tissue functions and commands. Only physical cell radii enter collisions.

In a framing check on 2,601 residents from tick 10,801, the median longest visible body dimension in a 1,122 × 834 viewport went from 74 to 159 CSS pixels. The same residents fit on initial Follow in all five tested viewports, including a 320-pixel-wide phone and two landscape phones. Tracking leaves later changes in posture and manual zoom alone.

## What was missing

Across 18 archived snapshots from rules 24–27, 97,217 observations included 44,498 distinct direct offspring seen with a parent. Of those, 12,133 changed an existing cell's role. Among 351,197 shared cell identities, none changed radius or relative coordinates beyond translation and the 0.001 precision of the survey. The scale mutation changed a newborn's living springs and radii after instantiation. Its descendants copied the unscaled plan. Cells could be added or lost, but existing branches had almost no way to change proportion over generations.

Those snapshots include repeated observations of survivors. The largest recorded plan had 18 cells. The 24-cell development limit could still matter in another run. Increasing that limit alone would leave this particular restriction intact.

## How changes accumulate

Rules 28 operate on the inherited coordinates and rest lengths at conception, before instantiating any physical cells. A dormant seed carries the result of the same constructor as a directly born child. Its plan stays fixed while it drifts or waits for space. The entire frame comes from one parent in a cross. The other contributes the developmental program. Both can pass on other traits and the controller donor can differ from the frame donor.

- **Joint shape.** Choose a directed spring. Compare each cell's distance in links to the two endpoints. The part nearer the moving end translates together, leaving the geometry within it intact. Tied cells move halfway. This works in both a curved branch and a triangular mesh. The selected link can turn up to 30 degrees and its length is multiplied by the exponential of a uniform draw from −0.32 to +0.32. Every affected brace changes rest length in proportion to the change in endpoint separation. A free hinge is still free to rotate after birth.
- **Tissue allocation.** Move 5–30% of one cell's mass and cross-sectional area to a neighbor. The combined area and mass stay fixed. This changes contact, inertia and the reach of radius-dependent organs. The procedure has no preference for any particular function.
- **Frame spacing.** An occasional whole-plan expansion or contraction changes spacing and spring lengths by up to 10%. It leaves the amount of cell material unchanged. Spawn distance remains a separate gene.

At the default 80% anatomy variation, the three independent proposal probabilities are 28%, 12.8% and 2.4%. They scale with that control. These are trial rates, not target frequencies in living populations. A proposal must fit. Geometry checks reject overlapping cells, links crossing unrelated links, links cutting cells, and proposed rest lengths shorter than the two terminal radii combined. New branches and triangles check the proposed disk against existing links as well as the reverse. Founding meshes reserve the maximum possible radius before independent cell traits are drawn. A developing bud also checks its site against existing links. No process repairs a live animal into its starting pose.

Retained sites keep their identities. A learned change can pass through a reshaped connection if the relevant input, output and controller channels still match. A lost site replaced at the same coordinates cannot claim its former learning. The birth note is an observation and does not travel as a gene. The historical changed-cell-mix counter still compares cell roles. Older runs retain their previous generation and mutation rules.

## Pilot observations

Two native WebGPU 4× Tidal Basin runs started with seed 1321, identical 704 initial organisms and the same new clearance checks. One had the three geometry draws disabled. To measure inheritance, pair links by the two endpoint identities, independent of their order, and compare unloaded lengths above a tolerance of 0.0000001. Count reallocation when a retained cell changes radius. Exclude crosses from those two comparisons because either parent can supply the mesh. Include crosses in the geometry checks.

| Through tick 3,600 | Draws disabled | New geometry |
| --- | ---: | ---: |
| Direct births | 2,996 | 3,202 |
| Germinations | 638 | 644 |
| Direct children with a changed length between retained endpoints | 0 | 883 |
| Direct children with redistributed tissue | 0 | 401 |
| Shared links that changed length | 0 of 41,668 | 6,074 of 43,143 |
| Living residents | 1,631 | 1,765 |
| Highest generation | 13 | 11 |

In generation four, #1630 retained cells 5 and 6 from #138. Their connecting spring went from 5.2494 to 4.0897 units through three changes in four transmissions. The animal also carried a nonzero learned adjustment. Through tick 3,600 the new run recorded 2,676 transmissions in which a changed link was passed on unchanged to the next generation. That count uses the first transition after the initial change to a link along each path and counts siblings separately. All 704 starting plans and 3,846 born plans passed the internal geometry checks.

Removing mutation draws changes subsequent random choices. These numbers establish that variation and inheritance happen in running populations. A single diverging pair cannot establish an advantage for larger bodies, higher population or a particular strategy. It also leaves an important question open. How much room can an elongated organism actually use when nearby adults are still represented by circles for reproductive placement?

## Room to be born

A long arm can leave an opening beside the body. It can also extend beyond the area covered by the original plan. Through rules 28 a single circle around an adult's current center usually decided whether a nearby birth fit. The adult could keep empty water inside that circle unavailable even after losing tissue.

Rules 29 use the actual cells for direct births and germination. The spatial index first rules out distant bodies. It refreshes a conservative extent when an adult moves, grows, bends or sheds. For a close pair, let **s** be the sum of cell radii. The cells must be at least the greater of **1.65 × s** and **s + 3** apart. A direct child keeps the earlier **1.65 × s** clearance from its own parent. Newly accepted siblings and seedlings reserve their actual cells for the rest of the tick. The same half-unit margin applies at the world edge, and cells cannot enter rocks. The calculation treats the cells as disks. Springs between them still carry forces and can cross other bodies' springs.

Seed placement tests the translation that germination would apply. A blocked seed stays dormant, with its original plan and the same ongoing respiration. A successful sprout pays the usual local resource debit. Initial density, fertility, the growth check, the order of attempts and the physical size of each world remain unchanged. Older saves retain the original rules.

### Openings and later descendants

In an 8× archive at tick 8,400, 484 landed seeds were due for a check. Of these, 136 initially had enough light and nutrients. Replaying the ordered trials from the same frozen state with the ordinary resource charges admitted seven with circles and 37 with cell tests. Each admission used 0.28 nutrient units. This measures available sites at one moment.

Two 4× WebGPU comparisons started each pair with the same 704 organisms. After an admission changes, subsequent random choices can also diverge. The runs show different possible trajectories, with no target for abundance or regional distribution.

| Seed | Tick | Rules | Living | Direct births | Germinations | Highest generation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 9,600 | 28 | 3,276 | 11,552 | 3,881 | 24 |
| 1321 | 9,600 | 29 | 2,869 | 9,441 | 4,955 | 27 |
| 7319 | 7,800 | 28 | 2,022 | 6,320 | 2,272 | 18 |
| 7319 | 7,800 | 29 | 2,292 | 6,717 | 3,533 | 22 |

At tick 9,600 in seed 1321, mean inherited plan size among survivors rose from 6.15 to 7.47 cells. Summed living cell area divided by world area rose from 3.7% to 4.4%. This measure counts overlapping tissue twice. The median nearest gap between cells on different bodies fell from 9.14 to 6.09 world units. Admission spacing does not prevent later contact. Neither these figures nor the greater number of germinations establish a selective advantage for any particular shape.

For seed 7319, the birth log recorded both parent IDs at every admission, including when pollen or seeds outlived a parent. Of the seeds sprouting during ticks 1,201–5,400, 547 of 1,104 under rules 28 and 878 of 1,971 under rules 29 had at least one grandchild within 2,400 ticks of their own birth. The larger number came with a smaller fraction, 49.5% against 44.5%. Restricting analysis to surviving parents would miss entire paths.

### Following a cross

Use **Ecosystem → Find an organism → Both parents alive** to visit either parent. The backcross filter requires a parent–offspring pair still alive. In the **Inheritance** panel, a saved seed can also document that relationship after one or both parents die. Each sibling counts once, including half-siblings connected only through the pollen parent. **Back** returns to the previously visited living organism. The short list of recent ancestors follows the seed parent at each cross.

At tick 2,400 in the rules 28 comparison with seed 7319, 41 residents had two living parents. Sixteen were backcrosses. Organism #1473 was a parent of #2191, then supplied pollen to #2191 for #2535. This makes #2191 both a parent and a half-sibling of #2535. A single branching tree would obscure the second path.

## Contact within a folding body

A spring can govern the distance between its endpoints while the tissue on opposite sides of a joint moves straight through itself. In a 4× world with seed 7319 at tick 2,400, 95 organisms had a pair of cells overlapping by more than a quarter of the sum of their radii. In every case the worst pair lacked a spring directly between them.

Rules 30 raise the force coefficient for self-contact from 10 to 450. The existing law starts at 95% of the combined radii and applies half the coefficient times the remaining penetration along the line between the centers. Free cells receive equal and opposite forces. Links can still shorten or bend, and a fixed cell can still transmit a reaction to the environment. Interactions with other organisms, spring stiffness, muscle cost, timestep and integration are unchanged. The treatment is compliant. It neither imposes a rigid collision constraint nor guarantees zero overlap.

### Paired loading trial

Replay the 2,002 living organisms in a rules 28 save at tick 7,200 (4×, seed 7319) with the same resources, water and learning. Vary only the contact coefficient. For each survivor of the starting cohort, take the maximum of `1 − distance / (radius A + radius B)` over all cell pairs after another 180 ticks. Report counts above each threshold. Movement is the mean displacement per surviving cell on the last step. These are four continuations of one checkpoint.

| Coefficient | Survivors | Above 5% | Above 25% | Above 50% | Movement | New births in world |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 1,752 | 237 | 150 | 61 | 0.1683 | 233 |
| 100 | 1,748 | 216 | 52 | 12 | 0.1689 | 239 |
| 210 | 1,753 | 230 | 31 | 5 | 0.1693 | 243 |
| 450 | 1,752 | 198 | 20 | 0 | 0.1698 | 242 |

The strongest tested coefficient best limited deep penetration. None of the four continuations triggered a motion safeguard among the original bodies. The small differences in births do not establish a reproductive advantage.

Starting fresh with the same seed, 14 of 1,434 residents exceeded 25% under rules 30 at tick 2,400, including one above 50%. Under rules 29 the counts were 95 of 1,466 and 38 respectively. Mean living cell count was 7.98 and 7.95. Different outcomes in the two histories can change later random draws. Use the paired trial for the immediate mechanical effect.

## A hinge that can pass through pollen

Choose **Ecosystem → Find an organism → Living hinge from the plan**. A blue ring locates the joint on the two drawings. The bend measures the departure from a straight line between the adjacent cells. The initial comparison uses the unsigned magnitude. Choose **Trace hinge** for a signed live value and a six-second trace in the water. A gold line connects the three cells, with a turquoise arrow for any measured jet or swimming impulse. Turning the organism leaves the angle unchanged. Crossing straight reverses its sign. Missing intervals over half a second and wraps at ±180° interrupt the trace. A loop has a second route between the endpoints through living links. An open chain lacks that route. If the ends press into each other, a separate percentage describes that pair alone.

Rules 31 allow a cell to divide along a link at conception. It gives the new cell a fraction of its mass and cross-sectional area. Both shorter links inherit the original role, split its rest length and share the load in series. Their individual stiffness and damping remain bounded by the usual material limits. Even two rigid links can now turn around the middle cell. A different mutation can absorb a two-link cell into a neighbor and join the remaining endpoints. The same geometry, tissue, viability and placement checks apply. The mutation makes one proposal and can fail. There is no assigned function for a hinge.

A divided cell gets a new origin even when it copies an organ type. Unchanged sensory, motor and memory channels can inherit the parent's learned changes. A new cell does not acquire a sibling's private channels by appearing at the same array index. Tests exercise all four combinations of which parent supplied the body and which supplied the controller. They also check a growing bud through save, maturation, reproduction and fusion.

The finder checks both links and all three cell identities. It prefers a recorded division. In descendants without that birth note it tracks the straightest inherited two-link corner with no direct link between the tips and a second route around the joint. This is a geometric observation. It cannot identify every ancestral division, especially on an open chain. Only the selected body sends detailed angles. One extra bit per organism carries availability in the viewer.

### Following a material origin

A 4× WebGPU trial with seed 7319 started with 704 organisms. In 7,200 ticks, 9,144 births included 35 new divisions and seven fusions. Of 121 newborns with a cycle outside the span of triangular faces, 88 carried one without a new division. All 88 had a recorded parent with such a cycle. In 23 cases there were two parents, and in four of those only the pollen parent had one. At the final tick 55 residents still carried these plans. A living resident can have lost the relevant cells during development.

The first divided link appeared at tick 18 in #719. Its joint was a jet. #719 gave rise to #1078, then #1078 gave rise to #1399. Those two parents produced #2792. The identifying mark on the joint is still `locus/719/7`. Another seed, #2503, acquired the same joint from #719 through pollen. Each of these births is in the trial's admission log. A single trial establishes a possible route through generations, without establishing how often it will persist.

### Which way does it fold?

Starting at tick 2,400 in the same saved world, replay 900 native WebGPU steps. For #2792 only, temporarily set the discharge speed limit of selected jets to zero during the physical update. Keep sensing, command generation and ordinary expenditure active. The controller and environment can respond to the changed motion. Track the same two rigid links by the three cell origins. Here the angle is **signed** to distinguish opposite sides of the straight position. Each trial began at +17.4°. No spring recorded active muscle tension.

| Jets allowed to discharge | Tick 2,700 | Tick 3,000 | Tick 3,300 |
| --- | ---: | ---: | ---: |
| All three | +30.5° | +103.2° | +117.2° |
| Two outside the joint | −98.9° | −106.0° | −115.2° |
| Only the joint | +109.8° | +131.5° | +129.9° |
| None | −97.5° | −114.0° | −96.7° |

The jet affected the direction of folding in this particular environment. A bend on its own says little about the source of motion. The animal also bent with every jet blocked. These trials do not establish that the controller learned to use the joint or that the motion benefited reproduction. Compare runs within the same backend. The Chrome recording and native replay agreed early on but the joint positions differed by 2.76 world units at tick 3,261.

## Learned connections on deeply nested organs

A cell grown during life needs a stable address before an offspring can express a learned connection on the corresponding tissue. The address identifies its inherited site, paid build, slot, mirror, kind of support and handedness. The two supporting cells contribute their own addresses and roles. Until rules 38, an address longer than 216 characters fell back to an identity local to that body. The organ could still function. It could not pass learned weights through that address, and organs growing from it could lose their addresses as well.

In an 8× rules 34 basin with seed 1321, seven snapshots from tick 600 through 4,200 contained 56 unnamed buds awaiting emergence. For 44 of these observations the stored anchors already required more than 216 characters, even using the shortest possible spelling of the hand. For example, the swimmer bud on #2350 at tick 1,200 required at least 220. These counts can include the same body at more than one census.

From rules 38, short addresses stay intact. If an address would overflow, the cell stores a fixed-size tag after its ordinary site and slot information. It also retains the full ordered references and the distinct ancestor records they depend on. Siblings, mirror images and copied instructions remain separate. At conception the inherited sites and blueprint anchors must exist. At expression the exact ancestry records must agree before a dormant connection can affect a sensor, motor, local neuron or delayed response. A tag match alone is insufficient. Pollen, resting embryos and saved worlds preserve the evidence.

The tradeoff is additional storage for affected cells. In a controlled three-slot tip experiment, affected bodies cost a median 1,356 extra uncompressed bytes. The evidence grows with distinct ancestors. The existing 16 MiB limit per body record remains. Older saves retain their original rules and cannot recover missing anchors retroactively.

In 64 paired developmental tests, 59 last tips previously lacked a transferable address. All 59 acquired one and 55 children grew the matching input. At first expression those 55 received exactly one quarter of the measured parental weight change. Of these, 28 used direct inheritance and 27 used the pollen representation. The experiment made growth opportunities abundant. It tests the mechanism and says little about how often such structures survive in the ocean.

Run `node --test node-harness/tests/deepDevelopment.test.mjs` to exercise deep chains, copied and mirrored sites, mismatched ancestry, living organ selection, queued buds, released pollen and delayed neural transfer.

## How freely a joint bends

In two earlier 8× archives, the median angle between unbraced arms differed from its birth angle by 42.5° and 47.5° in living animals aged 480–999 ticks. In triangles the corresponding differences were 0.73° and 0.69°. The comparison used surviving material in the rules 37 basin with seed 1321 and the rules 38 basin with seed 7319. Some motion can be useful. A loose joint also makes an inherited angle hard to sustain.

Rules 41 let a pivot inherit a continuously variable resistance to bending. Zero leaves it free. A separate value in the growth program governs single-link tips built during life. Either can change through mutation. A pollen cross can combine one parent's frame with the other's growth program. A fully triangulated fan has no additional force. The founding frames store the material for possible later expression. Half of the initial draws produce zero and the rest are uniform between zero and one.

For an open joint, two rods define a signed angle relative to one another. Its unloaded direction comes from the inherited geometry or a bud's own moving construction axis. The force tries to restore that opening as the animal turns. The arm remains flexible and a muscle, a collision or the current can bend it. A growing tip starts with zero load and stiffens gradually. Losing one of the three supporting cells retires the joint. A nearby cell cannot substitute for it.

The [angular force](../sim-server/public/full-sim/js/engine/bending.mjs) follows the gradient of the energy K(1 − cos(θ − θ₀)). The additional drag acts on relative rotation. The three reactions balance force and torque. For unloaded lengths a and b, K is 36 times the material value times (ab/(a+b))², shared between independent openings at a frame pivot. The first spoke in each connected group of triangles serves as its reference, so inherited link order can matter at a hub. A bound using the time step, effective inertia and shared supports softens extreme loads as rods collapse. Stiffness changes during that limit and maturation. The model assumes no extra metabolic charge for the passive material.

### Opposing currents

A paired test used 31 intact, neurally controlled animals with an inherited terminal chain from the two earlier 8× runs. Each began at rest in its own inherited pose, at full energy, retaining its learned controller. In each 240-tick trial the only treatment was the bending value on existing pivots. We measured absolute errors relative to the inherited angle over the last 120 ticks. Motion measures absolute angle changes between observations 12 ticks apart across the trial. Each animal has equal weight.

| Opposing streams | Free | Material 0.25 | Material 1 |
| --- | ---: | ---: | ---: |
| Mean angle error | 41.65° | 28.94° | 17.84° |
| Mean angle change per 12 ticks | 4.54° | 3.66° | 2.88° |
| Observations with endpoints closer than 70% of their planned separation | 13.8% | 10.8% | 5.2% |

All 31 animals stayed closer to their inherited angles on average at maximum stiffness than with free joints in the opposing flows. They also moved less at those joints. These selected mechanical trials leave open which tradeoffs help an animal acquire energy or reproduce in a crowded world.

Run `node --test node-harness/tests/bending.test.mjs` for the force, loss, mutation, pollen, dormancy, germination, maturation and save tests. Existing archives keep their original mechanics.

### Watch an elastic joint in its own moving frame

Choose **Find an organism → Elastic joint**. Select one of its rows under **Elastic joints**. The three cell numbers show the two arms with the pivot in the middle. Each row follows those three material identities when other cells grow or die. The pin ends when a support is lost. **Frame** means the joint came from the inherited structure and **Growth** means it formed as a new tip matured. The earlier **Living hinge from the plan** search detects a geometric corner and does not require a restoring force.

Gold follows the living arm. Hold its first link fixed and imagine rotating the second to the unloaded angle, keeping its current length. The blue mark shows where its end would be. On the six-second plot, zero is straight. A positive angle bends clockwise on the screen and a negative angle bends the other way. The pale blue dashed line shows the resting bend. An angle wrap breaks the trace. The stiffness number is K at full growth before any temporary numerical limit.

At tick 1,200 in an 8× rules 41 basin with seed 1321, 768 of 5,419 living bodies had 1,576 elastic joints. Of those bodies, 251 had at least one in their inherited frame. Over the preceding 600 ticks the observation covered 919 distinct individuals and 725,256 joint samples. No sampled endpoint reached the emergency stiffness limit. This does not rule out limiting inside a physics step.

Replaying the 600 steps on native WebGPU matched the uninterrupted checkpoint after decompression, SHA-256 `2b63b0338cfcd1e017489938242c2f0c53be0ecc6c27a640046c32a50c8a17b8`. The median of the last 120 steps was 223.39 ms. Repeating only the angular force calculation on the final pose, including the scan over the population, took 0.334 ms per pass in the median of 11 batches of 240 passes. This isolates calculation time on one fixed geometry. It excludes birth, growth, storing the genes and displaying the result.

### A growing arm on #3357

![A growing arm with a living gold angle and a pale blue direction at rest](images/flexing-arm.jpg)

The 8× replay followed the same three cells on #3357 from tick 600 to 1,200. The newest cell was 25.7% through maturation at the start. The number of elastic joints rose from one to two at tick 635, then to three at 693, four at 1,085 and five at 1,196. The first joint had low stiffness, K of 0.800, and a rest bend of +3.51°. Its measured signed bend ranged from −157.17° to −8.79°. The gold and blue lines can separate substantially. This recording alone cannot attribute the motion to the nearby jet.

With a [private watch link to the paused tick 600 archive](LARGE-WORLDS.md#record-a-linked-world), the following records one frame per completed tick. Each JSON entry identifies the selected material, its angle and the number of active joints. The one-based row number is resolved only on the first frame.

```sh
BASIN_WATCH_URL="$BASIN_WATCH_URL" node scripts/record-basin.mjs --watch \
  --fps 24 --seconds 25.04 --camera follow --follow 3357 --joint 1 \
  --width 1344 --height 864 --span 84 --out arm.mp4 --metadata arm.json
```

The recording contained 601 distinct frame hashes. The selected material key remained constant and its final checkpoint matched the tick 1,200 digest above.

## A brace can appear or disappear

Starting with rules 42, two cells that share a pivot can gain or lose a passive connecting spring at conception. Their two original links to the pivot stay intact. A mutation can unlock part of a frame while leaving all its cells and muscles in place. Whether the joint resists bending depends on the stiffness it inherits. The inspector marks a new brace in solid gold and a removed one with gold dashes on the inherited drawing.

A proposal picks a pivot and two different neighbors once. Adding the brace leaves the pivot's degree unchanged, so selecting this particular pair is equally likely on the reverse proposal. Only an empty triangle with no other route around the pivot qualifies. A muscle cannot be removed this way. Both directions check the closed geometry for cell intersections, crossed springs and excessive span. The new spring begins at rest and adds a new strain input. Other connections still match their inherited material.

![Four successive relatives lose and regain a brace, with a separate matched flow comparison below](images/brace-family.png)

The four plans above come from the deterministic CPU regression basin with rules 42 and seed 2015. At ticks 1,445, 1,791, 2,268 and 2,617, inspect the newborns in the diagram. The connection between `locus/199/5` and `locus/0/1` disappears in #248 and returns in #373. All four lack neural control. The sequence illustrates inheritance and reversibility. It says little about the frequency or fitness of either configuration in large worlds.

For the separate mechanical comparison, 40 neural donors from two 8× archives supplied four versions of the same body each. Each set started with the same pose and flow. The open joint carried either zero stiffness or a bending gene of 0.7. Over the last 120 of 240 ticks, the elastic joint deviated less from its inherited angle than the free one in 39 of 40 sets. Restoring the brace reduced mean deviation again in 38. Two free specimens and one elastic specimen showed crossing springs at some point in the measurement window. Birth geometry alone cannot keep flexible bodies from folding across themselves during motion.

The initial mesh has many more opportunities to release braces than to add them. A seeded sample of 12,000 conceptions from early parents produced 388 releases and 36 additions. In a separate control applying only this mutation to fixed sets of cells, all 132 starting frames had gained a brace at least once by 256 proposals per frame. Those repeated proposals omit selection, other mutations and life history. Measure changes in shape and reproduction separately in the full simulation.

## A branch can press against its own frame

A swimmer can grow between two arms and hit a link on its way out. From rules 44, a cell pushing on a link elsewhere on its own body transfers force to both supports. The contact can redirect its motion, bend the structure or push it back. Contact leaves motion along the link free. Each world retains the physics it started with.

![One tip crosses a link under rules 43 and presses against it under rules 44](images/branch-contact.jpg)

In a 4× CPU world with seed 2015, organism #1031 gained the marked swimmer at tick 612. Under rules 43 the new tip crossed the blue link at tick 642. The other panel shows the same initial body under rules 44. At tick 650 the tip remained almost one radius away on its original side. Both tests started with the same rules 43 save at tick 600, changing only the rules header in a research copy before restoring the second world. Starting a fresh world with that seed under rules 44 will give a different history.

### What the solver does

1. Find nearby cells for each link using a pair of 16-bin masks. Skip the two endpoints. Work on each body individually and use its own speed and radii to bound the search.
2. Compute how far a cell and the moving link would travel during the next step. A fast glancing strike can hit even when the nearest point would miss. Check where the paths cross during the step. Distribute the normal impulse by mass and distance along the link. Fixed supports absorb their share.
3. Recheck after an impulse in case the moving cell meets another link, up to twelve passes. Keep track of links already pressing into a cell. When rigid links correct their lengths, share the proposed displacement with those loaded contacts, without adding velocity. This matters during growth when a strut can pull a tip through a link after the free motion has finished.

### Paired whole-world observations

Each row follows one starting save twice, changing only the contact rules. Count an organism once if it developed a new crossing of two links that do not share an endpoint. Exclude pre-existing crossings and inspect every completed pose.

| Starting world | Living at start | Ticks observed | New crossings under 43 | Under 44 |
| --- | ---: | ---: | ---: | ---: |
| 4× CPU, seed 2015 | 1,067 | 601–792 | 21 | 0 |
| 8× native WebGPU, seed 1321 | 8,758 | 3,601–3,720 | 174 | 1 |

In the 8× trial the remaining new crossing happened during reef contact. Among 269 organisms with a released brace, mean observed hinge travel was 0.346° per tick under rules 43 and 0.343° under rules 44. There were eight new crossings in that group under rules 43 and none under rules 44. Of 385 surviving bodies already tangled at the start of the second trial, 330 were still tangled at the end. The contact can impede untangling too.

The first contact pass and its retries took about 3.4% of measured step time in an instrumented 8× run. In separate paired measurements on 2,920 bodies from the starting pose, sharing the rigid correction cost an additional 0.05–0.13 microseconds per body. Compared with solving contact during free motion alone, the share of rigid lengths more than 10% from rest increased from 0.0168% to 0.0239%. The comparison covers a short interval. It cannot predict how joint shapes or reproduction will evolve over longer runs.
