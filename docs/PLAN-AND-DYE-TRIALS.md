# Body plans, dye costs and prey capture

## Starting a world

In **Environment → Population floor → Choose plans for a new world**, select any nonempty combination of Worms, Radial, Bilateral and Freeform. The same controls are in **Start a world**. Check **Allow dyes** to include the chemical system. A fresh browser tab uses the first three plans, no dyes, no eyes, genetic rhythms and a floor of 10 per enabled plan. Clear the floor checkbox for an unassisted run. The live floor control can still be changed during a run.

Plan and dye choices take effect at world creation. Changing the settings in the dialog does nothing until Start simulation. This avoids killing excluded residents or invalidating their offspring, stored pollen, pending growth or seed bank. Loading a save restores its own selection. Worlds without feature metadata keep all four plans and active dyes. The original unrestricted Archipelago reached the previous checkpoint's exact save hash at tick 2,770.

- Restricted starts choose uniformly among enabled plans for each founder. Births, including dormant embryos from a pollen cross, use the same eligibility rule. A structural mutation outside the selection falls back to the parental blueprint. All-four mode keeps the historic generation and mutation stream.
- The census counts **inherited plans**. Losing a limb, shedding a cell or growing unevenly can produce a lopsided or very small animal. Even a three-cell plan can qualify if it retains the defining structure. No artificial size bonus or mortality rule was added.
- With dyes disabled, emitters are absent from founding, mutation and growth. Organisms skip chemical sensing, binding, resistance costs, secretion and dye transport. Venom, mucus, mechanical injuries and cleaning of other substances still operate. The worker and GPU transport two velocity planes. Nutrients and food scent still move. Old archive layouts keep zero-filled RGB planes for compatibility, so the reduction in GPU traffic does not apply to archive size.

Examples for a browser URL are `?plans=segmented&floor=0` and `?plans=radial,bilateral&dyes=1`. Use `free` for Freeform. The new-world form also works when the floor is off. See [headless controls](HEADLESS.md) for scripts and low-level replay defaults.

## Rendering on

Chrome 159 on Apple Metal, seven helpers including water, Archipelago seed 1467904446, normal body size, hardware WebGPU, 4× speed, pixel ratio 2, eyes off. The benchmark times settled simulation ticks with ordinary viewer packets and rendering. The target is 240 ticks/s, or 4.17 ms per tick.

At 4× size and ticks 250–850, the three-plan start gave **103.81 and 108.32 ticks/s** without dyes and **103.28 and 103.89** with dyes, in on/off/off/on order. The means differ by about 2.4%. Even the faster mean reaches only 44% of the target. An 8× smoke run without dyes at ticks 250–550 advanced at 28.33 ticks/s, ending with 705 animals and 9,756 cells.

The later 4× comparison ran the four settings in the order below, then reversed that order. All eight runs finished the same 600-tick window with no instability removals or introductions. Each configuration repeated its own final save hash. The machine had competing workloads. In particular the large spread between repeats in the last row makes a ranking of these worlds unreliable.

| Enabled plans | Dyes | Ticks/s at 2,170–2,770 | Final animals | Final cells | Predation share in window |
|---|---|---|---:|---:|---:|
| All | On | 57.46, 54.88 | 282 | 3,942 | 3.29% |
| All | Off | 58.74, 49.32 | 241 | 3,448 | 10.70% |
| Worms, radial, bilateral | Off | 33.57, 51.06 | 297 | 4,299 | 2.12% |
| Worms, radial, bilateral | On | 12.32, 61.86 | 248 | 3,711 | 1.31% |

A seed identifies the landscape and initial random stream. Changing the organ pool or plan sampler also changes the founders. For instance the new default has 25% more cells at tick 2,770 than the dye-free four-plan run. The 10.70% figure is worth revisiting across seeds and generations before attributing it to a particular anatomy.

A separate run with `--phases` measured 53.56 ticks/s on the new default in this later window. Of 18.67 ms per tick, 6.06 ms went to applying body updates and handling births, 2.30 ms to the contact and filter phase, 2.28 ms to building display packets, 2.04 ms to motion setup and 1.67 ms to the contact grid. Waiting for the water worker took 0.35 ms. The interval that includes chemistry took 0.19 ms with dyes off and 0.65 ms in the corresponding dye-on run. That dye-on run had fewer cells and reached 56.54 ticks/s. These are coordinator wall times with overlapping workers. They point toward moving whole sequences of updates together and limiting copied data.

