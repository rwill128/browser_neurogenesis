# Can an animal use a trail left by food?

From rules 134 each non-eye cell also [compares the current response with its own recent baseline](TRACE-CHANGE.md). [Watch one decision change a meal](trace-744.html).

[Watch the same four mouths in three copies of the ocean](food-trace-736.html). At tick 3,141, mouth 4 on #736 takes a grain worth nearly 58 energy. Mute the animal’s chemical readings and it misses that meal. Give every non-eye cell the animal’s mean reading and it still feeds. Eleven ticks later the mouth on the tip of the long arm feeds too, again in the two oceans with a signal.

![The food trace layer and measured inputs for animal 736 at tick 3001](images/food-trace-736.jpg)

In a new world, choose **Food trace → Find contrast**, then **Organism → Membrane signals**. Click a colored cell or use the arrows. Switch to **Nutrients** to compare the very same pose. The map is the water after the step. The miniature shows what the brain received at its last decision, before the body moved. This is why a cell can still report a strong signal after the grain disappears.

## What the cells can measure

From rules 131, loose plankton and remains leave a fading chemical trace. Neither live prey nor seeds release it. The trace carries no energy. It moves in the dark, independently of the local light and nutrient supply. A bright patch on this map can contain no food at all.

* Every fourth tick, the [source pass](../sim-server/public/observatory/foodTrace.mjs) looks at the energy left in each edible particle after meals and deaths. A reference grain with 62 energy releases 0.04 units split among the four surrounding tile centers. Each tile saturates at one. Eaten and expired grains release nothing.
* [Water transport](../sim-server/public/observatory/traceTransport.mjs) combines diffusion and current across shared faces, including the periodic seams. The half-life is 40 ticks. In still water a dilute pulse spreads about two grid cells in root mean square radius over that interval on a square grid. The map expands faint concentrations with a fourth-root scale. The solver and receptors use full precision field values.
* Each non-eye cell samples the water at its center. The [response](../sim-server/public/full-sim/js/classes/foodScent.mjs) is `b / (0.012 + b)`, where `b = concentration × receptor density × (1 − 0.8 × coating)`. Coating here is the **mean on that cell**. A fang still wears the [particular sectors it touches](LOCAL-COATING.md). A difference between two chemical readings could come from their coatings, the water or both.
* Receptor density is an independent inherited trait from zero to one. It can mutate, segregate through pollen and pass through dormancy. The receptors add up to 6% of base cell upkeep, proportional to density squared. The whole body pays for the machinery, including eyes and tissue without an active controller. These constants are modeling choices.
* Eyes retain their target color input. Other cells use a previously unused column for the new scalar. No bearing, distance, target identity or movement rule is supplied. The direct neural weights for the new input start at zero. Acquired weights can reach offspring. The existing membrane memory trait can retain readings over time. The [inheritance tests](../node-harness/tests/traceInheritance.test.mjs) check both recurrent and temporal paths, including a connection waiting for a limb to grow.

**Find contrast** cycles through up to 12 living animals with a measured spread of at least 0.01 between non-eye cells at the current tick. Selection ignores feeding success and movement. A save retains the physical field. The inspector needs a recorded neural observation, so a newly loaded save must advance first. A film assembled from isolated checkpoints can lack these observations throughout.

## What changed when the signal was removed?

We saved three 8× Archipelagos at tick 3,000. In each comparison we let the whole ocean run for another 600 ticks. Only one brain’s new inputs changed. The muted version received zeros. The averaged version received its own mean after binding and coating at each decision. It retained changes over time and lost differences between cells. Earlier training, receptor costs, ordinary vision and the ability to keep learning were intact. The shared motor exploration draws matched. In all six cases an instrumented ordinary run reproduced the complete unobserved end state.

Each number below is energy from loose food only. The comparison ends at tick 3,600 or death, whichever comes first.

| Seed | Animal | Local signals | Muted | Body average |
| ---: | ---: | ---: | ---: | ---: |
| 5417 | #706 | 0 | 0 | 0 |
| 5417 | #759 | 48.05 | 61.07 | 60.44 |
| 5417 | #414 | 129.58 | 172.45 | 129.60 |
| 9533 | #770 | 26.61 | 60.93 | 62.72 |
| 7243 | #736 | 195.85 | 51.87 | 306.33 |
| 7243 | #455 | 58.02 | 58.07 | 58.01 |

The IDs were selected from the opening states, before comparing outcomes. All six had a recurrent brain, a mouth and propulsion. #759 and #770 had strong offshore contrast. #706 and #736 had fed previously and had room for more. #414 and #455 were on dim shelves without a food eye. The sample deliberately favors measurable contrast. #736 was chosen for the illustrated replay after inspection.

Two animals died in some or all branches. The following comparisons stop just before the earliest death in each group.

* **#736 at tick 3,368.** The three paths measured 144.25, 143.78 and 145.50 units. The corresponding meals were worth 167.62, 51.87 and 167.62. No other source of income or loss to predators was recorded. The muted animal died at 3,369, the original at 3,560, and the averaged version still held 49.42 energy at 3,600. There were 797 matched draws per comparison through tick 3,368.
* **#770 at tick 3,464.** Both the original and muted animal took 26.61. The averaged version took 62.72. In the table above, the second muted meal came after the original died.

