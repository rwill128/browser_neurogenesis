# Why a five-armed animal ends up with four cells

[Compare three animals in two copies of the same ocean](renewal.html). Start with #85. At tick 5,250, the body on the left still has 14 cells on a five-armed frame. Its counterpart has three chloroplasts and a repulsor. Both are alive. The difference began when a central neuron wore out.

[![At tick 5,250, the living body has five linked arms with renewal. The comparison body has four cells left.](images/renewal.jpg)](renewal.html)

In a new world, select an animal and open **Organism → Base upkeep → Cell renewal**. The chart compares elapsed time with accumulated wear for the living cell that has postponed the most wear. The gold line marks its original lifespan. At tick 5,200, #85’s neuron was 5,200 ticks old with 4,536.7 ticks of wear against a limit of 4,654. Five of its 14 cells had reached their original limits. Together its cells had spent 21.9 energy on renewal.

## Find one in the water

Under **Ecosystem → Find an organism → Body plan**, choose **Cells past their original lifespan**. At tick 5,200 in this recording, 12 animals qualified. Add **Radial arms** as the second condition and three remain. #85 comes first with five cells past their original limit. The filters apply to the same animal. An old cell can be anywhere in the body.

| Tick 5,378 · 14 cells | Tick 5,379 · 13 cells | Tick 5,700 · 7 cells |
| --- | --- | --- |
| ![The purple neuron is still at the center of five arms.](images/renewal-5378.jpg) | ![A hole opens where the central neuron used to be.](images/renewal-5379.jpg) | ![The surviving branch contains four chloroplasts and two emitters.](images/renewal-5700.jpg) |

All three frames follow #85 in the Observatory. The open ring at tick 5,379 shows what the inner links measure. The neuron expired that tick, so the animal disappeared from the combined search even though seven surviving cells were still past their original limits. Older recordings without the cell counts hide this filter.

## What broke first?

In four Archipelagos under rules 142, 1,217 animals started with at least two connected arms. Of those, 908 died before losing an arm and 249 still had every original arm when observation ended. In the other 60, exactly one cell expired at the first loss. In 45 cases the break also disconnected younger tissue, **142 additional cells** in all. A body’s structure can make one cell’s lifetime matter to many others.

The count follows the original tissue through growth and changes of cell index. An arm needs its own two inner springs leading out from the original center. Braces can keep the outer mesh connected when the center disappears. In six of those first losses the center alone expired and at least two pairs of arm cells remained. A count of zero arms can therefore describe a body that still looks quite organized. The recordings show both the spring network and the cell count.

## What can evolve?

Starting with rules 143, each body inherits a capacity for renewal. Founders draw independently across the full range. A child can inherit either parent’s value through the existing reproduction and mutation machinery. The capacity applies equally to every kind of cell. Each cell has its own supply, age and lifetime. A young bud starts with its own clock. Old saves keep their original rules.

- A cell first reserves what it needs from its recycling store for normal upkeep. Only material left over from earlier steps can pay for renewal. A cell with no surplus gets no benefit.
- After 60% of the original lifespan, the maximum rate rises linearly. From 80% onward the cell can postpone up to two thirds of a tick of wear per tick, multiplied by the inherited trait. Even a fully supplied cell at maximum capacity wears out at about 1.6 times its original lifetime.
- For a postponement of `s` on a step of `dt` seconds, renewal consumes `0.25 × s × dt` units of stored material. Its extra energy charge is `0.45 × s²` times the cell’s ordinary basal bill for the step. At full expression that is up to 20% extra. The bill appears once in **Cells & coating**. Current pose comparisons exclude that extra spending.
- Wear determines weakening and expiry. Tissue identity, the brain, learned weights, spring connections and elapsed age all remain intact. Renewal does not restore lost parts. No rule rewards a particular shape.

These rates are design choices for the simulator. The important constraints are local scarcity, increasing cost, eventual failure and the possibility of surviving without investing in renewal.

## The same animal with one change

The recordings start at tick 2,760 in a 4× Archipelago with seed 1321. Each pair begins with identical whole-world state, before any cell can pay for renewal. In the comparison copy, only the selected animal’s ability to express this one trait is suppressed. Its genome and its offspring’s inheritance stay intact. All other organisms, the water and the food continue to evolve in both worlds. Later differences can include feedback through neighbors.

| Animal and first loss | Tick without renewal | Tick with renewal | Extra ticks | Offspring without → with | End tick |
| --- | ---: | ---: | ---: | ---: | ---: |
| #85, central neuron | 4,654 | 5,379 | 725 | 2 → 2 | 6,300 |
| #53, central neuron | 4,825 | 6,159 | 1,334 | 0 → 1 | 6,300 |
| #205, attractor on one arm | 6,938 | 7,145 | 207 | 4 → 3 | 7,350 |

