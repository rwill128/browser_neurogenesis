# A birth in deep water

[An alternate birth in deep water](CELL-RECYCLING.md#a-parent-with-energy-to-spare) tests the same inherited packing mechanism after the addition of cellular recycling.

In an 8× Archipelago, animal #710 crossed into nearly the deepest water on the map with a full store from particle meals. At tick 4,086 it had a child. Thirty-three ticks later the parent was dead. The child stayed offshore, gained only 1.08 energy from light and died at age 267.

![Animal 710 at the instant of birth, with 2.99 left after paying 14.37 from particle meals](images/provisions.jpg)

**Could it have had that child anyway?** We restored seed 7319 at tick 4,070 with the same 644.46 liquid energy and 17.36 held in both cases. In one continuation we hid the balance from #710's direct birth nutrient check alone. The animal still paid to store food. Every other cell, controller, nutrient field and current continued to run.

| Over 300 ticks | Ordinary | Store inaccessible |
| --- | ---: | ---: |
| Nutrient denials for #710 | 0 | 18 |
| Transferred from liquid reserve | 507 | 0 |
| Amount spent from storage | 14.37 | 0 |
| Direct children | 1 | 0 |
| Parent died at tick | 4,119 | 4,339 |
| Child died at tick | 4,353 | — |

The first denial in the control came on the very tick of the birth. The intervention identifies what enabled that birth. The extra 220 ticks in the control include everything that happened after the two worlds diverged. They cannot be assigned to a single energy charge.

## Paying for the actual birth site

Under **Organism → Birth provisions**, compare the balance with the minimum per child at the parent's current center. In rules 129 the final cost also depends on the proposed location. The inspector also shows the amount spent on this individual at birth. The young start with an empty store.

* An inherited share between 0 and 25% diverts energy from actual meals until the store fills. The sources are loose food including remains, compatible seeds and living prey. Light never fills it. Gross intake still credits the meal, while the diverted share is unavailable to metabolism. The allele is inherited and mutates independently. There is no depth trigger or designated deep-water species.
* The [model](../sim-server/public/full-sim/js/classes/provisions.mjs) values a full ordinary birth debit of 0.28 at 62 energy per unit. The resulting capacity of 17.36 and the conversion rate are design choices. There is no separately simulated mineral. At parent nutrient level N below 0.58, the minimum per direct child is 17.36 × (1 − N / 0.58) from storage. At or above 0.58 this minimum is zero.
* Through rules 128 a parent could pass this check, place the child on a poorer tile, and exhaust that tile without covering the full debit. In rules 129 the simulator checks the actual water stock S at every physically clear candidate. The single payment is the larger of the parent minimum and 62 × (0.28 − S). The tile pays the remainder. A parent with too little stored food can try another location with the same embryo without spending anything or reserving the rejected site.
* The parent samples once per brood. Only a successful placement consumes material. Each sibling also costs the usual liquid transfer. Maturity, space, density and fertility still apply. Dormant seeds and germination are unchanged. At death any unused balance goes through the ordinary finite detritus path once. Earlier saves retain their rules.

### How often did the check matter?

We followed direct births from ticks 3,001 through 9,600 in three 8× Archipelagos. Shortfalls count cases where the tile lacked the requested material before debiting. A rounding residual after writing to a float buffer is recorded separately.

| Seed | Rules 128 shortfalls / direct births | Rules 129 shortfalls / direct births | Clear sites too expensive | Parent turns denied after finding space |
| --- | ---: | ---: | ---: | ---: |
| 5417 | 2 / 585 | 0 / 514 | 14 | 1 |
| 9533 | 2 / 714 | 0 / 737 | 22 | 4 |
| 7243 | 1 / 554 | 0 / 670 | 7 | 1 |
| Total | 5 / 1,853 | 0 / 1,921 | 43 | 6 |

In 129, 323 children used provisions. Three payments exceeded the parent minimum, by 7.33 energy in total. At tick 5,655 in seed 9533, parent #955 had a nutrient reading of 1.117 at its center, enough for a zero minimum. The site for #1073 held only 0.21987. The parent contributed 3.728 energy from storage. At tick 5,426 in seed 5417, #767 already owed 11.43 at its center. A fallback location for child #939 required 14.70 in total. It paid only the 3.27 difference above its minimum.

The audit covered 49 offshore direct births in 128 and 44 in 129. One in 128 and none in 129 had a shortfall. There were no discrepancies between the quoted tile and the admitted center. Each version matched its own independent runs at ticks 3,000, 7,200 and 9,600 in all three worlds. Some worlds had already diverged by tick 3,000. Differences in birth totals cannot tell us whether the change improved survival. The separate [three-generation offshore family](MEMBRANE-SIGNALS.md#a-second-family-offshore) in 128 had paid all three bills.

Run each combination of rules 128 or 129 and seeds 5417, 9533 or 7243 with a fresh save path. The [audit](../scripts/audit-birth-debit.mjs) records the parent, every accepted charge, the child's receipt and placement totals.

```sh
node scripts/audit-surfaces.mjs --rules 129 --seed 5417 --native-gpu --scale 8 --ticks 3000 --save paid.ngz
node scripts/audit-birth-debit.mjs --resume paid.ngz --native-gpu --ticks 6600 --check-tick 7200
```

The rules 129 suite passed 2,317 tests. In the [interleaved performance runs](MEMBRANE-SIGNALS.md#reproduce-the-comparisons) rules 129 reached a median 45.2 ticks/s versus 46.3 under 128. All six repetitions of 129 ended at the same digest. Measuring entire worlds under load does not isolate the cost of checking a site.

## Three worlds through tick 9,600

In the earlier [pressure study](PRESSURE.md), 19 different animals reached a direct birth check offshore across three rules 106 worlds. Each had sufficient liquid reserve on the first denial. None passed the nutrient check in 2,985 attempts there. The five children born offshore all had parents centered in shallower water. Multiple retries by one animal are dependent observations.

With rules 107, 49 parents paid toward 55 of 1,005 direct births. Eight payments were made by parents offshore. Eleven children with payments were placed offshore. Six had both parent and child offshore. Here the location is the child's center at admission. Offshore starts at depth 0.82 and the shelf ends at 0.45.

| Birth band | All direct births | With a payment | Alive at age 600 | Still there without leaving at 600 | Later became direct parents |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shelf | 862 | 30 | 24/28 | 22/28 | 8 |
| Slope | 123 | 14 | 5/13 | 4/13 | 1 |
| Offshore | 20 | 11 | 0/10 | 0/10 | 0 |

The last three columns follow children whose parent paid from storage. Both age-600 columns exclude late births regardless of outcome. Parenthood is counted through the end of the run at any age. The ten offshore young with enough follow-up died by age 401. One more was still alive at 368. Ten of the eleven offshore placements came from the same map. **No parent born offshore stayed there and produced a direct child there** in any of the three new runs. Families can now reach the birth step there. Sustaining a second generation remains an open question.

The cost matters in shallow water too. Across the three worlds animals stored 5,828.03, spent 388.77 and still held 1,291.77 at the end. A further 4,147.48 was unused at death. There were 32 payments by parents that had stored particles alone, 16 from prey alone, two from seeds alone and five with mixed histories. In seed 1321, #772 paid from prey for #826, which later paid from its own prey income for #1105. Most of #826's lifetime energy came from light. This is a repeated funding route, with no evidence yet for learned hunting.

## Reproduction and cost

Use one [native WebGPU](HEADLESS.md) process per world. The depth audit reports receipts by birth band and subsequent survival. Its ambient resource checks ignore stored food. The earlier and later populations diverge after the first different allocation, so seed-matched totals alone cannot identify a causal effect. For a controlled comparison run the individual replay.

```sh
for seed in 1321 2015 7319
do
  node scripts/audit-depth.mjs --rules 107 --native-gpu --seed "$seed" --scale 8 --ticks 9600
done
node scripts/audit-surfaces.mjs --rules 107 --native-gpu --scale 8 --seed 7319 --ticks 4070 --save before.ngz
node scripts/replay-provisions.mjs --resume before.ngz --native-gpu --id 710 --ticks 300
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 300 --record Offshore-birth.ngv --record-every 2
```

The ordinary replay, a separate continuation without observations and the recorded continuation had identical terminal checkpoint hashes. All three 9,600-tick depth audits also matched an independent observer of meal deposits and parent checks. Four fresh 8× runs at seed 1321 in order 106, 107, 107, 106 gave median step times of 12.43, 12.47, 12.40 and 12.49 ms over ticks 61–240 including completion of the native fluid step. Each ended with 500 living animals. This short check cannot rule out a longer-run cost as population and food webs change.
