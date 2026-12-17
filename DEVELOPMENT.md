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

A crowded, homogeneous world is a failure mode. Measure surviving and effective founder counts, dominance, successful reproduction over multiple cohorts, spatially distinct ways of life, and changes in behavior within a lineage. Compare many seeds over long periods and observe recovery after disturbances. An occasional sweep or extinction is a useful outcome. Persistent collapse to the same strategy across runs is a signal to investigate the environment and tradeoffs.

Explore emitters as physical organs whose secretions move with the fluid and can change chemical exposure, visibility, signaling and the emitter's own surroundings. Feed sensed conditions, proprioception, contact and feedback into the controller. Test for acquired reactions to these signals with matched controls. Do not assign fixed meanings like danger or food to a color. Look for interactions between mechanisms, including shelter that changes both visibility and the settling of seeds.

## Fidelity takes precedence over real time

Scale the original continuous physical simulation. Every creature at every distance keeps its mass points, deformable springs, neural state, physical controls, aging and reproduction. Food, fluid, force and contact remain active outside the viewport. Keep useful broad-phase acceleration, GPU compute and renderer culling. Never replace organisms with a lattice, proxy agents, regional population estimates or an easier interaction model to hit a count. Report the actual number of simulated bodies, points, springs, particles, field cells and ticks. Slower time is acceptable. Record complete simulation runs for smooth later viewing and distinguish a visual playback from a resumable world save.
