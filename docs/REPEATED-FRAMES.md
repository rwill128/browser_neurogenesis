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