For #205, the older joint brought down eleven younger cells when it finally failed, compared with ten in the earlier break. Offspring here means births and sprouts credited to this parent after the split through the listed end tick. That includes earlier seeds that sprouted in the interval and excludes offspring for which this animal only supplied pollen. These are selected histories with different outcomes.

## Did more animals survive?

The broader comparison changed the rules for the entire world. In each pair we matched every animal with at least two linked arms at admission and at least 6,000 ticks of possible follow-up. Each match had the same ID, parent, admission tick and initial arm count, before renewal could affect either world. The same 779 animals remain in the denominator at every age. Of these, 761 were present at the start.

| Age in ticks | Alive under 142 → 143 | Alive with two or more linked arms | Still linked among those alive in both runs |
| ---: | ---: | ---: | ---: |
| 5,000 | 37 → 37 | 16 → 32 | 16 → 30 of 35 |
| 5,400 | 33 → 30 | 5 → 17 | 4 → 16 of 28 |
| 6,000 | 25 → 23 | 0 → 5 | 0 → 4 of 19 |

| Seed | Scale | Last tick | Matched | Alive and linked at age 6,000 under 142 → 143 | All living at last tick |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 4× | 8,000 | 115 | 0 → 3 | 242 → 233 |
| 6113 | 8× | 6,500 | 445 | 0 → 1 | 188 → 189 |
| 8053 | 4× | 7,500 | 113 | 0 → 1 | 69 → 78 |
| 9461 | 4× | 7,500 | 106 | 0 → 0 | 8 → 6 |

Renewal preserved structure in older survivors in three of four pairs. We saw no overall survival gain. Early death was common and the 8× world supplied over half the sample. These runs tell us little about selection on renewal in later generations. A useful next test is whether a preserved joint changes what its owner can reach, eat or do with a learned movement. Track unmarked branches too. A decline in the number of linked arms is only one way a body can change.

## Time per step

We restored two copies of the 8× world at tick 6,000, warmed both for 60 ticks, then stopped further renewal spending in one copy. Both retained their earlier maintenance. We advanced ten ticks in each world at a time and reversed their order after each pair of blocks. Timings include waiting for native WebGPU and exclude drawing and file access.

| 1,320 steps per condition across three repeats | Mean | Median | 95th percentile | Living at tick 6,500 |
| --- | ---: | ---: | ---: | ---: |
| Renewal enabled | 14.14 ms | 10.54 ms | 38.09 ms | 189 |
| Further renewal disabled | 13.78 ms | 9.95 ms | 36.10 ms | 187 |

The enabled world took about 2.6% longer per step on average. This is a whole-world measurement on a busy machine. The difference includes changing populations and resource use. The three enabled means ranged from 10.87 to 18.40 ms and each condition reproduced its own final digest on all three repeats.

## Reproduce

With [native WebGPU](HEADLESS.md) installed, run these commands from the repository root. The recorder checks the starting states, first breaks and observations behind the captions. Another device can produce different histories.

```sh
node scripts/replay-renewal.mjs
mkdir -p artifacts/renewal
for rules in 142 143; do
  for run in "1321 4 8000" "6113 8 6500" "8053 4 7500" "9461 4 7500"; do
    read -r seed scale ticks <<PARAMS
$run
PARAMS
    node scripts/audit-arm-loss.mjs --events --native-gpu --rules "$rules" \
      --seed "$seed" --scale "$scale" --ticks "$ticks" > "artifacts/renewal/$rules-$seed.json"
  done
done
node scripts/compare-arm-loss.mjs artifacts/renewal/*.json
```

To repeat the timing measurement, use a native 8× Archipelago save from seed 6113 at tick 6,000 under rules 143. The first command prints the save path. Pass it as the last argument to the second command.

```sh
node scripts/run-world.mjs --out artifacts/renewal --native-gpu --seed 6113 --scale 8 \
  --habitat archipelago --ticks 6000 --checkpoint-every 0 --no-stdin
node scripts/bench-renewal.mjs path/to/checkpoint.ngz
```

The audit also supports CPU flow by omitting `--native-gpu`. Compare paired runs on the same backend. Restoring the 4× world at tick 5,200 and advancing to tick 8,400 reproduced the uninterrupted whole-world digest. A separate 8× restore at tick 6,000 reproduced the original tick 6,500 digest.
