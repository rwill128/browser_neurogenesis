# When two families meet again

An eye on #3231 cleaned a swimmer on #3458. Their children found each other, and so did their grandchildren. On the second and third encounters the same inherited emitter surface did the washing. The third cleaner [later struck its partner's eye](PULL-AND-STING.md). What survived three generations was a direction of activity. There is little evidence of a lasting benefit for both families.

## Count the opportunities

We used first grips in three independent Archipelagos with adaptive rhythms, three parallel workers and WebGPU under rules 168. The first held tick starts a 600-tick window. Deaths count. Pairs that first gripped earlier in life, or too near the cutoff, do not enter. Both partners must have a known birth parent. We exclude pairs sharing any recorded ancestor through either birth or pollen. To count as a previous encounter, the two birth parents had to grip before either offspring was born.

| World | Window | Eligible first grips | Parents previously gripped | Washed in a direction the parents used | Washed in another direction |
| --- | --- | ---: | ---: | ---: | ---: |
| 12× 1338 | 18,001–30,000 | 901 | 36 | 3/9 | 0/63 |
| 12× 1339 | 18,001–30,000 | 1,216 | 73 | 13/39 | 15/107 |
| 24× 1341 | 601–12,000 | 4,018 | 173 | 3/14 | 15/332 |

Each of the last two columns counts directions among **only** pairs whose parents met. Prior washing also had to precede both births. An offspring pair that pays on ten ticks counts once per direction. Directions, siblings and repeat appearances by the same individual are correlated. The parents have different amounts of time to meet. A shared surface, a shared neighborhood or both could produce this pattern. There is no test of deliberate partner selection here.

In 1341, 35 shared offspring sprouted after the first grip within the observation windows of the 4,018 eligible pairs. **14 were already fertilized** before contact. Another 7 used pollen released by the first grip tick. Only 14 followed a later pollen release. The counts exclude seeds still dormant. One particularly revealing case falls outside the common window. #15724 released pollen at 10,478. It fertilized #15649 at 10,744. The pair first gripped at 10,762, 18 ticks later. Their child #18241 sprouted at 11,372. That grip cannot explain conception. The JSON report keeps the longer histories of individual cases separate from the fixed windows.

## Follow both sides

These are matched replays of the three encounters in 1339. Each starts immediately before the ordinary pair first gripped. For each encounter we compare the same individuals at the same time horizon. The next experiment starts from the original history. A later generation need not exist in an altered run.

The entries below count children formed **after** the ordinary first wash that had themselves reproduced by the cutoff. Within each entry the cleaner comes first. In the last two columns washing was disabled only for a different pair that washed on the same tick. We selected the nearest and farthest disjoint pairs by minimum wrapped distance between any two body centers at the opening, before looking at later outcomes.

| Pair | First wash → cutoff | Ordinary | No washing | No exchange | Grip alone | No grip | Other near | Other far |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #3231 → #3458 | 11,740 → 15,000 | 1 / 3 | 0 / 1 | 1 / 3 | 0 / 1 | 0 / 2 | 1 / 2 | 0 / 2 |
| #3815 → #4054 | 13,778 → 18,000 | 0 / 2 | 0 / 1 | 1 / 1 | 0 / 1 | 0 / 1 | 1 / 2 | 1 / 1 |
| #4270 → #5473 | 18,483 → 21,000 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

A child formed by direct reproduction uses its birth tick. A seed uses fertilization. Pollen can have been released earlier. Children with little time to reproduce still count as observed through the cutoff. No intervention disables ordinary physical collisions. With washing off, neither the payment nor the chemical effect occurs. With exchange off, the pores cannot transfer reserves. Grip alone retains attachment while disabling both. No grip prevents attachment between the selected partners.

- The first pair remained alive throughout. They exchanged no energy. In both disjoint controls they still gripped for 34 ticks and #3231 still spent 0.090 cleaning. Switching off cleaning 2,532 units away changed the number of #3231's admitted children from two to one. The count that reproduced fell from one to zero. Late differences are sensitive to changes elsewhere.
- The next pair both survived. #3815 paid 0.00126 once. #4054 sent 1.923 energy back over the observation window. With the pores closed, more of the cleaner's children reproduced and fewer of its partner's did.
- The last pair exchanged no energy. #4270 paid 0.480 and struck #5473 once. #5473 lived another 1,392 completed ticks in the ordinary replay, 1,824 without washing and all 2,518 without gripping. Turning off cleaning in a nearby pair changed the number of strikes from 1 to 12.

We also checked the first recurrence in 1341. #7592's thorn washed #7682, and the same inherited thorn surface on #8645 washed #8184. The first cleaner paid 3.889 over 308 strokes on three cells. #7682 survived 1,191 ticks of the 2,138 observed, or all 2,138 with washing off. In both runs two of its offspring reproduced. The second pair gripped for five ticks and both had one child in each replay. Neither child had reproduced after 640 ticks of follow-up. These cases motivated a closer look at simultaneous energy routes through several neighbors.

## Reproduce

Use the [verified continuation directories](GRIP-COHORTS.md) for the population counts. The archive receipts predate the optional transfer digests. The reader still checks both saves, the history prefix, each transfer block's totals, direction, tick counts and endpoints. The ordinary continuation for each replay below matched the uncompressed independent save byte for byte.

```sh
node scripts/grip-cohort.mjs --json 600 12000 world --open=opening/tick-600.ngz
node scripts/wash-family.mjs --pair tick-11739.ngz tick-15000.ngz 3231 3458 3261 first
node scripts/wash-placebo.mjs tick-11739.ngz 3231 3458 3261 other
node scripts/wash-placebo.mjs --report first other
```

To make a fork, use `node scripts/clasp-evolution.mjs start 12 1339 11739 3000 tick-9000.ngz --rules=168`. Use fresh paths for later forks. The other starts, subjects and durations are 13,777 (#3815, #4054, 4,223 ticks) and 18,482 (#4270, #5473, 2,518 ticks). For 1341 use `--pair --wash-only` from 3,862 (#7592, #7682) and 5,360 (#8184, #8645), both ending at tick 6,000. Supply IDs in increasing order. The payer is recorded separately.
