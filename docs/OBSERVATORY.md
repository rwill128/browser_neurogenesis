# Archive of the first Observatory prototype

These are historical comparisons and engineering fixtures. The current simulator has much larger connected worlds, evolving branches and recurrent learning. See [large-world measurements](LARGE-WORLDS.md) and the [current controls](../README.md) before interpreting these early observations.

The most interesting part of this project is that anatomy has physical consequences. A swimmer pushes water, a mouth has to reach food, and building or powering another cell consumes resources. The Observatory brings these effects into one place where you can follow a family and change the conditions it faces.

## What the recordings showed

| Classic default at `d47bd70` | Tidal Basin |
| --- | --- |
| ![Classic camera following a small cluster in a mostly empty view](images/classic.jpg) | ![The new camera showing multiple active colonies](images/observatory.jpg) |
| The default camera stayed close to one tiny body against a large black background. The telemetry gave detail about that body but little context for the population. | The opening view shows multiple families, birth rings and food. Family colors and recent births connect the bodies in the water to the population chart. |
| ![Following an individual and viewing its ancestry](images/inspection.jpg) | ![A darkened patch in the light map](images/shade.jpg) |
| **Follow an organism.** Its outline follows the real spring mesh. The inspector separates inherited traits from growth during life. | **Change a resource.** Shade temporarily reduces the light sampled by cells. Food and stirring change the particle and velocity fields. |

Both recordings used Chrome at 1440 × 900. The 14-second baseline includes an attempt to fit the world and a wheel zoom. The 36-second walkthrough follows an organism, inspects inheritance, stirs the water, adds food, paints shade and switches to energy and diet views. Both ran near 60 animation callbacks per second on the test Mac. The videos were encoded at 30 fps. The recordings show the user experience. Different starting populations and camera views prevent a controlled speed comparison.

## Lessons from other simulators

These comparisons use the projects' own documentation. No cross-project performance benchmark was run.

