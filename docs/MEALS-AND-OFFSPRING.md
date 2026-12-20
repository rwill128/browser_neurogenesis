# Did the meal change the brood?

In an ordinary 8× Archipelago, animal #938 started life on light alone. Later it drew energy from its own parent #803 while #992 fed on it. Replaying the same world shows how that changed a birth.

![At tick 8593, the ordinary world has twins and the one with lost intake has one child](images/meal-birth.jpg)

## One meal, three continuations

Start at tick 8,479 in seed 2015, rules 105. Twelve strikes were blocked. At 8,492 the first paid strike delivered 0.802 energy. In the experiment the prey still lost energy, the surface wore down, and the contact and gross feeding signals remained. At the end of each affected step the experiment removed just that payment from the recipient. Its later energy feedback, collisions and decisions were free to diverge. Nothing was returned to the prey.

| Energy withheld from #938 | Reserve at 8,546 | Direct births through 9,600 |
| --- | ---: | --- |
| None | 762.71 | Twins at 8,547, one at 9,468 |
| First payment only | 761.91 | Twins at 8,547, one at 9,560 |
| Every payment from #803 through 8,546 | 685.41 | One at 8,589 |

The ordinary exchange delivered 78.72 over 55 payments. The birth threshold was 708, with 351 paid per child. All three ordinary children were still alive at 9,600. The observed replay and an unobserved continuation both matched the uninterrupted world's final SHA-256, `d95e922133914acf169fd5684e636a30317dd575908704b7b12df5f3879e9bdf`. This example was chosen because the meal preceded a birth. It cannot show how often a meal matters or whether an animal learned to hunt.

## How many depend on living prey?

Each row pools three 8× Archipelagos through tick 9,600, seeds 1321, 2015 and 7319. Count animals born during observation that survived to the end of the age interval and had time for 1,200 more ticks of follow-up. A later death stays in the denominator. A prey majority means gross intake from living bodies exceeded all other intake combined during those 600 ticks. Light can clip at capacity. The last column counts those with a prey majority that had a child admitted during follow-up, including either parent of a germinating seed. Provisioning could have happened earlier.

| Rules | Age in ticks | Eligible | Prey majority | Of those, later parents |
| --- | --- | ---: | ---: | ---: |
| 104 | 1–600 | 1,088 | 4 | 1 |
| 104 | 601–1,200 | 771 | 5 | 0 |
| 104 | 1,201–1,800 | 543 | 5 | 2 |
| 105 | 1–600 | 1,127 | 2 | 0 |
| 105 | 601–1,200 | 824 | 7 | 3 |
| 105 | 1,201–1,800 | 577 | 4 | 1 |

All seven in the middle interval under rules 105 came from seed 7319. Two repeated the pattern in the next interval, #793 and its child #848. Only five of seven still had a majority after subtracting losses to other teeth. Across the three worlds, 36.8% of all prey intake came from a parent, child or sibling. More distant relatives can still fall outside this group. The age windows share individuals and their follow-ups overlap. The repetitions are interesting leads, with no evidence yet for inherited pursuit.

## Reproduce

Use the [native GPU setup](HEADLESS.md) and run each command in a fresh process. Change the seed and rules on the last command to obtain the other cohorts.

```sh
node scripts/audit-surfaces.mjs --rules 105 --native-gpu --scale 8 --seed 2015 --ticks 8479 --save before.ngz
node scripts/replay-meal.mjs --resume before.ngz --id 938 --prey 803 --until 8546 --ticks 1121 --native-gpu
node scripts/audit-surfaces.mjs --resume before.ngz --native-gpu --ticks 240 --record brood.ngv --record-every 2
node scripts/audit-fang-diets.mjs --rules 105 --scale 8 --seed 7319 --native-gpu --ticks 9600
```
