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