| Reference | Useful design choice | How the Observatory uses it |
| --- | --- | --- |
| [Biogenesis, SourceForge manual](https://biogenesis.sourceforge.net/manual.en.php) | The properties of inherited segments can be read from their appearance. The viewer can track an organism and inspect its genes. | A rosette, fang, ring, eye or swimmer shows a cell's role. Outline color tracks a founder. The inspector reports gains and losses at birth, while Diet colors bodies by what actually fed them. |
| [The Life Engine, simulation rules](https://github.com/MaxRobinsonTheGreat/LifeEngine#how-the-simulation-works) | Cells can change function, appear or disappear. Eyes guide movement, and dead organisms become food. | Viable triangle meshes can grow outward, lose a connected tip or change cell roles. Eyes can steer swimmers. A death returns a small amount of food to the local current. |
| [The Bibites, developer overview](https://thebibites.itch.io/the-bibites) | Neural behavior, resource use, lineage history and environmental experiments give the viewer several ways to explain survival. | Inspection connects control type, anatomy, energy and living offspring. A repeatable habitat lets you change a single resource. The current implementation does not transmit learned neural weights to offspring. |

## How to read a run

- **Founder** means one of the 58 initial organisms. The starting fans, rosettes and ribbons are deliberately viable designs. Descendants come from the shared reproduction engine. The world never tops up a declining population with unrelated organisms.
- **Lineage** follows one founding ancestor. Names are labels and colors repeat. **Cell mix** counts the inherited cells of each functional type, ignoring position and spring geometry. These two measures describe relatedness and anatomical variety. Neither counts species.
- **Changed** in the replay counts births whose inherited cell mix differs from the parent's. It misses changes in shape, connection strength and maturity that leave the same cell counts. **Mutation strength** starts at 10% in every new habitat. It scales how often mutations occur and how much individual traits can change at conception. Saved worlds keep their setting. At zero, direct offspring copy the inherited plan and growth program. Two-parent seeds still recombine traits. Matching neural channels can still receive part of a learned change. New or lost channels can start with fresh weights. Growth, tissue lifetimes and actions remain variable. A seed conceived before the change keeps its existing genes. Worlds saved under rules 31 and earlier retain the old **Anatomy variation** control, which leaves some inherited traits free to change at zero.
- **Energy intake** measures gross gains, including predation transfers. The graph summarizes the last 30 simulated seconds. The map shows the dominant source for each living organism over its lifetime. The command-line report accumulates the whole run, including individuals that died.
- **Population** reflects births, starvation, aging and any other removals. A 144-organism ceiling protects the browser. Reproduction also depends on placement, available energy, local nutrients and density. Food enters from outside and spent patches replenish. This is an artificial-life model with an open energy supply.

### Does changing sunlight matter?

For each row, start Tidal Basin with seed 1321 and run 1,200 CPU ticks (20 simulated seconds) without drawing on the map. Only the sunlight multiplier changes. The Twilight Reef preset would also change food and currents.

| Sunlight setting | Alive | Founding lines left | Births | Deaths | Intake from light | Food | Prey |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100% | 53 | 17 | 71 | 76 | 68% | 27% | 5% |
| 24% | 49 | 10 | 70 | 79 | 12% | 79% | 9% |
| 0% | 40 | 8 | 56 | 74 | 0% | 98% | 2% |

Less sunlight shifted the share of intake toward food in this seed. This could reflect energy availability, changes in who survives, or both. It does not establish that a specific feeding behavior evolved.

```sh
for light in 100 24 0; do
  node node-harness/replayBasin.mjs --seed 1321 --steps 1200 --light "$light"
done
```

### Do different families persist?

Five Tidal Basin CPU runs without interventions reached 7,200 ticks (two simulated minutes). All began with 58 founders. The columns below describe the endpoint except for the cumulative birth, death and maximum-generation counts.

| Seed | Alive | Births | Deaths | Max generation | Founding lines left | Cell mixes |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 17 | 112 | 809 | 755 | 17 | 2 | 41 |
| 42 | 126 | 782 | 714 | 20 | 2 | 22 |
| 77 | 69 | 550 | 539 | 15 | 3 | 33 |
| 1321 | 83 | 455 | 430 | 13 | 2 | 36 |
| 2026 | 108 | 1,012 | 962 | 19 | 3 | 33 |

The strongest limitation is rapid loss of founding lines. Seed 1321 reached **generation 28** at five simulated minutes with 106 survivors, one founder and 43 cell mixes. Of 1,442 births, 565 differed from their parent in inherited cell mix. The 1,394 deaths consisted of 850 energy losses and 544 cases where the last cell aged out. The population balanced exactly and the 18,000-tick replay matched at every checkpoint across two runs.

```sh
node node-harness/replayBasin.mjs --seed 1321 --steps 18000
```

## Engineering decisions

The [browser entry point](../sim-server/public/observatory/app.mjs) handles input, pan and zoom, timing and panel updates. [The world](../sim-server/public/observatory/world.mjs) supplies one habitat configuration to the existing [stepper](../sim-server/public/full-sim/js/engine/stepWorld.mjs). It runs 60 ticks per simulated second with bounded catch-up. The engine still uses shared runtime configuration, so concurrent independent experiments should use separate pages, workers or processes.

The old top-level imports pointed into a separate checkout on one developer's Mac. They now forward to a single in-repository engine. The classic view and focused labs remain accessible. Newborn IDs are assigned at admission. Founder zero stays distinct from a missing parent. When old saves reuse an ID, the loader repairs identities where possible, but identical IDs in the same generation can leave parentage ambiguous.

| Work | Where it runs | Why |
| --- | --- | --- |
| Water, springs, flagella, cell membranes, food and events | [WebGL2](../sim-server/public/observatory/renderer.mjs) | One instanced draw reads live cell positions and a packed field texture. A simpler Canvas 2D renderer covers machines without WebGL2. |
| Velocity and dye | [WebGPU compute](../sim-server/public/observatory/flow.mjs) | The 96 × 96 grid stays on the GPU for input, diffusion, advection and pressure projection. Two staging buffers return completed snapshots for sensing. Excess input and time combine while both are busy. |
| Spring physics, decisions, meals, genetics, births and deaths | Shared JavaScript engine | Contacts and births change the world in order. Keeping that order preserves existing behavior and exposes a synchronous CPU replay path. The separate GPU lab still hosts experimental body solvers. |

GPU results can depend on frame timing and use different numerical approximations from the CPU solver. Loss of the WebGPU device switches flow to the CPU from the last completed snapshot. **Repeatable CPU run** uses synchronous flow from the start. Reuse the same engine version, seed, habitat and tick-timed inputs. The seed alone does not encode manual interventions.

### Measurements on Apple M5 Max

- **Fluid only.** Chrome 159 with Metal, full 96 × 96 grid, 700 velocity pushes and 140 dye deposits per step. [The flow benchmark](../scripts/bench-flow.mjs) measures 360 steps after 60 warm-up steps, in pairs including readback. One run took 1.382 ms per CPU step and 0.164 ms per WebGPU step, including 0.033 ms of submission work. Across two runs the observed ratio was about 4.5–8.4×. Rendering and organisms are excluded.
- **Shared CPU engine.** [The world benchmark](../scripts/bench-world.mjs) used Node 24.24, 100 bodies, 602 points, a 128 × 128 fluid grid, 120 warm-up ticks and 600 measured ticks per process. Across five runs per version, mean tick time fell from 6.57 to 3.19 ms. Reusing occupied grid buckets cut the median rebuild from 0.119 to 0.013 ms. The 95th percentile tick got slower, from 7.66 to 8.78 ms.
- **What explains the difference.** The original headless path repeatedly supplied tick zero to the fluid solver, triggering unnecessary empty-region updates. Forcing the same advancing schedule in both versions changed the comparison to 2.18 ms before and 3.22 ms after. The corrected solver now retains velocity through advection and reactivates expired tiles. The two revisions evolve different fields. The default-run improvement combines scheduling and implementation changes.
- **Validation.** The Node suite passed 501 tests. The nested Pages build passed Chrome checks for interaction, pausing, stepping, restarts and mobile inspection. The Interaction Lab now retires old animation loops on reset. A browser check applies four resets in a burst and confirms the embedded GPU solver keeps advancing without overlapping buffer maps. The single-file build ran from disk with zero HTTP requests in both WebGPU/WebGL2 and CPU/Canvas modes.

## Next experiments, in order

1. **Test coexistence.** Add persistent light gradients, sheltered eddies and food that enters through specific regions. Compare the same seed set over longer runs. Track lineage retention, cell mixes and diet together without introducing replacement founders.
2. **Explain a successful mutation.** Let the viewer pin a parent and a child, compare their inherited mesh and control differences, then replay each under the same resource conditions. Preserve the distinction between inherited anatomy and lifetime learning.
3. **Reduce the slowest ticks.** Measure body contacts, sensing and neural inference separately across population sizes. Test batched GPU sensing and spring calculations against the shared reference. Include transfers, frame-time tails and altered survival outcomes before adopting another solver.

See the [README](../README.md) for commands and [Workstreams](../WORKSTREAMS.md) for the source map.
