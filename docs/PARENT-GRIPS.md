# What were the parents doing when the seed formed?

Choose **Ecosystem → Find an organism → Living grips → Parents attached at pollination**. Or use **Energy reversed at pollination** for the subset that switched direction between two consecutive ticks. These searches cover living offspring. The **Parents at pollination** panel links back to surviving parents and sits above the child's **Seed journey**. Old worlds and recordings keep their original data.

## A 4,581-tick wait

At tick 18,000 in 8× Archipelago 1324, inspect #2705. Both parents are gone. The child still has a record of the exchange between #1320 and #1077 that began at tick 9,283.

| Tick | Observation |
| ---: | --- |
| 12,662 | #1077 released pollen. |
| 12,702 | #1320 sent 0.125 energy to #1077. In 3,420 ticks attached, #1320 had sent 655.60 and received 108.90. |
| 12,703 | #1320 formed a seed. #1077 sent back 1.065 energy through the same grip. |
| 12,726 | The pollen donor #1077 made the first recorded bite on the floating seed. |
| 12,768 | The seed landed. |
| 17,284 | #2705 sprouted on attempt 273 with 542.78 of the original 726.77 provision remaining. |
| 18,000 | 21 of the 209 living sprouts had parents attached at pollination. Five showed a reversal. Another 31 of 258 dormant seeds carried a parental encounter. |

The bite record identifies only the first eater. It cannot attribute the entire loss of 183.99 to that one organism. The reversal also says nothing about intent. Creating a seed withdraws energy before the contact solver compares the cells' local reserves. [Replaying the same two parents from different times](GRIP-HISTORY.md#a-seed-that-outlived-both-parents) produced different outcomes.

## Which contacts qualify?

Pollination runs before this tick's grip solver. We require the specific seed bearer and pollen donor to have been attached at the end of the preceding tick. A new grip later on the pollination tick cannot retroactively qualify. No transfer is required. The panel shows the last completed encounter totals, followed by the net flow on the preceding tick and the seed formation tick. The net is the difference between total transfers in the two directions over all links of that pair. Only a strict change between opposite signs counts. A pause, equal opposing payments or detachment cannot trigger a reversal.

A small record travels with the dormant seed. It contains IDs and measured quantities. It has no effect on metabolism, control, germination or inheritance. Each new generation records its own parents. When a save or replay predates rules 157 the viewer does not attempt to infer this history.

## Checks

Run the following in a fresh output directory with the WebGPU harness available.

```sh
node scripts/clasp-evolution.mjs family 8 1324 18000 3000 --rules=157 > family.jsonl
node scripts/clasp-evolution.mjs continuation 8 1324 13200 3000 family/tick-12000.ngz --rules=157 > continuation.jsonl
node --test node-harness/tests/parentGrip*.test.mjs
```

Thirty censuses every 600 ticks through 18,000 matched R155 on population, births, deaths, generation, body sizes, active grips, pair totals, events and maximum reserve error. The R155 comparison had restarted at 12,000. Resuming R157 at the same point also matched its two following debris censuses, including the tracked scavenger. A continuous run can still identify older wound fragments that the restarted research observer cannot. This check compares measured outputs. A separate CPU test compares full digests across dormancy and admission.

All six WebGPU saves reopened. The record in the dormant seed at 15,000 matched the sprout at 18,000. Chrome also verified the finder, links, backward seeks, deceased parents and a grip without exchange using a 4× recording of 1322. The R156 viewer kept its original choices.
