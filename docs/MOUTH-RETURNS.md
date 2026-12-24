# What does a mouth earn compared with a chloroplast?

Checkpoint 500 compares fresh 4× worlds with adaptive rhythms and no feeding by hand. In the previous Tidelands rules, a mouth earned **0.23 times** the energy of a chloroplast between ticks 12,000 and 18,000. A creature could look busy eating while falling far short of its maintenance cost. One separate Archipelago replay had 30 payments to the same animal, 28 from scraps. It received just 88 usable energy through its mouths against 971 in basic upkeep.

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

This is aggregate energy parity within the chosen range. Light still led in the stricter birth comparison. The original and additional trios had different returns and several worlds were outside the band. In the extension past tick 18,000, returns fell in several dense populations, motivating a separate trial of reach at fixed food supply.

In the separate 4× Archipelago world with seed 1467904446, the late ratio moved from 0.79 to 1.03 with the fringe alone. Mouth income per 100 cell-ticks rose from 7.45 to 7.62. Chloroplast income fell from 9.43 to 7.43 as the populations diverged. The ratio alone overstates the gain to mouths there.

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
```

An optional last argument to the audit writes a new compressed save. To continue, use `node scripts/audit-mouth-returns.mjs --resume WORLD.ngz END_TICK [SAVE.ngz]`. For restored creatures the audit tracks income only from the restart tick. It labels births to those parents unknown because the save lacks separate lifetime cell and link income. The receipt observers move metabolism and parts of geometry onto the coordinator. Water still runs on WebGPU with parallel drift. In a 600-tick check on seed 17, the ordinary worker path and the instrumented path produced the same 15,362,607-byte uncompressed save by SHA-256. The ordinary pass accepted 60,742 worker budgets and ran 54,339 worker meal searches. This check covers one endpoint. Audit speed is unsuitable as a viewer benchmark.

The rendered rules 204 Archipelago replay from checkpoint 499 also reproduced its tick-2,770 save checksum. A separate production worker check started from tick 18,000 of Tidelands seed 1321. The worker and local mesh paths had the same census after 48 ticks. After reloading and advancing 48 more ticks, both had 881 organisms, 11,474 cells and 14,938 links. Their summed reserves differed by 0.000047 and summed positions by less than 0.01 along each axis. This comparison checks practical agreement. Long runs may diverge.

The full Node suite passed 4,596 tests with 47 skipped. Separate opt-in Chrome tests exercised shore drift, feeding, loading, and worker budgets. The optional Node Dawn backend was unavailable on this machine.
