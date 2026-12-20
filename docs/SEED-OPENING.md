# What lets a seed open in the dark?

[Follow one seed and change one attempt](seed-opening.html). At tick 5,385 in 8× Archipelago 7529, the embryo of #704 and #20 lay on the bed at 94.6% depth. Its one light collector had gathered 0.497 units toward an opening that cost 31.006. The seed paid the remaining 30.508 from its reserve. Its nine cells entered the world with 432.44 energy. Values are rounded separately.

![The recorded nine-cell #907 in the Observatory, with its parents, route, light, opening cost and reserve](images/seed-opening-907.jpg)

## Follow a living example

In a new world, try **Ecosystem → Find an organism → Reproduction and dispersal → Sprouted in deep water**. The other two searches find openings below 8% light and openings that cost reserve. They can overlap. **At sprouting** in the seed journey preserves the conditions at the original site even after the animal moves or loses a cell. **Seed traits** gives the inherited ceiling. **Life in the water** counts living animals, including how many from deep openings reached 600 ticks. An animal that left deep water still counts there.

For residence and reproduction, see [the six full runs](LOCAL-RECRUITMENT.md). We followed every admission after tick 2,400 through tick 9,600 in three 8× worlds under each rule set, including early deaths. Depth 0.82 and light 0.08 define reporting groups. Neither boundary triggers an opening.

| Observation | Rules 136 | Rules 137 |
| --- | ---: | ---: |
| Openings anywhere | 383 | 485 |
| Openings below 8% light | 0 | 196 |
| Openings offshore | 0 | 108 |
| Direct births offshore | 77 | 90 |
| Gross intake as a share of maintenance for all offshore visitors and residents | 33.1% | 32.7% |

Of the 108 offshore sprouts, 80 could be followed for 600 ticks. Forty-seven were alive and continuously offshore at that age. Eight of those covered their maintenance from intake. Only one offshore sprout produced a direct child while continuously offshore. In world 9241, #922 and its child #1021 both stayed offshore until death. The child left no admitted descendants in the observation window. Direct births were already possible offshore under the old rules.

## A one-time cost

Under rules 136 even an embryo with no photosynthetic tissue had to find at least 8% incident light. Its dormancy allele could raise that to 24%. A habitat where an adult could eat plankton might never accept its seed.

New worlds use [rules 137](../sim-server/public/observatory/seedOpening.mjs). Root development still takes 1.8–6.6 simulated seconds. The seed has no metabolic drain or expiry clock. Several independent constraints determine whether a ready embryo can become a living body.

* **Collecting light.** Only actual photosynthetic cells in the folded embryo collect light. Their radii add up to an aperture capped at the casing radius. After local shade, the same light multiplier and photosynthesis rate as for living tissue apply. Stored work can cover at most one second of standard base upkeep for the starting cell count. It can only help open the casing. It cannot feed a predator or add to the newborn's reserve.
* **Opening the body.** At each probe the model estimates one second of basal turnover at the site for the folded cells. It uses the inherited membrane before acclimation, the local depth and nutrient concentration, and the upkeep of transport and recycling machinery. This is a design choice. It does not predict a meal or charge for future behavior.
* **Using the reserve.** The embryo first uses stored light. An independent inherited trait allows it to spend between 0% and 25% of the remaining reserve on the shortfall. Either parent can pass on the trait, which can mutate. The ceiling stays the same between attempts. A prior bite reduces the reserve available for opening. If the shortfall exceeds the ceiling, the seed waits or drifts on. No partial payment is taken.
* **Finding a site.** The folded body needs room for its real layout and the full 0.28 local nutrient debit in both raw and effective supply. In Archipelago a floating seed continues past a bed where descent would rupture its casing. Forced descent can still [release the reserve as debris](SEED-TRAVEL.md#what-happens-on-descent). Failed tests consume no reserve or substrate. Only an admitted sprout pays.

The quarter-reserve limit, collection cap and one-second cost are model parameters. The comparison changes several constraints together. It cannot identify which change explains each additional birth or show that a larger spending allowance is generally advantageous.

## The same seed, one missed opening

We reran the original world from tick 2,400. Exposing the original allowance again at the first probe left every recorded observation and the final world digest unchanged. Withholding access for that probe alone made the same seed open 16 ticks later at exactly the same position. The altered timing changed which food it encountered. A separate run removed only previously collected light at that probe.

| At tick 5,385 | Opened | Reserve spent | Loose food through 6,000 | Reserve at 6,000 |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 5,385 | 30.508 | 61.30 | 98.84 |
| Withhold reserve once | 5,401 | 30.476 | 93.41 | 137.69 |
| Clear stored light once | 5,385 | 31.003 | 61.30 | 98.74 |

The delayed animal was younger at the cutoff. The ordinary animal died at tick 6,183. Neither alternate history ran past 6,000. There is no survival comparison here.

## Playback and performance

The [recruitment audit](LOCAL-RECRUITMENT.md#reproduce) includes the six-world procedure. A separate 15-frame recording of 7529 reproduced the tick 6,000 digest. All 2,263 individual inspection records opened when reading frames in reverse. Tests also cover pollen, cold embryos, partial consumption, a long unpaid wait, a full nursery, forced rupture and a dark opening. Older saves retain the rules they started with.

In six alternating pairs of native WebGPU runs of 8× Archipelago 4093, median throughput was 41.49 ticks/s before and 40.71 after. Median 95th-percentile tick times were 35.40 and 36.24 ms. Each run warmed up for 60 ticks and timed 240, packing the display every third tick. Within each rule set all six final digests matched. These are opening populations without browser drawing. They tell us little about a crowded late seed bank. In 24× Archipelago 4517 the 6,336 initial bodies had 65,035 cells. A tick 240 save replayed exactly to tick 300. That check covered large-world state before the first germination.

We also resumed rules 137 Archipelago 9241 at tick 6,000 without the audit, using native WebGPU and packing a display every third tick. At tick 9,600 its complete state matched the independent recruitment run. Over those 3,600 ticks the population grew from 334 to 674 animals, from 3,751 to 7,419 living cells and from 75 to 229 dormant seeds. The first 600 ticks ran at 44.70 ticks/s and the last 600 at 24.82 ticks/s. Display preparation rose from 8.24 to 11.04 ms per frame. This is a measurement of a changing world. It does not isolate the cost of dormant seeds.
