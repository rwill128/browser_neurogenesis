# Which way is the nearest grain?

In three 8× Archipelagos, the food trace rose toward the nearest loose grain on **76.0%** of measurable samples within 52 world units. The cue was less reliable when a different grain became nearest. On those ticks the figure fell to **56.5%**.

The [audit](../scripts/audit-trace-field.mjs) observed every controller input sample on ticks 3,601–4,200 under rules 133. Each animal needed a mouth, a movable jet or swimmer, and room for food. We used the nearest positive-stock plankton or detritus disk in the current feeding grid. Earlier animals could deplete it. Newly emitted particles had to enter the grid first. We excluded a nearest grain already touching any mouth on that animal. Distance is between the mean cell position and the grain center across periodic seams. The 52-unit cutoff matches eye reach as a scale. We did not require sight, a clear path, a particular diet or a later meal.

| Seed | In range | Rising toward | Rising away | Flat | Toward |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 3911 | 20,070 | 15,911 | 4,159 | 0 | 79.3% |
| 6727 | 48,444 | 37,271 | 11,157 | 16 | 77.0% |
| 8219 | 46,742 | 34,385 | 12,357 | 0 | 73.6% |
| All | 115,256 | 87,567 | 27,673 | 16 | 76.0% |

We sampled the [physical trace](FOOD-TRACE.md) three units on either side of the center along both axes. A positive dot product with the grain displacement means the slope points into the correct half-plane. A negative one points away. We exclude flat contrasts of magnitude ≤10⁻¹² and exact ties from percentages. A faint slope can still count. This measures directional information in the water, without assuming how the animal responds.

## What else points that way?

| Center distance | Measurable trace | Trace toward | Receptor fit toward | Nutrients toward | Current toward |
| --- | ---: | ---: | ---: | ---: | ---: |
| Under 10 | 18,315 | 89.8% | 76.6% | 52.3% | 46.2% |
| 10 to under 25 | 50,817 | 75.8% | 79.8% | 53.0% | 48.2% |
| 25 through 52 | 46,108 | 70.7% | 72.5% | 54.9% | 55.3% |

The controller receives a scalar at each non-eye cell. The **receptor fit** estimates a slope offline by fitting a plane to the delivered values at the cells’ centers, including the effects of coating and receptor placement. We require at least three sites, a non-flat reading and a minor-to-major RMS spatial spread of at least 1:10. It pointed toward food on 84,391 of 110,431 usable samples. The tests in each column use their own measurable samples. On the 110,415 where all three gradients were measurable, the trace, receptor fit and dissolved nutrient gradient scored 76.3%, 76.4% and 53.7%.

We sampled current with the same [bilinear convention](../sim-server/public/full-sim/js/engine/currentAt.mjs) used by loose food. The trace rose downstream 61.4% of the time. To distinguish bearing from drift, we reflected each grain across that local current. This holds distance and the along-current component fixed. The slope favored the real side on 84,816 of 115,240 comparisons (73.6%). The slope also pointed toward food in 79.9% of 19,260 readings below 0.58 dissolved nutrients. These controls leave other shared influences, including food density and terrain.

## When the nearer grain changes

Long encounters contribute repeated samples. Giving each of the 314 animals equal weight gave 76.5% toward. Counting only the first eligible tick of each uninterrupted encounter with a particular nearest grain gave 60.3% (2,972 of 4,930 measurable starts). A start includes entering the sample, returning after a gap or switching nearest grain.

* On consecutive ticks with the same nearest grain, the slope pointed toward it 76.7% of the time. After a gap or at first observation the figure was 69.0%.
* On 3,427 immediate switches, it pointed toward the new nearest grain 1,935 times. Where both grains were still present, the slope was closer to the **former** grain’s current bearing in 1,977 of 3,207 cases. Each seed showed that tendency.

The field integrates many sources and persists after meals. The nearest grain need not be the one producing most of the local trace. These repeated observations in three worlds establish neither independent trials nor learned pursuit. [Matched motor interventions](TRACE-LEARNING.md) ask a separate question about what the animal does with the signal.

## Reproduce

Use each original native save at tick 3,600. The final full-world digests matched the independent contact scans in all three cases.

```sh
node --test node-harness/tests/auditTraceField.test.mjs
for seed in 3911 6727 8219; do
  node scripts/audit-surfaces.mjs --rules 133 --native-gpu --scale 8 --seed "$seed" --ticks 3600 \
    --save "field-$seed.ngz" || exit 1
  case "$seed" in
    3911) expected=1b183c43f7207e99eadad26aeb920bc3f1d5aaaa2d8d4b5c848c50b6cbba1b95 ;;
    6727) expected=50276a4171396f73c70f333c3e3e2ee0b506f23c1715e681ee6db84e90ef157f ;;
    8219) expected=c9dbaffb495a6e8d961d53727e334da4ed238001b53c07668d0d4c237be796b7 ;;
  esac
  node scripts/audit-trace-field.mjs --native-gpu --ticks 600 \
    --resume "field-$seed.ngz" --expect "$expected" > "$seed.field.json" || exit 1
done
```

Sum counts across files before dividing. The main group is `groups.near`. Its `trace`, `receptors`, `nutrients` and `flow` rows count toward and away. The mirror comparison uses `trace.trueSide` and `trace.mirroredSide`. The `animals` rows let each animal count once within a world. IDs are local to each file.
