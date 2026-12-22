# A birth changes who supplies whom

In 24× Archipelago 1341, #6965's mouth sent energy to a swimmer on its older offspring #9124. Another cell on #9124 was supplying a swimmer on #9037. At tick 6,514, #6965 gave birth to #10673. Its mouth immediately began receiving energy through the very same grip. For the next 957 ticks, including the birth tick, #9124 sent energy to both relatives.

## Step through the birth

Open **Field guide → Who feeds whom after a birth?** Choose **Just before** and **Birth**. The arrow between the amber parent and the mint swimmer turns around. The arrow to the blue swimmer keeps pointing the same way. The white rims identify the cells in contact. The colored areas inside the rims and the bars show the fraction of local reserves just before each exchange. The arrow amounts are energy transferred that tick. You can scrub the recording backwards, including across the birth.

Expand **What if the parent paid later?** to compare five measurements from the same tick. Only the readout in this section changes. The motion above it always shows the original run. All 72 ticks came from the full simulation. The view isolates four members of one family. #9037 is the parent's sibling. Two other neighbors remained attached to the parent outside this view. Neither cleaned nor exchanged energy in this interval.

## Was this a payment for cleaning?

The swimmer washed dye off the mouth earlier. Neither cell cleaned on the birth tick. The rule for exchange compares the fraction of reserves in each cell after the costs of reproduction and washing. Each end's inherited membrane can restrict the rate in one direction. No rule pays a cleaner or checks for kinship.

We restored the whole world at tick 6,513. In five runs the same child appeared at the same place with the same 507 energy. We varied how much the parent paid before the exchange, collecting the balance immediately afterwards within the same tick. The physical contacts, tension and initial conductance matched. The swimmer was 65.62% full.

| Parent's payment before exchange | Mouth fill | Energy transferred | Received by |
| --- | ---: | ---: | --- |
| None | 77.63% | 0.08135 | Swimmer |
| Overhead only, 61.54 | 73.37% | 0.05250 | Swimmer |
| Half, 284.27 | 57.97% | 0.01302 | Mouth |
| Child's grant only, 507 | 42.56% | 0.03920 | Mouth |
| Full cost, 568.54 | 38.31% | 0.04644 | Mouth |

The swimmer's membrane allowed 25.08% of the rate out and the full rate in. The verifier now compares conductance before this response, then checks the measured response against both inherited biases and the two local reserves. The full-cost run repeated exactly. Skipping birth also left the direction unchanged from tick 6,513, but skipping a birth changes other state. Delayed payment keeps the child in the comparison.

The transfer from #9124 to #9037 was 0.14089 in every birth run. The two exchanges used different cells. Circulation between cells had already happened that tick. This experiment explains the initial reversal. It leaves open why the new direction lasted and whether either partner benefited over its life.

## How often did this happen?

Start with a tick where A supplied B, B sent nothing back to A, and B supplied at least one other organism C. On the following tick count a reversal only if B sent to A and A sent nothing to B. Keep lost connections, silence and simultaneous transfers in the denominator. Count each A–B direction once per tick even with several cells, newborns or other recipients.

| Archipelago and ticks observed | A gave birth | B gave birth | A formed a seed | B formed a seed | A's seed sprouted | Other |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 12× 1338 · 18,001–30,000 | 10/14 | 0/17 | 33/36 | 0/11 | 0/29 | 421/122,956 |
| 12× 1339 · 18,001–30,000 | 28/29 | 0/22 | 11/12 | 0/12 | 0/9 | 232/103,380 |
| 24× 1341 · 601–12,000 | 108/117 | 0/60 | 63/72 | 0/37 | 1/45 | 1,097/351,230 |
| Same world, subsequent check · 12,001–15,000 | 44/53 | 0/29 | 25/29 | 0/12 | 0/29 | 631/234,735 |

The first three windows produced 146 reversals in 160 direct births by A. In 145, B also continued supplying at least one of the same recipients. All 44 reversals in the subsequent check retained such a recipient. The first tick in each window establishes eligibility. Many observations share animals, ancestry and surroundings. These counts describe encounters, with no independent-trial assumption.

### Separating seed formation from sprouting

At tick 7,679, pollen from #8737 fertilized #9124. On that tick #9124 went from supplying #9037 to receiving from it. Their exchange stayed reversed for 70 ticks. The seed became #13285 at tick 8,518. This observation prompted the extra breakdown by fertilization across all four windows.

Seed formation includes only fertilizations whose offspring had sprouted by the end of the window. The bearer paid at fertilization. The pollen donor did not pay that bill. Unobserved seeds, including dormant ones, can still be present under Other. Direct birth takes precedence over fertilization, which takes precedence over sprouting. No two partners both gave birth or both provisioned known seeds on the same eligible tick.

## Reproduce

Use a recorded continuation from [the cohort study](GRIP-COHORTS.md). The opening save and its history receipt can be supplied separately with `--open=` and `--receipt=`. The 64 archived blocks predate individual event digests. We checked both endpoint receipts, the log prefix, transfer totals, sites and distinct paid ticks. The ordinary birth replay and an independent 160-frame recording also reproduced the direction and exact amounts on ticks 6,513 and 6,514.

```sh
node scripts/grip-cohort.mjs --networks 12000 15000 world
node scripts/clasp-evolution.mjs origin 24 1341 6513 3000 world/tick-6000.ngz --rules=168
node scripts/grip-birth.mjs origin/tick-6513.ngz 6965 9124 birth
node scripts/make-birth-plate.mjs --capture world/tick-6000.ngz source.json.gz
node scripts/make-birth-plate.mjs source.json.gz world 9000 birth plate.json
```

In the network report, `directions` contains the prospective counts above. `fork` tracks simultaneous transfers to two recipients and `chain` tracks receipt from one while supplying another. `reversals` gives examples where the third recipient stayed connected on the following tick. Each episode requires the same three bodies on successive ticks. Sites may change as the bodies grow.

The last two commands regenerate this specific Field guide example. The exporter checks all 144 transfers, the lack of washing, parentage, tissue identities, spring endpoints and the measured birth costs. Coordinates round to the nearest 1/1,024 world unit. The 30 kB recording loads only when requested. A separate browser checked all 72 displayed directions and amounts against the data, plus backwards scrubbing, reopening, narrow layouts and recovery from a failed load.
