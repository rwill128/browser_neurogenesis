# What a single division can change

[Watch eight births in two Archipelagos](arm-divisions.html). Download the HTML and open it locally. Each panel uses the same scale. The first two show inherited positions. The third follows the child's actual spring mesh at four-tick intervals, recentered without straightening, rotating or interpolating the animal. The full worlds kept running outside the crop. Select an animal by its silhouette and drag the time slider to compare postures.

Under **Ecosystem → Find an organism → Body plan → Arm cells divided at birth**, pink rings show the positions added at that birth. Look in a new rules 140 or later world. Older saves retain their original rules. The finder is deliberately specific to the birth where a change occurred. An unmarked descendant may still have the same branches.

## How a row divides

[Biogenesis](https://biogenesis.sourceforge.net/manual.en.php) shows how a repeated segment program can make one mutation affect several parts of a body. Here each arm has its own cells and connections. At conception a mutation can split one cell on each arm that still has a continuous path to that position from the hub. One genetic turn is applied relative to each incoming spring and reverses sign on reflected arms. The inherited continuation tendency determines whether the new cell extends the arm or branches from the preceding joint.

The existing chance of adding a point still controls ordinary growth mutations. Conditional on skipping those, a plan with n eligible rows gets a division attempt with probability 1 − (1 − p)ⁿ, where p is the point addition probability. One eligible row is sampled uniformly. A blocked copy cancels the proposal without retries. Arms with a missing support cannot participate.

Each division splits mass and disk area according to the inherited taper. Cells keep their own organ genes and each new cell gets a separate identity for neural connections. Later mutations can change them independently or reshape the whole row. Ordinary clearance, minimum mass and radius, spring geometry, energy costs, viability checks and the 24-cell limit apply. There is no bonus for having arms.

## Follow the same cells

- In seed 1321, #189 extended five arms at tick 1,228. Its child #227 changed the first segment of all five arms. The five new positions passed through #227, #297, #391, #567 and #725 to #855. All five still had living tissue at tick 12,000.
- In that same world #186 formed two reflected forks. #290 formed four forks despite having traces of a fifth ray. Only four had both inner supports.
- In seed 9461, #732 gained four forks on the second segment. With pollen from #203 it produced #1050 at tick 5,651. The child inherited all four and added four more on the third segment. All eight remained at tick 6,000.

These animals were selected to demonstrate what occurred. To measure prevalence we counted every living body in each save.

## What remained in the population

The table compares paired native WebGPU Archipelagos. A linked body has two or more arms with both inner springs still connected to the hub. The free-tip column counts bodies with at least two endpoints that each have one spring leading to a two-spring neighbor, regardless of ancestry. This measure misses braced fins. Span is the median widest disk-to-disk extent in units of each body's mean cell diameter, including single cells. Carriers include the original animal and descendants with at least one new position in their inherited plan.

| Seed and scale | Tick | Rules | Living | Linked | Two free tips | Span | Carriers |
|---|---:|---:|---:|---:|---:|---:|---:|
| 6113 · 8× | 6,000 | 139 | 247 | 169 | 48 | 8.84 | 0 |
| 6113 · 8× | 6,000 | 140 | 218 | 139 | 53 | 9.25 | 37 |
| 8053 · 8× | 6,000 | 139 | 458 | 293 | 162 | 9.04 | 0 |
| 8053 · 8× | 6,000 | 140 | 431 | 250 | 137 | 9.26 | 52 |
| 9461 · 8× | 6,000 | 139 | 327 | 199 | 152 | 9.69 | 0 |
| 9461 · 8× | 6,000 | 140 | 303 | 170 | 123 | 9.84 | 41 |
| 1321 · 4× | 12,000 | 139 | 330 | 234 | 141 | 9.65 | 0 |
| 1321 · 4× | 12,000 | 140 | 246 | 84 | 44 | 8.28 | 40 |

Across the three larger rules 140 runs, 75 of 1,260 admitted offspring divided a row at birth. Of 952 animals alive at the end, 130 carried at least one such position. Of 375 positions in those plans, 374 still had living tissue. Median span rose a little in each of these worlds. Living population and linked body counts fell in all three. Related animals share genes and local conditions, and the two versions diverge after early births. These runs cannot establish a general reproductive advantage or a lasting increase in diversity.

### Why the longer run looked different

In seed 1321, at tick 6,000 there were 59 linked inherited plans under rules 139 and 64 under 140. During the next 6,000 ticks the earlier world added 333 linked plans and lost 141. The later world added 174 and lost 147. Of the 251 and 91 surviving plans, 17 and 7 had lost enough tissue to break the living pattern. Most of the gap arose at admission.

Following the parent that supplied the frame at each cross, two initially irregular sources (#46 and #101) accounted for 301 of 519 admissions in that interval under 140, versus 125 of 553 under 139. Under 140, the 120-tick recording bounds survival to age 1,800 for the tick 6,001–10,200 cohort at 88–91 of 120 linked newborns and 184–187 of 246 others. The frame parent identifies one structural contribution to the child. The other parent can contribute tissue traits and learned behavior. These counts exclude seeds that never sprouted.

In the same run 27 of the final 91 linked plans arose in families that began without that structure. All 11 admitted arm duplications made just two rays. This leaves an important question for the next experiment. Can a packed irregular mesh acquire several arms in the first place?

## Reproduce

With native Dawn installed as described in [the headless guide](HEADLESS.md), run the recorder from the repository root. It runs the two full worlds through their final ticks and writes a self-contained viewer. The terminal also reports the final simulation digests. Identifiers in the case study refer to these runs. A different GPU can produce different trajectories.

```sh
node scripts/record-arm-divisions.mjs
node scripts/census-arm-divisions.mjs --native-gpu save1.ngz save2.ngz
```

The census reads checkpoints without stepping. Omit the GPU flag for CPU saves. To reproduce the population comparison use the same seeds, scales and final ticks above, with no interventions. The 4× recordings sampled the complete world every 120 ticks. The short viewer retains only the eight selected animals, at finer intervals.
