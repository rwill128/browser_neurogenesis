# Connected chloroplasts

In the resident GPU simulation each chloroplast gets more energy from its own share of sunlight when it has direct links to other living chloroplasts. A pair gets 1% each. In a three-cell chain the center gets 3% while the ends keep 1%. Remove the middle cell and the two tips lose the bonus until the connection grows back.

Pause and choose **Live cell types → Chloroplasts**. At close range a fine green stripe runs down the center of a link joining two chloroplasts. Mint dots mark dye emitters. The inspector shows the average increase in conversion across the body's living chloroplasts, including isolated ones. Local shade and cell size can make the increase in actual income different from this average.

![Archipelago founder 11 with lateral branches and two chloroplasts attached to a swivel](images/leaf-links-branched.jpg)

On #11, the two leaves attached directly to the swivel have no chloroplast neighbor. The other twelve qualify. Compare [the eight-cell chain on #103](images/leaf-links.jpg). Two tips at 1% and six interiors at 3% give a 2.5% mean. Both are starting bodies from 4× Archipelago, seed 1467904446.

## What selection can act on

The first six neighbors add 1, 2, 3, 4, 5 and 6 percentage points respectively. The sixth connection has the highest marginal value. From then on each new neighbor closes half the remaining gap to 30%.

| Living chloroplast neighbors | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Conversion bonus | 0% | 1% | 3% | 6% | 10% | 15% | 21% | 25.5% | 27.75% |

In a 4× Tidelands start with seed 1321, the central chloroplast in [#73](images/leaf-six.jpg) gets 21% from six neighbors and the center of [#57](images/leaf-eight.jpg) gets 27.75% from eight. Each surrounding cell depends on its own links. Nearby organisms, self-links, repeated braces, unformed buds and paths through other organs add nothing.

Each tick the existing canopy pass counts neighbors in the circulation graph before any reserves change. Two 32-bit masks cover a 64-cell body. The two gains share existing temporary storage. Settlement converts the usual light allocation with `1 + link gain + green dye gain`. The simulator adds no dispatch or CPU readback during play. Paused inspection adds eight bytes per organism slot to the dye summary. Existing compatible GPU saves use the rule when resumed with this build.

## Controlled GPU measurements

The [assay](../node-harness/tests/gpuLeafLinks.test.mjs) subtracts an otherwise identical dark tick and measures the whole body's reserves so internal transfers cancel. Units are the income of one isolated radius-five chloroplast in full light.

| Structure | Light income |
| --- | ---: |
| Three separate chloroplasts | 3.000 |
| One pair and a separate chloroplast | 3.020 |
| Three connected in a row | 3.050 |
| Same chain at half dye saturation | 3.425 |
| Same chain in deep darkness with dye | 0.000 |
| Four in a square, sides 40 units | 4.120 |
| Four in a square, sides 10 units | 1.996 |
| Same compact square with both diagonals | 2.054 |

The open square still captured twice as much as the densely braced one. In a separate competition test an unrelated chloroplast kept its expected 0.400 share. Its two linked competitors converted their combined 1.100 share to 1.111.

## Living connections at checkpoint 553

We counted distinct living chloroplast neighbors in the physical mesh and checked the counts against the GPU circulation graph. Both measurements agreed for every chloroplast. These two 4× runs used seed 1321.

| Habitat | Tick | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Tidelands | 0 | 279 | 177 | 176 | 55 | 19 | 2 | 9 | 0 | 1 |
| Tidelands | 6,000 | 1,817 | 1,245 | 570 | 43 | 24 | 4 | 31 | 0 | 1 |
| Archipelago | 0 | 327 | 289 | 165 | 93 | 15 | 6 | 4 | 0 | 0 |
| Archipelago | 6,000 | 1,226 | 554 | 167 | 348 | 1 | 0 | 0 | 0 | 0 |

Six-way connections remained rare. These runs establish which bonuses actual bodies could receive. They leave open whether evolution favors broad leaves over other shapes.

The 18 focused GPU and browser tests passed. A fresh 32× Archipelago with seed 1469804446 started with 11,264 organisms and 142,899 cells. With a draw every eight ticks and eight alternating 64-tick samples after warmup, throughput was 69.5 ticks/s at checkpoint 552 and 71.2 here. This short comparison showed no slowdown.

## Earlier comparison at checkpoint 551

Each 4× run started with 176 organisms and ran for 6,000 ticks with rendering every 24 ticks. The table gives the percentage of living chloroplasts with at least one direct living chloroplast neighbor. [Counts and intermediate samples](data/gpu-leaf-worlds.csv) use `base` for checkpoint 550 and `exp` for checkpoint 551, which awarded 8% for a pair and approached 16%. `chainOrBranch` counts cells with at least two such neighbors. `carriers` counts bodies with a linked pair and `parents` counts carriers that have reproduced.

| Habitat | Seed | Checkpoint 550 | Connected leaves |
| --- | ---: | ---: | ---: |
| Archipelago | 1321 | 53.3% | 53.1% |
| Archipelago | 1467904446 | 56.1% | 57.4% |
| Tidelands | 1321 | 52.8% | 59.1% |
| Tidelands | 1467904446 | 52.7% | 52.6% |

Pooling the four endpoints gives 7,152 of 13,373 before and 7,254 of 13,078 after. The fraction with at least two neighbors rose from 23.3% to 24.7%. The fraction with at least three stayed at 8.4%. Tidelands 1321 accounts for most of the increase. Connected chains already exist at birth. These short runs leave open whether broad leaves spread across lineages. A longer comparison should track the area covered per chloroplast and the reproductive success of descendants with different branch arrangements.

## Performance at checkpoint 551

The paired 32× Archipelago measurements used hardware WebGPU in Chrome, seed 1469804446, a 1536 × 1200 viewport and one rendered frame every eight ticks. Builds alternated order for ten 64-tick windows after one warmup window each. Each window measures elapsed time through GPU completion. The worlds advanced between samples, so small workload differences can accumulate. [Raw times in milliseconds](data/gpu-leaf-cost.csv)

| Start | Living bodies | Cells | Links | Median ticks/s before | Median ticks/s after | Median paired change in time per tick |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| New world | 11,264 | 142,899 | 162,910 | 55.62 | 56.43 | −0.085 ms (−0.5%) |
| Saved tick 924,413 | 23,112 | 334,889 | 354,087 | 31.68 | 30.74 | +0.678 ms (+2.1%) |

By tick 925,117 the old build had 322,617 living cells and the new one had 325,409. The timing includes the cost of that extra tissue. Neither comparison blocked any births for lack of storage. These measurements cover short windows on one machine.

Run the hardware suite with `BASIN_TEST_WEBGPU=1 node --test --test-concurrency=1 node-harness/tests/gpu*.test.mjs`. All 157 tests passed.
