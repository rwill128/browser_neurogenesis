# Following a stroke

In a new basin, open **Find an organism** and choose **Pushing water with a swimmer** or **Discharging a jet**. Select a match and follow it. The compass in **Body motion** shows where the mass of the animal is going. **Water impulses** shows where each motor pushes the water. The two arrows can point in different directions while an animal turns, coasts, or pushes against a current. Pause and step one tick to separate successive commands.

## Two independent physical traits

A single body can lose a motor and still keep its surface properties. Neither property assigns a purpose to any movement.

- **Water coupling** controls how strongly the current picks up the body, how much drag slows it and how much passive flow its motion induces. The founding population samples the range 2.5% to 100% uniformly on a log scale. Direct offspring inherit the value with a multiplicative perturbation controlled by the mutation setting. Pollen and recipient values combine in log space before mutation. A slippery animal coasts farther. It gains less free transport from a current and must redirect more of its previous momentum to change course.
- **Thrust shared across body** is the fraction of each applied impulse transmitted immediately through the connected body. The inherited motor capacity `k` determines this fraction as `k / (1 + k)`. The remainder loads the motor cell locally. Both the shared load and the local load act at the original lever arm, so an off-center force can still turn the whole animal. Actual acceleration depends on total mass and the distribution of mass about the center.

These rules start at version 62. Earlier saves retain their physics. The independent founder draw preserves starting anatomy, controller weights and initial positions for comparisons with rules 61.

## Resting a motor

From rules 63, swimmers and jets can use zero effort. Each fresh decision still samples a magnitude and an angle from the controller. Zero or negative magnitudes deliver zero thrust. Positive magnitudes give a fraction of full effort equal to the hyperbolic tangent of the sample. The new curve makes high effort easier to reach too. A motor at rest adds no effort cost and contributes no directed wake or recoil. The animal still pays its general and neural costs. A held idle command stays at zero until that motor is sampled again.

The inspector keeps the signed samples. The next decision gets a copy of the physical command, with both components equal to zero for an idle motor. The **Neural command** comparison uses the same random draws to show what the inherited genetic connections and the living connections would each have commanded. Only active commands have a bearing. Rules up to 62 keep their sigmoid response and original random sequences.

From rules 64 through 111, an idle motor contributes its signed effort sample to learning and leaves its unused direction out. From rules 112, [the probability of resting](MOTOR-LEARNING.md) replaces the individual idle draw in learning. The unused direction still contributes nothing. The previous stroke can still receive delayed credit while the motor rests. Both original draws remain available for inspection. This matters because the same draw with different neural connections can put an idle motor back in motion.

To test this, reflect the random angular deviation around the mean only on idle samples. This leaves every force, sensory observation and energy change identical through the first ten ticks. In three 2× CPU basins, 471 animals had the same history and observations entering the next decision across the test arms. Under rules 63, reflecting those unused angles changed 109 of 382 fresh motor vectors by at least 1% of maximum thrust. Excluding idle directions from both learning pathways eliminated that sensitivity. This tests noise in the update, independently of foraging performance.

In three 4× CPU basins (seeds 7319, 1321 and 42), 1,686 of 3,369 opening motor commands were idle. Over the first 120 ticks, all motors on a body rested together on 101,016 of 270,893 body ticks with known commands. The mass center still moved an average of 7.0 world units per second during those ticks. Currents, contacts, stored momentum and muscle work can all move a coasting body.

Reinterpreting the same 435,932 motor ticks from rules 62 at their original local energy prices reduced the immediate motor bill by 28.9%. Effort above 90% became more frequent, rising from 3.6% to 9.8%. These estimates hold draws, cooldowns and world state fixed. They measure the effect of the control curve and do not establish that the animals learned when to rest.

## When a motor ages

Choose a cell in **Water impulses**. In new worlds, an aging motor shows its remaining strength and its effort cost relative to a young cell given the same command. The first number describes how strongly it can push before dye, current and clipping. The second describes the cost of operating that motor alone. Basic metabolism, the extra cost of a fresh decision and local resource conditions still apply. A resting motor spends no effort.

A cell loses strength linearly during the last fifth of its life. The age factor falls from 1 toward 0.2, and its square scales the effort cost. Older versions charged jets on this curve but kept the full discharge whenever the weakened command passed the start threshold. Rules 90 scale each jet's discharge before the existing dye and flow limits. The water and recoil use the same accepted vector. A motor holding a command can weaken without making a fresh decision. The brain keeps its original command. Swimmer mechanics, lifespan, growth and reproduction are unchanged.

The cell ages after integration. For a recorded impulse the panel uses the cell's age at the beginning of that tick. It omits the comparison when no measured sample exists. Earlier worlds keep their previous jet physics, even across a new save.

