# Why Bank 2 emptied

Bank 2 was still producing offspring as its residents drifted east. Between ticks 39,500 and 40,000 the population fell from 29 to 14. Four births and one entry added five animals. **Nineteen left and one died on the bank.** By tick 44,116 the last resident had run out of energy. Plankton was accumulating in the empty habitat.

This is the [regional climate survey](REGIONAL-CLIMATE.md) on Archipelago seed 3396761542, 8×, Adaptive rhythms, rules 176. I replayed the saved world in isolated Chrome instances with hardware WebGPU and three helpers. No feeding, restocking, change to the live viewer or change to simulation rules. A bank is a fixed patch of favorable starting habitat. Its edge is a survey boundary that water, organisms and food can cross.

## Following the animals

The [100-tick census](bank-2.csv) covers ticks 36,000–48,000. Each row reports current stocks and totals since the previous row. The two climate columns average the multipliers at residents' centers and are blank during a vacancy. The final seven columns are energy, including the two columns for mouth bites.

| Tick | Residents | Former residents alive outside | Plankton particles on the bank |
| ---: | ---: | ---: | ---: |
| 36,000 | 52 | 0 | 254 |
| 38,000 | 42 | 19 | 106 |
| 38,500 | 38 | 30 | 116 |
| 40,000 | 14 | 25 | 226 |
| 42,000 | 4 | 14 | 250 |
| 44,000 | 1 | 2 | 410 |
| 45,500 | 0 | 0 | 441 |

- **The original 52.** Eating supplied the majority of lifetime intake for 35. Of these, 23 died outside the bank (18 depleted, five old age) and 12 inside (four depleted, eight old age). Sunlight led for 14 others. Twelve of those died outside too. Both groups were leaving.
- **Including new residents.** The bank gained 48 direct births, seven sprouts and 12 inward crossings. It lost 104 outward crossings and 15 deaths. Counting each animal just once, 92 left. Water velocity had an eastward component at all 104 exits. At death, 91 of 92 were east of their final crossing position.
- **After departure.** Of the 92, 83 died with depleted energy and nine reached the end of their cells' lives. Median time from final exit to death was 1,130 ticks. The last emigrant died at 45,029. Energy depletion is the terminal condition. Twelve of the 83 had also taken a recorded wound during observation. Two living descendants of the starting residents remained elsewhere at 48,000, tracing either parent through births since 36,000. This survey does not count dormant seeds.
- **Same animals, same duration.** For 71 distinct emigrants we observed 500 uninterrupted steps immediately inside and 500 outside. Median energy acquired by eating fell from 264 to 124. It fell for 44 of the 71. Median change in reserves went from −11 to −176. Reserves also pay for reproduction, movement and maintenance. The comparison excludes short stays and early deaths. It cannot separate age or reproduction from location.

## Was the food supply failing?

Earlier, at tick 30,000, the mean plankton multiplier at occupied positions was only 33%, yet 41 animals lived here. From 24,000 through 36,000 eating supplied 83.9% of local intake. During the collapse, the multiplier reached 98% by 38,500 and nearly 100% by 40,000.

From 36,000 through 48,000, eating still supplied **79.2%** of Bank 2's intake. Mouths collected 81,563 energy from plankton alone (63.8% of all intake), 3,521 from debris, and other feeding supplied 10,237 through filters, 5,932 from seeds and 30 from nectar. Filters can catch both plankton and debris. Sunlight supplied 26,367 after subtracting 4,925 overflow. Predation added 166. These are acquisitions before deducting activity and maintenance costs. Some meals go into provisions. The measurement uses the center at the start of each step, so gains on the exit tick count inside.

The main change was the rate of departure. Per 1,000 ticks of residence summed across animals, Bank 2 had 0.132 net departures in the preceding 12,000 ticks and 0.493 during the collapse. Births plus sprouts changed from 0.347 to 0.295, while local deaths fell from 0.159 to 0.080. The colony lost residents faster than it replaced them.

## Replaying from the same tick

Every row starts with the same 52 residents at 36,000. The columns count residents.

| Change | 38,000 | 40,000 | 44,000 | 48,000 |
| --- | ---: | ---: | ---: | ---: |
| Original | 42 | 14 | 1 | 0 |
| Full local plankton multiplier | 38 | 18 | 23 | 35 |
| Full local sunlight multiplier | 42 | 20 | 24 | 29 |
| No new local plankton | 28 | 9 | 13 | 24 |
| No local sunlight | 37 | 15 | 24 | 20 |
| Stop driving currents worldwide | 65 | 49 | 52 | 33 |
| Minimum water coupling for the original group and descendants | 6 | 9 | 14 | 32 |
| Current source −0.01% for one step | 41 | 21 | 6 | 8 |
| Current source +0.01% for one step | 40 | 24 | 13 | 18 |

