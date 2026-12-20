# How much food came within reach?

In [world 9241](LOCAL-RECRUITMENT.md), a parent and child each spent their first 600 ticks offshore with four mouths, a particle eye and a motor. **Forty plankton grains came close to #922. Only three came close to its child #1021.** Both received energy from every grain they touched.

The difference was already visible on their first feeding pass, one tick after birth. Twelve grains were within three mouth diameters of #922, five within one. One of those twelve paid 84.53 immediately. The other thirteen catches were later arrivals. #1021 had no grain within either distance until one entered the wider band at age 62. Neither animal filled its reserves before a feeding pass. They spent similar amounts on propulsion and muscles, 7.36 and 7.53.

## Five measured lives

Each row covers ages 1–600. Distance is the edge gap between the two disks in units of that mouth’s current diameter. The columns count distinct plankton grains near **any** mouth, then those touched, then those that paid. A partially eaten grain keeps its identity. A motor tick requires nonzero measured output to the water from a jet or swimmer.

| Rules · world · animal | Mouths at birth | Motors at birth | Motor ticks | Within 3 | Within 1 | Touched | Paid | Plankton income | Maintenance |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 137 · 9241 · #922 | 4 | 1 | 307 | 40 | 22 | 14 | 14 | 1,055.26 | 275.96 |
| 137 · 9241 · #1021 | 4 | 1 | 238 | 3 | 2 | 2 | 2 | 107.86 | 355.82 |
| 137 · 4621 · #801 | 5 | 1 | 254 | 51 | 38 | 17 | 17 | 825.93 | 267.63 |
| 137 · 7529 · #847 | 3 | 4 | 0 | 19 | 13 | 9 | 9 | 723.89 | 151.97 |
| 136 · 9241 · #823 | 2 | 2 | 543 | 51 | 20 | 12 | 12 | 534.38 | 228.20 |

Each catch paid once for #922 and #1021. **#801 had 72 positive transfers from 17 grains.** Five paid repeatedly, one 33 times. Two grains began within one diameter on the first pass, and one of those two eventually paid.

The dim shelf animal #847 started without a recurrent controller or a particle eye. It had four motor organs and no measured output or motor charge over these 600 ticks. For seven of its nine catches the mouth’s movement actually widened the distance. #823, in deep water, had frequent motor output and no particle eye. Both could take food by physical contact.

## Did the mouth move or did the food drift?

For each paid grain, take the **first mouth to touch it**. If that same mouth had a prior sample within three diameters with positive clearance, compare the two center positions at that first sample and at contact. [The approach calculation](../sim-server/public/observatory/foodHistory.mjs) averages the two orders of moving the endpoints, taking periodic distances throughout. This splits net closing distance into a mouth contribution and a particle contribution. It excludes radius changes. A mouth can move with the current or through body deformation. The animal can also influence the water.

Particle movement closed more of the distance in all 53 measurable approaches in the table. The one immediate catch by #922 had no earlier sample. Both of #1021’s catches followed actual earlier sightings, at ticks 5,013 and 5,148. At contact on ticks 5,057 and 5,264 the corresponding grains had closed 9.95 and 10.03 units from the start of the nearby approach, while the mouths had widened the distances by 0.66 and 0.08. These measurements cannot tell us whether a prior movement helped place a mouth in the path of food.

## How representative were these animals?

We enrolled all admissions at ticks 2,401–5,400 in each of three 8× Archipelagos, seeds 4621, 7529 and 9241, under each rule set. There were 608 births under rules 136 and 641 under 137. Follow-up ended at age 600 or death. The table below selects those with a mouth at birth. Offshore means birth depth at least 0.82 and shelf means at most 0.45. A recruit stays in its original group even if it moves.

| Rules · birthplace | Animals | Mouth-ticks | Within 3 | Within 1 | Touched | Paid | Earlier sight among paid | Particle moved more toward contact / measurable |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 136 · offshore | 23 | 33,510 | 547 | 275 | 142 | 142 | 35 | 140/141 |
| 136 · shelf | 289 | 320,990 | 4,947 | 2,671 | 1,456 | 1,390 | 378 | 1,222/1,333 |
| 137 · offshore | 34 | 59,636 | 764 | 467 | 269 | 269 | 74 | 251/266 |
| 137 · shelf | 308 | 333,530 | 5,444 | 2,903 | 1,552 | 1,442 | 351 | 1,275/1,385 |

A mouth-tick is one mouth present on an actual feeding pass. The same grain can figure in more than one animal’s count. An earlier sight requires the same particle reaching that controller on a tick before first contact. The nearby counts include misses and contacts while full. Detritus and seeds are separate. Food released after the grid is indexed can first enter this count on the next tick.

### Nearby comparisons

For each offshore recruit in birth order, take the nearest unused shelf birth within 600 world units and 600 ticks, matching mouth count, recurrent controller presence and whether any motor was present at birth. Under rules 137 that gave 21 pairs out of 34 candidates. They encountered 13.31 versus 13.72 distinct nearby grains per 1,000 mouth-ticks offshore and on the shelf respectively. The 169 versus 185 catches paid 7,532 versus 10,181. Maintenance was 8,564 versus 5,314. World 7529 contributed 13 pairs and drove the pooled income difference. Offshore intake was higher in the other two worlds. In the earlier rules 136, 12 pairs encountered 15.51 versus 14.00 nearby grains per 1,000 mouth-ticks.

The matching rule was chosen after inspecting individual examples and uses birth information only. It leaves differences in anatomy, age at death, kinship, currents and local resources. The nearest eligible comparisons for #922 and #1021 were #972 and #1057, 526 and 499 units away. The striking difference in one family does not establish a general shortage offshore.

## Reproduce

Use the six native tick 2,400 saves in [Local recruitment](LOCAL-RECRUITMENT.md#reproduce). The original runs matched independent full-world digests at tick 4,200 under rules 136 and tick 6,000 under 137. The command below uses the 4,200 reference for both. Each individual’s first 600 ticks of measured income and bills also agreed with the recruitment ledgers.

```sh
for rules in 136 137
do
  for seed in 4621 7529 9241
  do
    base="$rules-$seed"
    check=$(node -p "require('./$base.check.json').end")
    node "$ROOT/scripts/audit-foraging.mjs" --native-gpu --resume "$base.ngz" --ticks 3600 --age 600 --check-tick 4200 --expect "$check" --details > "$base.food.json"
  done
done
node --test "$ROOT/node-harness/tests/auditForaging.test.mjs"
```

Sum counts from `summary.offshore.mouths`, `summary.shelf.mouths` and `summary.matched` across the three files per rule. Divide the pooled exposure counts by pooled mouth-ticks. `summary.nearby` omits the anatomy constraints. With `--details`, `rows[].targets` gives the first near, contact and receipt ticks per object. The observer identifies actual objects in the solver’s food grid immediately before that animal feeds. It never supplies target identity to the controller.