Changing the signal affected thrust in all six animals. #706 traveled 125.36 units with ordinary readings and 66.28 with them muted. Neither version caught anything. Path length includes drift. #759 both gained and lost energy in fights in the ordinary run, and had a surviving child in all three. The controls show that the cue can change a trajectory and a meal. They cannot distinguish learned pursuit from a fortunate change in course. No consistent advantage for spatial contrast emerged here.

The [interactive comparison](food-trace-736.html) contains all 1,529 decision poses through death or the end of observation. Its drawings use the body’s measured spring endpoints, cell radii, delivered inputs and nearby particle centers. The three clips share a scale and follow their respective body centers. Energy and payments include the indicated tick. Data are rounded for display only. The ordinary replay also matched a separate 46-frame recording. A second 31-frame recording of seed 5417 matched its independent continuation.

## Did deep water become easier to colonize?

We followed every new admission at center depth 0.82 or greater from tick 3,000 through 9,600. Each denominator includes only animals born early enough to observe the entire interval. A departure ends continuous residence, even if the animal returns. The previous study used rules 129 with a [verified match to rules 130](FOOD-AND-RESERVES.md#fidelity-and-cost) apart from the new accounting history.

| Seed | Living at 9,600, previous → new | Offshore births | Stayed 600 ticks | Stayed 1,200 ticks | Visits ≥600 ticks covering upkeep |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 5417 | 450 → 453 | 30 → 21 | 13/25 → 8/16 | 6/23 → 4/15 | 8/142 → 4/152 |
| 9533 | 666 → 712 | 5 → 12 | 0/3 → 4/9 | 0/2 → 2/9 | 1/27 → 2/39 |
| 7243 | 618 → 461 | 9 → 18 | 3/8 → 4/14 | 0/7 → 0/10 | 0/46 → 2/38 |
| Total | 1,734 → 1,626 | 44 → 51 | 16/36 → 16/39 | 6/32 → 6/34 | 9/215 → 8/229 |

No eligible newborn stayed offshore for 2,400 ticks in either group. The previous worlds had two direct links from a continuously offshore-born parent to a local child. These runs had none. Visits include adults arriving with reserves from elsewhere. Upkeep includes locomotion and sensing and excludes transfers to offspring. New runs reproduce their uninterrupted world digests at both 7,200 and 9,600 after restoration at 3,000. Three divergent ecosystems are too few to establish a survival benefit or harm.

## Reproduce and inspect

Use the same [native WebGPU setup](HEADLESS.md) for all branches. Substitute other seeds and IDs from the table. The last command records every 15 ticks. To capture every meal exactly, use an interval of one and allow space for a larger movie.

```sh
node scripts/audit-surfaces.mjs --rules 131 --seed 7243 --scale 8 --native-gpu --ticks 3000 --save opening.ngz
node scripts/replay-food-trace.mjs --resume opening.ngz --id 736 --ticks 600 --native-gpu
node scripts/replay-food-trace.mjs --resume opening.ngz --id 736 --ticks 368 --native-gpu
node scripts/audit-offshore-limits.mjs --resume opening.ngz --ticks 6600 --native-gpu --check-tick 7200
node scripts/audit-surfaces.mjs --resume opening.ngz --native-gpu --ticks 600 --record trace.ngv --record-every 15
```

The [paired runner](../scripts/replay-food-trace.mjs) checks the unaltered readings against the saved physiology and water before replacing any. It reconstructs the exploration term on each shared actuator. The ordinary endpoint for #736 at tick 3,600 was `256447e87a81443411b991371aa61e798a2b550fb50739c90a364cd7b453f2c5`.

## Cost and compatibility

The GPU carries nutrients and trace in one submission with two dispatches. It reuses compute scratch and adds a float plane on each side of the GPU boundary. At 40× the estimated increase is 56.25 MiB for the CPU field plus 56.25 MiB of GPU staging, before serialization. The split readback path was tested on smaller buffers. The 40× estimate is not a throughput measurement.

For the viewer, the blue field byte previously duplicated the sum of the three dye channels. It now holds the fourth root of trace concentration. Natural view combines the existing dye channels, so very faint dye and saturated mixtures can round differently. Older saves and films keep the old layout. We replayed seed 5417 under rules 130 from tick 7,200 to 9,600 and obtained the exact previous digest.

In an initial native 8× timing on seed 4093, the median dropped from 59.57 to 56.60 ticks/s. Reusing address arithmetic for interior water samples cut the median lookup from 25.8–26.6 ns to 12.7–13.0 ns across the three final populations. Every reading, including translated images across both seams, matched. A repeat with six interleaved trials per version, 60 ticks of warmup and 240 timed ticks with food and motor observers, measured 59.76 ticks/s for both. Median trial p95 went from 27.97 to 28.24 ms. The trials included 1,534,715 and 1,529,646 cell updates respectively. The result is consistent with little change on this workload. It does not establish identical performance in denser or larger worlds.

The next test is to intervene on just the acquired connections to this cue while retaining inherited ones. Compare catches and missed opportunities over matched lifetimes. A newly evolved sensor can be useful, distracting or irrelevant depending on the controller that receives it.