Stopping the current sources left 49 residents at tick 40,000, compared with 14 under normal flow and at most 20 in either full-supply trial. Stopping the sources leaves water momentum and creature feedback in place and changes food transport too. Lowering coupling changes drag, inertia and propulsion response together. It made the initial loss worse. Neither test isolates passive carriage alone.

Even the two tiny disturbances left a reproducing population without a single living leaf at 48,000. The sharp decline is reproducible. The final extinction is sensitive to small changes. A single replay with extra food would have been misleading evidence for a food shortage.

## Why sunlight leads so often

The diet map gives one vote per living animal to its largest **gross lifetime** source. A creature getting 51% of its energy from sunlight and 49% from particles can look like a pure photosynthesizer. Across three persistent banks at tick 72,000, 97 of 103 were light-led. **77 of those 97 still had mouths**, 74 had acquired food, and 36 obtained over a fifth of their lifetime intake from eating after subtracting light overflow. All 97 still ranked light first after the overflow correction.

| Bank | Light-led / living at 72,000 | Light-led with mouths | Light share, 60,000–72,000 | Eating share | Direct plankton share of total |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 68 / 73 | 66 | 67.9% | 31.1% | 25.2% |
| 4 | 15 / 15 | 4 | 91.5% | 8.5% | 8.4% |
| 10 | 14 / 15 | 7 | 79.8% | 20.2% | 18.5% |

Over those 12,000 ticks, the three banks together acquired 73.0% from light, 26.3% from eating and the rest from prey. These percentages include individuals that died or moved. Bank 1's eating share had been 42.7% at 36,000–48,000 and 30.0% at 48,000–60,000.

A functioning leaf can collect every lit tick within its [local solar budget](RESOURCE-EPOCHS.md). A mouth or filter needs physical overlap with moving material. Water can carry both the animal and its food away. To test the value of each source, I replayed Bank 1 from the same 76 residents at 60,000.

| Change | Residents at 64,000 | Residents at 72,000 | Births + sprouts | Net outward crossings | Deaths inside |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 78 | 73 | 299 | 217 | 85 |
| Current source +0.01% for one step | 63 | 100 | 340 | 232 | 84 |
| No new local plankton | 39 | 84 | 195 | 115 | 72 |
| No local sunlight | 29 | 22 | 68 | 52 | 70 |

Without new local plankton, residents fell to 35 by 65,000 and recovered as the sky brightened. They collected 0.588 light per resident per tick in the first 4,000 steps and 0.924 in the last 7,000. The high final count hides fewer births and fewer net departures. Without local sunlight, food alone supported much less reproduction in this population.

These controls change the local multiplier at each sampled position. Sunlight also affects vision and seed opening. Bodies can straddle the boundary. Turning off local plankton arrivals leaves existing particles, imports, seeds and debris available. This is one world's response to one resource cycle. A useful next test is whether sheltered particle-rich habitats retain specialist feeders across independent worlds under matched supply.

## Reproducing the study

From the project root with Chrome, WebGPU and playwright-core available, save the regional survey at the desired tick in a fresh directory. Save files and recordings stay local.

```sh
mkdir -p artifacts/bank-study
node scripts/survey-climate.mjs --seed 3396761542 --scale 8 --ticks 36000 \
  --save-to artifacts/bank-study > artifacts/bank-study/survey.csv
cd artifacts/bank-study
node ../../scripts/replay-bank.mjs tick-000000036000-1.ngz --bank 2 --until 48000 \
  --interval 100 --record bank.ngv > observed.jsonl
node ../../scripts/report-bank.mjs --series observed.jsonl > bank-2.csv
node ../../scripts/report-bank.mjs observed.jsonl
```

For an intervention, omit `--record` and pass `--treatment` with `full-food`, `full-sun`, `no-food`, `no-sun`, `stop-forcing`, `low-coupling`, `pulse-down` or `pulse-up`. Change the save tick, bank and end tick for the later trials. Compare the unmodified census with [the archive](regional-climate.csv) before interpreting differences. In the original replay, population, cell count, cumulative births and deaths and Bank 2 occupancy matched all 25 archived censuses at 500-tick spacing. Matching these counts does not establish byte-for-byte identity on other hardware.
