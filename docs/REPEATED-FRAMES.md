# Inherited arms

[Landmark 235](https://github.com/rwill128/browser_neurogenesis/tree/stable-2026-12-18-observatory-235) is the first version with repeated arms in the initial body. New worlds from rules 87 mix these plans with the earlier irregular meshes in all four habitats. Old worlds keep their rules. No organisms are added during a run to maintain the mix.

For an example, start a 4× Archipelago with seed 1321. At tick zero, #1 has a fork near the end of each mirrored arm and #12 has four rotated arms. In a local browser the address suffix `?size=4&habitat=archipelago&seed=1321&paused=1&follow=12` starts a new run paused on #12. Restarting clears the camera choice.

## What to look for

In builds after the landmark, open **Ecosystem → Find an organism** and choose **Mirrored arms** or **Radial arms**. The second includes two opposite arms. The search requires living tissue joined to the center by both inner links on at least two arms. The reflected search requires both hands. It gives priority to living examples with extended arms, similar reach and matching turns. It cannot certify an exact symmetry of the moving outline. The inspector counts surviving arm cells and arms with both inner links separately. A fork contributes cells to one arm.

**Multiple arms from one stroke** answers a different question. It looks for surviving additions from a single [growth event](DEVELOPMENT-TIMING.md) during life. An individual can have either kind of organization, both, or neither. Recordings made before the arm finder lack the material addresses needed for the new filters. A world save contains the original plans and can supply them when opened in a current build.

## What changes together

At creation each initial body has a 64% chance to attempt a repeated frame. Both this frame and later growth sites use a path that turns in local coordinates. New frames sample reflection or rotation, spread, turn, taper, segment count and an optional fork. Placement can reject an intersecting path. After five unsuccessful proposals the original mesh generator takes over. A central chord can brace two neighboring roots, leaving the tips free to bend. The usual energy, clearance, collision and learning systems see the resulting cells and joints.

Repeated cells share initial mass, radius and bending material at corresponding positions. The same set of organ draws used by an irregular body is distributed among the rows. Where several organs of one kind are available they can occur on corresponding sites. Every physical organ has an independent neural address and actuation history. No behavior comes with a geometric pattern.

Each inherited point can carry a frame address in addition to its neural identity. On an eligible inherited joint edit, a shared turn and stretch can affect the same row of several arms. The turn changes sign across a reflection. The distal tissue follows the new joint without rescaling its internal links. The whole proposal has to pass the geometry and spring checks. Ordinary single-joint changes, pruning, cell division, organ substitution and later growth can all break symmetry. An extra cell made by independent duplication receives a fresh identity and no claim to its source's position on a repeated arm.

The frame parent supplies the addresses at fertilization. An organ tract from the other parent can change tissue without overwriting them. These addresses do not prescribe survival or reproduction. A lineage that loses all repeated positions cannot recover them from a shared joint edit alone. Later developmental strokes remain available to such lineages.

## Where a new pattern can come from

From rules 88, a lineage with no marked frame can acquire one at conception. This uses the ordinary chance of adding a point, including the parent's inherited tendency to branch. If the depth gene allows two or more cells, half the branch proposals on unmarked plans try to duplicate a connected piece of existing tissue. The initial population and all older worlds keep their own draws.

A reflection uses a spring with a single adjacent triangle. The spring is the axis and the opposite cell starts the path. A rotation starts along a spring from a single pivot. The two transformations are equally likely proposals. A rotation requests two to five arms in total. The inherited depth limit and continuation probability determine whether the walk extends beyond two cells, up to four. There is one walk per attempt. It can run into a dead end, change sides, exceed the ordinary body limit or fail the clearance checks. Every new disk must leave the same margin as branch growth, and every new link must clear unrelated tissue. The whole proposal then succeeds or fails together.

The original cells keep their identities and ties to surrounding tissue. The copy receives the selected cells' genes, their internal springs and their bonds to the shared supports. It has new neural addresses. No learned outputs are copied into these new channels. Later variation can change the two sides separately or bend corresponding joints together. The added mass affects maintenance and reproductive timing. The parent transfers the usual share of energy. The mutation adds no energy or reward.

Use **Ecosystem → Find an organism → Arm duplicated at birth** to visit an individual in which the duplication occurred. Blue rings on the inherited plan identify the copied cells. The record stays with that individual even after shedding. Descendants inherit the material addresses and can appear under the living arm filters. A child that merely inherited the arrangement does not count as a new duplication. A recording needs the extra observation bit to offer this filter.

### Two observed histories

In an ordinary WebGPU 4× Archipelago with seed 1321, two of 3,812 births through tick 7,200 introduced an arm by duplication. At tick 4,945, #1780 inherited a second jet and eye from a rotated two-cell piece of #1580. In the next 225 ticks the original jet alone pushed water on 36 ticks, the new jet alone on 39 and both on 90. The organism died at tick 5,171. Neither new branch had appeared in a further birth by the end of this run. Different discharge times alone do not establish learned navigation.

In a 4× Tidal Basin with the same seed, 13 of 3,348 births through tick 3,100 introduced new arms. Seventeen later births retained a copied position from one of these changes. One seed sprouted as #1855 at tick 1,372. The inherited frame came from pollen donor #789. A swimmer and photosynthetic cell had been reflected together. The copy survived in #2359 and #2996. A seed carrying #2996's frame grew into #4041 at tick 3,094. Its copy of the photosynthetic tip had become a mouth, and it lacked a brace to the hub. The other tip still gathered light. All four birth positions and inherited frames matched when replayed from saved worlds.

These are two short runs. The two populations differed in founding density, physical environment and reproductive history. Neither count predicts the long-term success rate of new structures.

## Follow a copy after the first animal dies

Use **Ecosystem → Find an organism → Inherited a copied arm**. It finds living descendants whose inherited plan retains at least one copied position. **Next carrier** cycles through the living animals with material from that duplication, including the individual in which it arose if still alive. The count spans the whole world even when the finder is restricted to a region. The region count describes where carriers are now. One surveyed region can contain more than one habitat island.

Choose **Different organs on copied arms** to require a living pair with different roles. The gold ring marks the position on the source arm and violet marks the corresponding position on a copy. Numbers refer to cells in the current drawing. The first differing pair in living cell order is shown. Either side may have changed. A matching pair can survive even if its attachment to the hub is lost. Use the linked arm counts above the profile to check how much remains intact.

The viewer reads the identity assigned to each germline position at its first admission. Initial arms have origins below the starting population size. Under rules 88 and 89 only a duplication produces a secondary ray with a new origin. An ordinary cell division clears that marker. Organ substitutions keep it. The finder groups by the birth that introduced the copies. It can follow a fragment even after the original, the axis or other fragments are gone. These are overlapping histories of physical parts and roles within the existing pedigree, independent of the named forms. A recording needs the optional origin list to offer these searches. A saved world with rules 88 or later can supply it directly.

### The same tip on two islands

![Parent and offspring on two islands after a seed crossing. Both original tips gathered light. The copied position became the working brain in each offspring.](images/copied-tip.jpg)

In a 12× Archipelago, seed 7319 under rules 88, #5006 gained a mirrored fang and chloroplast at tick 2,541. Two descendants had a neuron in the position first assigned to the copied chloroplast, `locus/5006/8`. The original chloroplast remained in both. At the ticks shown, the copied cell was the active neural controller in each offspring. Neither parent had an active controller. Each branch gained this role at a separate direct birth.

* On island 8, #5006 → #7101 → #10278. The new neuron appeared at tick 4,228. The animal made 56 learning updates by tick 4,794 and died at 5,032. Its parent had already lost the original tip by 4,794, so the drawing of the parent comes from 4,228.
* On island 1, #5006 → #6965 → #8611 → #10276 → #15122 → #17808. The seed that grew into #6965 launched on island 8 at tick 2,837 and sprouted on island 1 at 3,258. The endpoints were 451.56 units apart. The new neuron appeared in #17808 at 5,853. The animal made 14 learning updates by 6,000.

A second seed carried both positions from #7100 through pollen to #10421, which sprouted on island 1 after a displacement of 499.42 units and had offspring there. In both crossings pollination occurred on island 8. The islands are [reference banks](ARCHIPELAGO.md) defined from undepleted resource fields. The two branches share a recent ancestor. These events establish movement between islands and separate changes of role. They leave open whether either change improved survival or reproduction.

Through tick 6,000 the birth log contained 37 new duplications and 154 later births retaining copied positions. Of those later births, 47 came from seeds and 30 received the frame from pollen. There were 53 living carriers at that tick. At the earlier survey at tick 5,400 four of 61 living carriers had already shed all copied tissue. The position in a body plan and the surviving anatomy answer different questions.

### Did descendants use an inherited response?

Back in the Tidal Basin family, the swimmer appeared in #1855. The new eye `locus/2359/10` appeared one generation later. Six connections from changes in the three color signals at that eye to effort and direction of the copied swimmer started at zero in #2359. They reached #2996 with nonzero strengths, and then reached the embryo of #4041 through pollen. Five of the six had opposite signs in the two received sets. The eye measures pigment in the water at the target, affected by light and transmission.

A second child of #2996, **#4381**, made a particularly clear decision at tick 3,306. It was four ticks old at the end of this step and had made no learning updates. I replayed the world with those six coefficients set to zero during just that forward pass. The other eye, all measured inputs, hidden state, other outputs and random draws were held fixed.

| Swimmer control | Effort | Water impulse magnitude | Body velocity x | Body velocity y |
| --- | ---: | ---: | ---: | ---: |
| As inherited | 13.53% | 0.03355 | 4.6101 | −2.8844 |
| Six connections muted | 18.10% | 0.04507 | 4.6142 | −2.9706 |

The water impulse is the vector offered to the fluid grid before mixing. The body velocity uses the mass-weighted displacement of all its cells in world units per second. The immediate effect on motion was small. A sham edit, muting and then undoing the change before evaluation, reproduced the original complete state through tick 3,308 byte for byte. This comparison does not measure an advantage over an animal's lifetime.

To repeat this single-decision test on a compatible [native WebGPU setup](LARGE-WORLDS.md), run `node --expose-gc scripts/replay-copied-swimmer.mjs --from-seed`. A rules 88 checkpoint from tick 3,301 of this exact run can replace `--from-seed`. The script verifies the reference outcome and stops on a divergent replay.

## When new tissue changes the wiring at birth

A brain can combine up to six changing signals in each of eight learned projections. Their identities depend on the inherited wiring seed and the names of the organs involved. Before admission a new cell has a temporary name. A seed might wait for thousands of ticks before the world assigns its permanent ID.

Through rules 90 a temporary name could knock an existing connection out of competition. Even if the permanent wiring again called for that exact connection, its parent's learned weight had already been lost. The original receipt could also count weights that had since disappeared.

From rules 91 the embryo first ranks the already named receptors. Any combination of existing receptors that wins after the new cells receive their names must also win among those existing receptors alone. This lets the embryo keep all possible matches in the usual eight rows. Each row records how many motor pairs matched, including zero weights. The embryo also carries the squared changes already counted on other paths. It needs no copy of a parent's brain and no knowledge of its eventual ID. The usual final rank, including every new organ, determines which rows survive. Only an exact match transfers. The new tissue receives no assigned behavior, and the parent's training state stays behind.

### A decision three ticks after birth

In the 4× Tidal Basin with seed 1321, #770 was born to #32 at tick 103. In the earlier world 44 of the 77 matching nonzero mixed weights reached the child. In the new world all 77 did. The same jet received a slightly different command at tick 106, before the child had made any learning updates.

| Trial at tick 106 | Jet effort | Water impulse magnitude | Body velocity x | Body velocity y |
| --- | ---: | ---: | ---: | ---: |
| Rules 90 | 64.109% | 0.205063 | 1.89298 | −1.40093 |
| Rules 91 | 63.955% | 0.204349 | 1.89461 | −1.39698 |
| Rules 91 with the recovered 33 muted once | 64.109% | 0.205063 | 1.89298 | −1.40093 |

Run `node --expose-gc scripts/replay-birth-learning.mjs` with [native WebGPU](LARGE-WORLDS.md). The replay compares the input, hidden state, sensory history and standardized exploration noise. Restoring the 33 weights before evaluating the decision reproduced the unmodified rules 91 world byte for byte. This identifies an effect on a decision. The sign of any effect on reproductive success is unknown.

### Two birth surveys

For each eligible embryo the audit detached the donor's temporal weights at conception. At admission it computed a separate transfer directly from that snapshot to the final names. It compared every coefficient, including zeros, and compared the reported number of nonzero temporal changes with those actually present. The table restricts the denominator to children with new sensor labels for which the direct transfer predicted at least one nonzero mixed weight.

| Habitat and end tick | Rules | Births | Eligible children | Children missing weights | Of those, from seeds | Missing / expected mixed weights |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Tidal Basin 4×, seed 1321, 3,700 | 90 | 4,325 | 110 | 75 | 12 | 1,061 / 3,252 |
| Tidal Basin 4×, seed 1321, 3,700 | 91 | 4,447 | 87 | 0 | 0 | 0 / 2,201 |
| Archipelago 8×, seed 7319, 2,750 | 90 | 2,230 | 73 | 37 | 7 | 358 / 1,765 |
| Archipelago 8×, seed 7319, 2,750 | 91 | 2,161 | 78 | 0 | 0 | 0 / 2,039 |

The two corrected runs produced no unexpected nonzero connections or discrepancies in the number received among all 342 comparable children, including 87 from seeds. Once a decision changes the worlds diverge, so later births are independent observations. These runs cannot establish a population advantage. The [regression tests](../node-harness/tests/admissionProducts.test.mjs) include a mirrored duplication, a detached pollen policy, dormant storage, several permanent IDs for the same embryo and the rules 90 result.
