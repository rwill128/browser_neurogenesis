# Food and reserves along a life path

At tick 6,953 **#985 lost 851.70 energy in one step**. Its child #1082 appeared with 780 energy in deep water. A low reserve can be a sign of successful reproduction.

![The path of animal 985 from birth through tick 7200. The gold interval contains the first birth.](images/energy-trail-985.jpg)

Select a living organism and choose **Food & reserves**. Its history starts at admission, even if it has spent its whole life off camera. In the screenshot the white marker on the reserve curve is at age 984. The selected interval began at age 960 and includes the first child's arrival at age 966. These 24 ticks show a different change from the single tick of birth.

| Ages 960 to 984 on #985 | Energy |
| --- | ---: |
| Reserve at the start | 1,488.5 |
| Gross intake | +70.6 |
| Upkeep, including 2.4 for movement and grip | −52.2 |
| Reserve supplied to offspring | −780.0 |
| Other changes | −82.0 |
| Reserve at the end | 644.9 |

Select **Show interval on map** to see the same ages in gold. The lines connect observed centers. The organism can go around a rock between readings and growth can shift its center. The distance in the panel adds each tick of travel, including drift. A meal shown within that interval has no inferred point of capture. **Latest** resumes tracking the most recent interval.

## What each number includes

* The upper traces show observed reserves and capacity. Below them gold bars show gross intake and coral bars show tissue costs. The bars share a scale and give interval totals. The last interval can be short.
* Loose food includes plankton and edible remains. Subtracting seed income from the eating counter keeps those sources separate. Prey and light enter through their own counters.
* Upkeep sums measured costs for cells, coating and organs. Movement and grip form part of that total. A separate breakdown of actuation would count some expenditure twice.
* The offspring transfer includes direct offspring and reserves committed to seeds, even ones that never sprout. These numbers alone cannot count successful births.
* Other reserve changes is the measured reserve change less intake plus upkeep and transfers. It can include growth, construction, loss to another animal, food put into storage and overflow. It does not identify a cause.

## What happened to the child?

We replayed a complete native WebGPU 8× Archipelago, seed 5417. Both #985 and #1082 had four mouths and neural costs. Both stayed offshore from birth to death. In this run their centers remained at depths of at least 0.82.

| Animal | Birth → death | Gross intake | Of which seeds | Total upkeep | Neural tissue and eyes within upkeep | Children admitted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| #985 | 5,987 → 7,538 | 3,585.41 | 63.45 | 3,336.07 | 843.02 | 1 |
| #1082 | 6,953 → 8,214 | 1,143.99 | 269.63 | 1,865.08 | 459.55 | 0 |

The child reached 1,324 energy by tick 7,080 but was down to 0.26 at tick 8,213. A snapshot of high income soon after birth would have missed the decline. Three current 8× runs gave only 9 visits that covered upkeep among 215 offshore visits lasting at least 600 ticks. Eight came from this one world. The other runs used seeds 9533 and 7243. Visits are repeated observations, sometimes by the same animal.

## Replaying the birth

Run the following with [native WebGPU](HEADLESS.md). Open the resulting recording through **Worlds**, track #985 and seek to tick 7,200. Select ages 960–984. Switch to #1082 and compare the two histories. For a much shorter movie use only the last few ticks before 7,200. Earlier readings travel with each organism.

```sh
node scripts/audit-surfaces.mjs --rules 130 --seed 5417 --scale 8 --native-gpu --ticks 6840 --save edge.ngz
node scripts/audit-surfaces.mjs --resume edge.ngz --native-gpu --ticks 1380 --record edge.ngv --record-every 30
```

## Fidelity and cost

[The sampler](../sim-server/public/observatory/energyTrail.mjs) shares the [life path](../sim-server/public/observatory/lifePath.mjs) clock. Starting at birth it keeps cumulative measurements every 12 ticks. At 65 stored points it retains the even samples, including both endpoints, and doubles the stride. Selection appends a fresh reading to the inspection copy for a partial interval. Saved state stays unchanged. Coarsening preserves the totals across retained intervals but can hide peaks and dips between samples. Earlier worlds keep their rules and omit the panel.

We compared the entire saved state of each rules 130 world at ticks 3,000, 7,200 and 9,600 with independent rules 129 runs after omitting only the new history and normalizing the rules header in the comparison. All nine digests matched. A separate continuation from tick 3,000 recorded 53 samples of the first family and matched the unrecorded state at 7,200 and 9,600 with the history included. The recording allows backward seeks, selection of a different body and inspection immediately before death.

In six interleaved measurements per version, seed 4093, 8× with food and motor observers, each trial warmed up for 60 ticks and timed 240. All processed 1,534,715 cell updates. Median throughput was 51.0 ticks/s under 129 and 54.2 under 130. Other native jobs ended during the test and the ranges overlapped. There is no evidence here of a speedup. At tick 7,200 in 5417, the history added 501,651 compressed bytes to a 53.84 MB save. A recording of that one frame grew from 2.89 to 3.57 MB. The [compact recording format](REVIEW-TRAILS.md) brings that example down to 3.33 MB without losing samples.
