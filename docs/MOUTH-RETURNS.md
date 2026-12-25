# What does a mouth earn compared with a chloroplast?

For the current rules see [Steering with three grains](#steering-with-three-grains). The studies below use fresh 4× worlds with adaptive rhythms and no feeding by hand.

Before checkpoint 500, a mouth in Tidelands earned **0.23 times** the energy of a chloroplast between ticks 12,000 and 18,000. A creature could look busy eating while falling far short of its maintenance cost. One separate Archipelago replay had 30 payments to the same animal, 28 from scraps. It received just 88 usable energy through its mouths against 971 in basic upkeep.

## The change

- Under rules 205, a mouth can collect a loose particle that overlaps its sensory fringe after movement. The inherited fringe extends up to one mouth radius. Longer fringes already cost more to maintain. Solid collisions and seed contacts still use the body itself.
- In Tidelands, the local nutrient field and regional climate now permit fresh food on dry ground. It stays there until it spoils or is consumed. New fresh particles throughout Tidelands carry four grains of stock at the concentration of their birthplace. The ordinary reference load rises from 62 to 248, with the same 0.1 to 2 multiplier for local nutrients.
- A dedicated mouth processes those grains individually. Pores along a joint receive the whole clump together, so their transport can saturate. Both draw on the same shrinking stock. The richer food can help other consumers too. Scraps retain their actual residual energy. No changes to seed value, light budgets, mutation or birth rules.
- Archipelago gets the improved reach alone. Rules 204 and earlier keep the old feeding behavior on load. No receipt, spawn probability or trait depends on population composition or on the balance target.

## How the comparison works

For each source, divide energy received by the number of living cells of that type summed over the opening of every tick. This includes idle, disabled and dying cells. Divide the mouth rate by the chloroplast rate. **1.0** means equal capture per cell. The practical target was **0.80 to 1.25** late in the run. World totals, the median across worlds and reproduction tell different parts of the story.

The mouth counter sums actual payments from loose food, including scraps, after digestion and available capacity, before setting aside provisions. It excludes seeds, nectar, filters and feeding links. The chloroplast counter takes changes in lifetime photosynthesis and subtracts photosynthetic links. Gross light includes overflow. The secondary estimate subtracts lost light in proportion to each body's cell and link harvest on that tick. Neither measure deducts upkeep, locomotion or the cost of building tissue.

A birth is classified by which of those two cell sources has paid the recorded primary parent more over its life when the child appears. The denominator includes all births. Mixed diets are possible. A seed can sprout after its parent dies, so the audit retains cumulative receipts for dead parents. The recorded population at each endpoint counts living individuals.

## Tuning

The first three Tidelands seeds were 17, 1321 and 502223776. Over ticks 0–6,000, the pooled ratio was 0.28 with rules 204, 0.38 with the fringe alone, 0.42 with the fringe and land food, 0.93 with three grains per dot and 1.08 with four. Early results were misleading. At ticks 12,000–18,000 the three-grain version fell to 0.70 across the six seeds, with a median of 0.72. The three additional seeds informed that choice too, so this is a tuning study.

## Tidelands results at ticks 12,000–18,000

| World seed | Previous ratio | Four grains | After estimated solar overflow | Births to parents earning more through mouth cells | Living at tick 18,000 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 17 | 0.29 | 1.35 | 1.48 | 608 | 1,086 |
| 1321 | 0.28 | 0.97 | 1.04 | 511 | 889 |
| 502223776 | 0.16 | 0.59 | 0.70 | 447 | 786 |
| 1322 | — | 0.60 | 0.64 | 532 | 1,060 |
| 4093 | — | 1.01 | 1.10 | 766 | 1,339 |
| 6101 | — | 0.81 | 0.89 | 355 | 1,061 |

The original three worlds went from 3.13 to 10.67 energy per 100 mouth cell-ticks. Chloroplasts went from 13.41 to 10.86. The pooled ratio rose from **0.23 to 0.98**, and births to parents earning more through mouth cells went from 83 of 1,739 to 1,566 of 3,341. This came with a cost. Combined population at tick 18,000 rose from 1,482 to 2,761, an 86% increase.

Adding the other three seeds brings the pooled ratio to **0.88**, the median to **0.89** and the ratio after estimated solar overflow to **0.97**. Mouth cells made up 41.3% of the two cell types by time alive and 38.3% of their combined gross income. Parents earning more through mouth cells accounted for 3,219 of 7,854 births using the two-source comparison. Across the entire 18,000 ticks, the pooled ratio was 0.93.

There is also a stricter family check on the last three seeds. In that same late window, 859 births had a primary parent that earned over half its recorded intake through mouth cells, even counting feeding links, predation and other food in the denominator. For 562 of those births, the grandparent also met the threshold when the parent was born. The corresponding counts for chloroplast cells were 1,827 and 1,427. The longest qualifying chains reached 11 mouth generations and 15 chloroplast generations. These are counts of births, so a prolific parent can contribute several. A long chain can include earlier generations from before the window.

The next 6,000 ticks changed the conclusion. Over ticks 18,000–24,000, the pooled ratio fell to **0.72** and the median to **0.72**. Seed 502223776 was down to 0.38. Only the three additional worlds ran continuously to 24,000. The first three resumed at tick 18,000, so some parents’ earlier lifetime receipts are unknown. The per-cell rates count all their payments during the extension. Across the three uninterrupted runs, 871 births came from parents taking most of their income through mouth cells and 2,097 came from parents taking most through chloroplast cells.

In the separate 4× Archipelago world with seed 1467904446, the late ratio moved from 0.79 to 1.03 with the fringe alone. Mouth income per 100 cell-ticks rose from 7.45 to 7.62. Chloroplast income fell from 9.43 to 7.43 as the populations diverged. The ratio alone overstates the gain to mouths there.

## Reach and steering

I repeated the six Tidelands worlds from tick zero to 24,000 without a restart. Rules 206 let a fully extended mouth fringe reach two mouth radii beyond the cell. Both sensing by touch and feeding use the new distance. Rules 207 add [inherited food steering](FOOD-STEERING.md). Both keep four grains per fresh Tidelands particle.

The [follow-up records](food-course-trials.jsonl) give totals for each 6,000-tick window. The first three worlds with the longer fringe use `long`. The three additional worlds used the same reach in a prototype marked `long-pilot` that still had version number 205. The Archipelago comparison has its own label. The four-grain steering trials use `course-pilot`. They predate the change that lets serial and worker commands sense the same food at the start of a tick. Feeding always involves competition for the actual remaining stock.

| Mouth income per cell relative to chloroplasts | 0–6k | 6–12k | 12–18k | 18–24k |
| --- | ---: | ---: | ---: | ---: |
| Longer fringe, six worlds | 1.08 | 1.14 | 0.88 | 0.74 |
| Longer fringe and steering, four grains, six worlds | 1.47 | 1.81 | 1.53 | 1.17 |

The extra reach alone helped little late in these runs. Over ticks 18,000–24,000, the six worlds with longer reach earned 8.20 energy per 100 mouth cell-ticks and 11.02 per 100 chloroplast cell-ticks. Three worlds fell below the target range and one exceeded it. The steering experiment changed how often animals could get to the food. By ticks 12,000–18,000, their mouths earned 16.79 per 100 cell-ticks against 10.95 for chloroplasts. This comparison includes population changes and competition. For direct interventions on steering, see the matched replays.

Over ticks 12,000–24,000 the four-grain steering pilot averaged 1.35, with a median of 1.37. Of 20,409 births, 8,785 had a parent relying on mouths for a majority of recorded income and 6,112 had one relying on chloroplasts. The ratio fell within the intended range in the last window, but this obscures the early overshoot and the variation between worlds. Seed 17 ended at 2.01 and seed 1322 at 0.82.

## Steering with three grains

Rules 208 change the reference stock of each new Tidelands particle from 248 to 186 before the local nutrient multiplier. This leaves the steering response, energy per grain, light budget, scraps, seed value and actual competition intact. Saves retain their version. Other habitats still supply a single grain per new particle.

In the [trial data](food-course-trials.jsonl), `course-three-pilot` used seeds 17, 1321 and 502223776 before the command timing fix. Over ticks 12,000–24,000 the pooled ratio was 1.13 and the median was 1.16. The last 6,000 ticks alone gave 1.06, with a range of 0.70 to 1.55. The `course-three` worlds use the current timing and stricter pursuit counter. The same seeds informed earlier tuning. Independent validation would need new seeds.

### Rules 208 in three 4× Tidelands worlds

The columns below cover ticks 12,000–24,000. Both birth columns require the primary parent to have earned more than half its total recorded feeding, predation and solar income through the specified cells.

| Seed | Mouth / chloroplast per cell | Mouth majority births | Chloroplast majority births | All births | Paid long approaches | Living at 24,000 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1322 | 1.03 | 1,123 | 1,152 | 3,473 | 1,264 | 1,127 |
| 4093 | 1.35 | 1,418 | 1,267 | 3,537 | 929 | 1,389 |
| 6101 | 1.28 | 901 | 1,621 | 3,673 | 1,035 | 1,300 |
| Pooled | 1.20 | 3,442 | 4,040 | 10,683 | 3,228 | 3,816 |

Mouth cells took 13.33 energy per 100 cell-ticks, including 25.7% from scraps. Chloroplast cells took 11.07. The pooled ratio meets the 0.80–1.25 target. The median world (1.28) and the ratio after estimated solar overflow (1.27) are just above it. Restricting the comparison to ticks 18,000–24,000 gives 1.15 pooled and 1.11 median. These results support similar gross returns over the measured interval. They leave open whether more complex swimmers pay their costs over many generations.

Of those 3,442 births to parents relying on mouth cells, 2,632 also had a grandparent that qualified at the preceding birth. The longest consecutive chain was 18. For chloroplast cells the corresponding figures were 3,185 and 14. The same families may contribute many times.

The stricter counter starts when a command points toward food at least 16 units beyond eating reach. It requires the same mouth and particle, at least three positive commands no more than eight ticks apart and at least 12 units of progress by both the mouth and body center along the opening direction. The mouth must actually get paid by that particle. The count excludes short approaches, changes of target and payments to other mouths or links. All 3,228 qualifying catches in this interval came from descendants. There were 345,959 starts, which can include repeated attempts and cross-window sequences. Most starts never meet the full criteria. Currents can help with a qualifying catch. [Individual counterfactuals](FOOD-STEERING.md) test what changes when only one animal's steering is modified.

Seed 1467904446 in 4× Archipelago yielded 1.33 at ticks 12,000–18,000 with steering against 1.07 for the reach-only prototype. That is one example with a different food supply, outside the Tidelands comparison.

## A paired replay

I selected #1917 after observing it feed and reproduce in Tidelands seed 502223776. This generation-eight animal started the replay with 17 cells, eight mouths and no chloroplast cells. It could still harvest sunlight through its joints. Between ticks 18,000 and 18,450, 15 payments of fresh food to mouth cells supplied 677.44 energy. Children #2082 and #2083 appeared at tick 18,366.

Two copies started from the same tick-18,000 checkpoint and ran through tick 18,950. In one copy the only intervention was to return true from `grid.blockLooseUptake(body, part)` for this animal's mouth cells. Both copies retained touch, link feeding, seed consumption, neighbors and competition.

| Over 950 ticks | Normal feeding | Loose food blocked at #1917’s mouth cells |
| --- | ---: | ---: |
| Mouth intake from loose food | 1,545.22 | 0 |
| Joint intake from loose food | 83.77 | 434.62 |
| Solar intake | 172.76 | 175.66 |
| Children | 2 | 0 |
| Ending reserves | 1,626.80 | 1,425.33 |

The blocked animal survived and got more out of its joints. This is a selected example of a reproductive difference over a finite window. It cannot establish the typical effect of a mouth or predict a lifetime outcome.

## Reproduction of the measurements

The [six-thousand-tick records](mouth-returns.jsonl) include the intermediate trials. Use the same trial, scale, habitat and time window in a comparison. The previous release uses rules 204. The four-grain configuration uses rules 205. Intermediate experiments were private builds sharing the development rule number, distinguished in the records by `trial`.

Run from the project root with Chrome WebGPU and the project's Playwright dependency available.

```sh
for seed in 17 1321 502223776 1322 4093 6101
do
  node scripts/audit-mouth-returns.mjs "$seed" tidelands 205 24000 4 > "mouth-$seed.jsonl"
done
node scripts/summarize-mouth-returns.mjs 12000 18000 mouth-{17,1321,502223776,1322,4093,6101}.jsonl

# Print the corresponding comparison from the committed records.
grep '"trial":"four"' docs/mouth-returns.jsonl > four.jsonl
node scripts/summarize-mouth-returns.mjs 12000 18000 four.jsonl

# Inspect the three current runs or make another with the same settings.
grep '"trial":"course-three"' docs/food-course-trials.jsonl > course.jsonl
node scripts/summarize-mouth-returns.mjs 12000 24000 course.jsonl
node scripts/audit-mouth-returns.mjs 1322 tidelands 208 24000 4 current.ngz > current.jsonl
node scripts/food-course.mjs --webgpu --census --resume current.ngz
```

An optional last argument to the audit writes a new compressed save. To continue, use `node scripts/audit-mouth-returns.mjs --resume WORLD.ngz END_TICK [SAVE.ngz]`. For restored creatures the audit tracks income only from the restart tick. It labels births to those parents unknown because the save lacks separate lifetime cell and link income. The receipt observers move metabolism and parts of geometry onto the coordinator. Water still runs on WebGPU with parallel drift. In a 600-tick check on seed 17, the ordinary worker path and the instrumented path produced the same 15,362,607-byte uncompressed save by SHA-256. The ordinary pass accepted 60,742 worker budgets and ran 54,339 worker meal searches. This check covers one endpoint. Audit speed is unsuitable as a viewer benchmark.

The rendered rules 204 Archipelago replay from checkpoint 499 also reproduced its tick-2,770 save checksum. A separate production worker check started from tick 18,000 of Tidelands seed 1321. The worker and local mesh paths had the same census after 48 ticks. After reloading and advancing 48 more ticks, both had 881 organisms, 11,474 cells and 14,938 links. Their summed reserves differed by 0.000047 and summed positions by less than 0.01 along each axis. This comparison checks practical agreement. Long runs may diverge.

The full Node suite passed 4,596 tests with 47 skipped. Separate opt-in Chrome tests exercised shore drift, feeding, loading, and worker budgets. The optional Node Dawn backend was unavailable on this machine.
