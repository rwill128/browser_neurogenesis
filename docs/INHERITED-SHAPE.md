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