In a controlled replay of organism #6's first sampled jet command (seed 7319), the isolated motor sent 6.756 units of momentum to the body at full strength. At age 1,348 of 1,349, it used 4.12% of its young effort cost. The old jet still delivered 6.756 units. Under rules 90 it delivered 1.371 units. The test compares the movement of every cell with a matched idle step, checks angular impulse at the nozzle and accounts for clipping in the water grid.

Two native WebGPU comparisons started with the same locations, cell types and energy through the sample at tick 928. The first discharging jet affected by age appeared at tick 946 on 4× Archipelago seed 7319, and at tick 930 on 8× seed 1321. By tick 2,700 in the 8× rules 90 world, 32,685 of 536,902 jet requests reaching the fluid calculation came from aging cells. Of those, 16,815 reused a previous command. These counts measure how often the correction applies. They cannot establish an adaptive benefit.

## Sensing motion

In rules 65, a brain receives three signals from its own body before it chooses an action. **Forward** and **lateral** measure motion along and across the same axis the eyes and motors use. **Turn** measures signed rotation. The inspector shows what the brain just sampled. The compass above it shows where the body is now going, after the new action and contacts.

Use the current and previous Verlet positions of surviving tissue. A new cell has no measured interval and a fixed cell contributes zero displacement. Weight translation by mass. Fit the rotation between the two centered sets of positions using the angle of the summed cross and dot products. This keeps a new leading cell from reporting a fictitious half turn when the old one dies. The reading includes drift from currents and momentum retained after collision resolution. A rock can separate overlapping bodies without leaving them moving at the apparent speed of that correction.

Divide the two translation components by the same square root of 0.35² plus squared speed in units per tick. Divide the rotation by the square root of 0.05² plus squared turn in radians per tick. The resulting channels run from −1 to +1 and preserve the direction of travel. Their connections start at zero. All three add neural maintenance cost, support mutation and can carry part of a parent's learned change. A newborn receives no previous observation.

In a 4× CPU basin with seed 7319, repeat every freshly sampled jet and swimmer decision for the 16 ticks after 600, 1,200 and 1,800. Keep the prior recurrent state, all other inputs and the same standard Gaussian draws. A control with unmodified inputs exactly reproduced all 54,357 commands. Setting just the three current motion inputs to zero moved 1,762 vectors by at least 1% of full thrust. Across all the decisions, 18 commands fired only with the signals and 21 rested only with them. Removing just turn moved 801 vectors by at least 1%. These are immediate influences at the sampled decisions. They say nothing about whether moving that way improved survival.

## How a body keeps its bearings

In worlds from rules 92 the motion dial on **Organism** shows a mint arrow for current travel and a gold triangle for the direction the brain treated as forward at its last decision. An animal can drift sideways, recoil or turn between the two readings. The triangle does not show an intended destination. An older recording, an organism without a neural reading or a brain awaiting its first observation has no stored marker.

Through rules 91, the first cell beyond half its radius from the body's center set the direction. A tiny shift could swap this role between two cells. In one recorded 4× Archipelago, #2107 turned about 0.59° over a step but its reference turned −102°. The central cell had crossed the cutoff. In a detached test, moving that cell one millionth of a unit to either side of the threshold changed forward by 110.78°.

New bodies have a resting direction in the blueprint. When a child inherits a frame, shared material positions align the old and new plans. The direction comes from the parent that supplied the frame, including through pollen. It carries no parent's instantaneous pose. A novel plan without enough common tissue uses its own geometry. When sensing, a least-squares rotation fits the surviving material to the reference, removing translation from both sets of points. New buds cannot rotate that reference by shifting the center alone. Attached organs can still bend the body and change the fitted angle through real forces.

Before shedding, the body measures its heading. The survivors take their current relative positions as a new reference at that same angle. A body reduced to one site holds the angle until another site can define a turn. The replacement shape belongs only to the living animal, persists through a save and never enters pollen or a child's blueprint. A degenerate pose with no unique rotation can bridge a step using the measured turn. This avoids continually integrating angular velocity through repeated deformation or contact corrections.

The shared direction applies to body-relative sight, flow, motion and newly commanded thrust. It leaves the older world-coordinate inputs in place. A held thrust keeps its original world direction until another command. No target or swimming strategy is supplied.

### Comparing the readings on identical poses

The two columns below refer to the same consecutive observations in new native WebGPU worlds. Only the new direction controlled the animals. An observer also computed what the earlier rule would have reported for each pose. Gaps between observations were excluded.