## Isolated water cost

The water benchmark captured 280,815 merged deposits from ticks 33–64, including 17,626 with pigment, on a 384 × 384 grid. Two workers started at the same velocity, nutrient and food-scent state. Both received the same velocity inputs. The full solver also received the dye transforms. Each 32-step block included publication back to the CPU and nutrient and scent transport every fourth tick. After two warmup pairs, the two solvers alternated order for 12 pairs.

| Water calculation | Median ms/step | Velocity and pigment readback |
|---|---:|---:|
| With dyes | 0.705 | 2,949,120 bytes |
| Without dyes | 0.560 | 1,179,648 bytes |

The median paired saving was **0.153 ms, or 21.4%**, with a saving in all 12 pairs. The two shaders showed small floating-point differences. After 448 steps the relative L2 error was below 0.000001 for each velocity component, nutrients and food scent. The water worker overlaps other work, so only the part that delays the next tick can translate directly to higher throughput.

## What persisted without introductions

Two 4× runs used the new plan and dye choices, with the population floor disabled from tick zero. Both reached generation eight by tick 6,000. Neither removed a body for a physics failure. These are short observations of two ecosystems. Both were still growing.

| At tick 6,000 | Archipelago 1467904446 | Tidelands 502223776 |
|---|---:|---:|
| Births / deaths | 595 / 168 | 472 / 223 |
| Worms / radial / bilateral | 173 / 149 / 281 | 119 / 109 / 197 |
| Living cells | 7,424 | 6,095 |
| Animals with at most three living cells | 30 / 603 | 16 / 425 |
| Inherited plans with at most three cells | 0 | 0 |
| Majority lifetime intake from light / food / prey / no majority | 297 / 295 / 3 / 8 | 208 / 210 / 2 / 5 |
| Share of energy from light / food / prey over final 1,000 ticks | 53.42 / 43.99 / 2.59% | 50.41 / 48.19 / 1.39% |

The energy totals include animals that died. Food includes seeds and edible particles. The lifetime counts classify survivors using a strict majority. Neither measurement says how an animal obtained a meal.

### Following individual approaches

Every six ticks, the audit checks the same approach criteria as Watch pursuit and Watch chase. An animal needs a forward steering contribution, physical motion toward the target and at least ten units of closing distance while still separated. Count the first qualifying approach per animal for each source. Give it 120 more ticks. A particle bite must pay from the same particle on the same walk. A fang meal must come from the same prey animal, including payments through connecting tissue. No seed pursuits enter this particle count.

| Outcome | Archipelago | Tidelands |
|---|---:|---:|
| Particle paid after approach | 39 / 208 | 45 / 149 |
| Prey paid after approach | 11 / 70 | 3 / 63 |
| No meal, recorded unpaid fang strike | 0 | 0 |
| No meal or recorded strike, overlapping cell disks observed | 9 | 5 |
| No meal, recorded strike or observed cell overlap | 50 | 55 |

An end-of-tick disk check can miss a brief touch or a crossing between cells. A strike requires reaching the engine's strike calculation. The audit does not count every geometrically possible attempt. Drifting with the current can help close a gap. A matched replay with the steering signal removed is needed to establish causality. Repeating both runs with the additional overlap and strike observations left every sampled census, intake and feeding count unchanged.

**First follow-up.** Split the 105 unresolved approaches by initial gap, loss of the sensory target, relative swimming speed, turning and remaining time. Replay identical encounters with the inherited steering gain muted and with target motion held out of the sensory input. Measure closing speed relative to the water, where the fang ends up, energy spent and the target actually bitten. The 14 overlaps without a recorded strike warrant a separate check of access to the fang. These data offer little support for changing armor or bite rewards first.

### A sequence for feature comparisons

1. Use closed runs across multiple seeds and at least one regional climate cycle. Track reproduction by diet and plan, living versus inherited size, regional occupancy and distinct surviving lineages. Report floor-assisted runs separately.
2. Add Freeform alone, then dyes alone. Repeat optical eyes and adaptive/neural control as separate additions. Match selected-animal tests by a common starting save where possible. Save full population counts alongside throughput, time per cell and per spring, GPU transfers, packet time and worker misses.
3. Profile optional observer costs before removing more biology. Compare live follow lists and historical inspection bookkeeping with a capture-only path. If an ecological simplification is needed, isolate organism-to-organism field forces or pollen recombination individually. Record changes in mating, range expansion and encounter outcomes. Disabling currents, contacts or remote updates would invalidate these comparisons.

