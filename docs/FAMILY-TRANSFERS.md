# Do the same families exchange energy again?

[The family in the birth replay](BIRTH-FLOW.md) did. A grandchild of #6965 later supplied both of #9037's offspring, each through a different intermediary. The first intermediary, #9124, washed #6965 on 416 ticks. Its only admitted child #13285 had no recorded grip or offspring by tick 15,000.

| Source | Middle | Recipient | Ticks in Archipelago 1341 |
| --- | --- | --- | --- |
| #6965 | Its child #9124 | Its sibling #9037 | 5,993–6,513 |
| #11852 | #8864 | #12457 | 9,122–9,406 |
| #11852 | Its child #13984 | #11199 | 11,576–11,664 |

In each row the source supplied the middle animal while the middle animal supplied the recipient. These transfers happened through different cells. The middle animal could have drawn on its existing reserves.

#11852 and #11199 shared a seed before their later encounter. The pollen was released at 8,000, fertilization occurred at 8,090 and #13661 sprouted at 8,766. Their own cells never formed a recorded grip with each other through 15,000. The later chain cannot explain that child.

## Reproductive outcomes

Count the offspring of all three original animals, including pollen contributions. Count their children in turn through the end of the recording, regardless of whether the parents survived.

| Parent | Offspring | Born | Offspring's own admitted children |
| --- | --- | ---: | ---: |
| #6965 | #7490 | 3,041 | 4 |
| #6965 | #9124 | 5,055 | 1 |
| #6965 | #10673 | 6,514 | 3 |
| #9124 | #13285 | 8,518 | 0 |
| #9037 | #11199 | 6,955 | 6 |
| #9037 | #12457 | 7,926 | 2 |

Using equal follow-up through age 3,000, four of the six had a child admitted. The corresponding counts were 22 of 48 other admissions in the same primary line and 35 of 82 others in the source's birth region. Two of the six were already alive before the chain. #9124's seed was fertilized by age 3,000 but sprouted later. These comparisons describe a selected family. They cannot establish a reproductive benefit from cleaning.

## Opportunity to repeat a chain

Require 60 consecutive ticks of positive transfers from A to B and B to C, with three distinct bodies. The same bodies can have several runs and several sites. Other links can transfer energy in the opposite direction. A missing transfer ends a run.

| Archipelago and observed ticks | Runs | Distinct triples | A is B's birth parent | Also C is A's sibling | Also C is B's child |
| --- | ---: | ---: | ---: | ---: | ---: |
| 12× 1338 · 18,001–30,000 | 534 | 383 | 34 | 4 | 5 |
| 12× 1339 · 18,001–30,000 | 389 | 278 | 83 | 1 | 33 |
| 24× 1341 · 601–15,000 | 2,855 | 1,998 | 294 | 24 | 45 |

In the last two columns the sibling and child comparisons use the birth parent. Of the 24 runs like the original in 1341, only #9124's included washing the source.

No directed chain repeated after replacing all three animals with their immediate offspring, even requiring just one tick in each generation. We required the earlier chain to qualify before the first conception. Opportunity was rare. In 1341, 994 sustained triples had three different birth parents outside the triple. Only four of those triples had parents that previously formed both corresponding grips, even allowing them to happen separately. One had the required direction on both links within the recorded transfer window. In the two 12× worlds, neither set of eligible triples (242 and 99) had both earlier grips.

## Did offspring take on the same role with other partners?

Use admissions whose conception falls inside the transfer window, with 3,000 ticks of follow-up after admission. Compare those whose birth parent had already shown the role before conception to others in the same primary line, birth region, 600-tick admission period and direct or seed origin. Apply the comparison rate in each group to the corresponding number of exposed offspring. A cleaner must occupy the middle position and wash the source during that run. The timing of the qualifying wash must meet the same cutoff.

| World | Middle role by age 3,000 | Expected | Cleaning by age 3,000 | Expected |
| --- | ---: | ---: | ---: | ---: |
| 1338 | 1/11 | 0.69 | 1/2 | 1.00 |
| 1339 | 5/15 | 4.46 | 0/1 | 0.00 |
| 1341 | 78/229 | 72.05 | 2/22 | 2.69 |

Both groups here had to exchange with at least two partners by age 3,000. That condition itself depends on survival and anatomy. Neither the number of partners nor a sustained chain tells us whether the source cell carried anything to remove. Many animals are related. Repeating a role can reflect common surroundings.

Requiring the same inherited cell count too left 2 cleaners among 21 eligible offspring in 1341, against 1.17 expected. Requiring both groups to have actually held a middle position, without matching size, gave 2 of 10 against 3.38 expected. With both restrictions, only four exposed animals and five comparisons remained. Which direction the small difference takes depends on the comparison. There is little evidence for reliable repetition of this role in these records.

## Reproduce

Use the same archived continuations as in [the birth study](BIRTH-FLOW.md). The optional chain selects the longest run of the requested trio. A second report counts single-tick chains. Both use offspring admitted to the simulation. Dormant and lost seeds are absent. The birth-parent line is a matching variable here, separate from the diverging forms in the viewer.

```sh
node scripts/grip-cohort.mjs --families 600 15000 world --open=opening/tick-600.ngz --chain=6965,9124,9037
node scripts/grip-cohort.mjs --families 18000 30000 run-1338 run-1339
```

If the opening save and its receipt live outside a run directory, pass `--open=FILE.ngz` and `--receipt=FILE.history.json` after that directory. The 64 observation blocks predate independent transfer digests. Both checkpoint receipts, the log prefix, the recorded amounts and distinct payment ticks were checked.