| World | Paired observations | Old shifts over 90° | New shifts over 90° | Largest new shift |
| --- | ---: | ---: | ---: | ---: |
| 4× Tidal Basin, seed 1321 to tick 3,000 | 3,013,867 | 3,155 | 0 | 14.94° |
| 8× Archipelago, seed 7319 to tick 2,750 | 1,814,917 | 1,787 | 0 | 14.36° |

Run `node scripts/audit-body-heading.mjs basin` and `node scripts/audit-body-heading.mjs archipelago` to repeat the measurements. The largest shifts are observations, with no angular limit in the model. A real turn can still exceed 90°. These measurements test continuity. They do not measure navigation success or the survival value of a learned response.

## Mechanics

Every mobile cell has a mass and an implicit velocity given by the difference between its current and previous position divided by the time step. At each step, project those displacements onto translation of the mass center and spin about it. Apply reduced entrainment to those two components. The residual flexing and vibration still receive the original entrainment damping. Stretch, bending, self contact, grips, rock and body collisions continue to act on the individual cells.

A swimmer aims its thrust. A jet aims its exhaust and gets recoil only if the water discharge passed the flow gate. The solver converts world directions to grid components before injection and converts the accepted request back to a mechanical impulse. The grid cells are rectangular. The display reverses the same conversion for directional arrows.

For an impulse **J** at position **r** relative to the center, the shared part adds **J** divided by total mass to translation and **r** × **J** divided by moment of inertia to spin, each weighted by the shared fraction. The local part carries the rest of both momenta. All motors accumulate before a single pass over the mesh. A mass-weighted projection bound limits the nominal kinetic energy added at rest, including a model water parcel, even for simultaneous strokes. The existing energy bill still depends on exertion and whether a command was newly sampled. The fluid grid caps, mixes and dissipates input. The model does not claim global conservation of mechanical energy in that solver.

The [original Biogenesis 0.9 source release](https://sourceforge.net/projects/biogenesis/files/biogenesis/0.9/biogenesis_src_0_9.zip/download) applies cyan kicks to body velocity and retains 98% of linear and angular velocity each frame under default friction. Its random whole-body impulses illustrate the importance of persistence. Here a neural command acts through a particular point on a deformable mesh. The resulting rotation follows the anatomy and line of action.

## Measurements

In a controlled chamber, 30 swimmer bodies and 30 jet bodies taken from the same 4× basin each received a single motor command at its archived effort followed by 59 ticks without further motor force. For each mesh a paired run omitted the pulse. The numbers below are median center-of-mass differences projected onto the intended thrust axis, in world units. Negative values are downstream of the exhaust.

| Physics | Swimmer | Jet |
| --- | ---: | ---: |
| Earlier model | 0.044 | −0.046 |
| Rules 62, 100% water coupling | 0.085 | 0.024 |
| Rules 62, 10% | 0.711 | 0.491 |
| Rules 62, 2.5% | 1.072 | 0.778 |

The same intervention in a living basin kept the rest of the motors, water, learning and interactions running. Of 32 separated targets at tick 2,400, 12 swimmers and 19 jets retained their anatomy over the following second. At 10% coupling their median shifts were 0.220 and 0.440 units. The chamber and live measurements test force delivery. Neither measures a learned strategy or reproductive advantage.

Run the deterministic controls with Node.

```sh
node --test node-harness/tests/glide.test.mjs node-harness/tests/projectedStroke.test.mjs node-harness/tests/dispersal.test.mjs node-harness/tests/restingThrust.test.mjs node-harness/tests/idleDirection.test.mjs node-harness/tests/selfMotion.test.mjs node-harness/tests/motionFeedback.test.mjs
```

## When a command is too weak to move water

Several motors can push the same mesh on a single tick. The solver bounds their combined translation and rotation before it applies the first impulse. Through rules 99, even a tiny positive command could use part of this allowance while producing no wake. Starting with rules 100, it omits the motor from that calculation if it cannot reach the existing physical threshold. Its cell retains its full mass, inertia, contacts and drag.

The jet threshold uses age-adjusted effort. The swimmer threshold includes both aging and local dye. For a swimmer near the water solver’s minimum impulse, the calculation also checks the strongest wake possible under the shared limit. Only strokes certain to fall short are omitted. The water-speed test for a jet still happens at discharge, since earlier cells can change the local current on the same tick.

One 4× CPU Archipelago example with seed 1321 was animal #41 at tick 234 under rules 98. A jet had effort 0.002496, below the 0.01 minimum. With the rest of the body and water held fixed, reducing that effort to zero increased a swimmer’s output by 30.3%. The revised solver gives identical swimmer output for the two settings. This fixes a local interaction. It makes no prediction about the optimal direction or frequency of travel.