## Parallel soft bodies

The engine already assigns bodies to CPU workers and solves independent meshes concurrently. Each tick still has shared contact, energy and particle decisions. The existing [GPU Lab spring work](PIPELINE_MATH_SIDE_BY_SIDE.md) contains a constraint solver and node reduction. Its constraints differ from the live spring forces, motor loads, damaged links and adaptive substeps.

The new [WebGPU force experiment](../scripts/bench-spring-gpu.mjs) uses a real tick-60 pose with 176 animals, 2,202 nodes and 2,478 springs. One GPU invocation owns one node. It gathers incident spring forces in the same order as the JavaScript solver. This evaluates each edge twice and eliminates competing writes. All 4,404 force components were compared against JavaScript. Relative L2 error was 0.00000322, with peak absolute difference 0.000697 against peak force 273.54.

| Frozen-pose force pass, nine rounds | Median ms/pass |
|---|---:|
| JavaScript | 0.081 |
| GPU, 64 dispatches per batch, data already on device | 0.020 |
| GPU, one dispatch and synchronization | 0.255 |
| GPU, packing, upload, dispatch, readback and scatter | 0.360 |

This measures one calculation repeated at a fixed pose. It excludes integration, biological updates and collisions. The fourfold throughput advantage inside a batch disappears with a per-pass CPU round trip.

**Architecture to try next**

- Keep positions, previous positions, inverse masses, active muscle loads and incident links in persistent GPU buffers. Bucket independent bodies by their actual required substeps and workgroup size. Run force gathering, integration, internal collision and motion guards together. Rebuild affected ranges on growth, cutting or repair. Use the production CPU solver as the reference. [Small Steps in Physics Simulation](https://mmacklin.com/smallsteps.pdf) motivates testing short mechanical substeps before relying on more iterations of a single long step.
- For a constraint-based alternative, [GPU-based position dynamics for deformable bodies](https://publications.lib.chalmers.se/records/fulltext/219708/local_219708.pdf) partitions constraints into groups with no shared nodes. Process each group across the whole population. Test graph coloring for stable internal links and [Jacobi constraint averaging](https://mmacklin.com/uppfrta_preprint.pdf) for changing contacts. Check slipping grips, compression, recoil, tearing, swimming speed and momentum in dense groups. High-degree hubs and persistent stacks are important failure cases.
- [XPBD](https://mmacklin.com/xpbd.pdf) offers explicit compliance but loose solves can still soften the material. [Fast Simulation of Mass-Spring Systems](https://graphics.berkeley.edu/papers/Liu-FSM-2013-11/Liu-FSM-2013-11.pdf) alternates local spring directions with a prefactored global solve. Topology changes and time-varying stiffness increase the cost of reusing those factors here. Treat these as controlled alternatives to the existing mechanics.
- Extend the same persistent layout to broad-phase bins, candidate pairs, sensory queries, steering and metabolic requests. Resolve contested food, light and tissue withdrawals by resource so consumers cannot double-spend stock. Maintain equal-and-opposite contact updates. Draw directly from published device buffers and read back compact events, inspector requests and checkpoint snapshots. Test end-to-end throughput with rendering, high density, multiple sizes and the same resource constraints before changing the production path.

## Repeating the measurements

Run from the repository root with the usual Chrome and Playwright dependencies. The rendering measurements used the same viewer in an isolated Chrome process. Run timing jobs one at a time.

```sh
node scripts/bench-rendering.mjs --fresh --warm 250 --ticks 600 --dpr 2 --order on
node scripts/bench-rendering.mjs --fresh --warm 2170 --ticks 600 --dpr 2 --order on --dyes
node scripts/bench-rendering.mjs --fresh --warm 2170 --ticks 600 --dpr 2 --order on --plans segmented,radial,bilateral,free
node scripts/bench-dye-flow.mjs
node scripts/bench-spring-gpu.mjs 60
node scripts/audit-plan-ecology.mjs --ticks 6000
node scripts/audit-plan-ecology.mjs --ticks 6000 --habitat tidelands --seed 502223776
```

Combine the two flags for the old unrestricted setting. Use `--floor` in the ecology audit to allow introductions. Add `--no-floor` to the rendering benchmark to exclude them.
