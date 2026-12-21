# When a fang bites the cell that cleaned it

A wash is something a cell can do while gripping a living partner. The cell spends local energy to remove a fraction of the venom, toxin, dye and mucus stuck to the other cell. [The amount depends on the two surfaces](WASH-AND-FLOW.md). The wash can make a blocked cell work again. It leaves weapons, armor and venom stores in place.

Cleaning strength is inherited. A cell with that trait can wash a compatible surface whenever they attach and it has energy. It needs no brain or specialized cleaning organ. The rules pay no reward and make no prediction about who benefits. Pores can pass energy independently. In the following two encounters no energy passed through the pictured grip on the tick shown.

## The same two cells, in reverse

![The cyan ring marks the washed fang. Red marks surround the chloroplast it just bit.](images/cleaner-bitten.jpg)

In Archipelago 1330, #4059 and #3675 had already produced a child. At tick 11,080, #4596 grew from a seed of #4059 fertilized by pollen from #3675. At 12,006, chloroplast 6 on #4059 began cleaning fang 12 on #3675. It paid 0.411 energy over 64 washes. The fang bit that very chloroplast at 12,066, 12,068, 12,069 and 12,070. The final bite came before release on that tick. The child retained both parental cleaning loci from #4059 and later washed a third organism, #3248. We did not identify which cell made those later payments.

Did cleaning help the fang? The same saved world produced four bites in each replay.

| Treatment from tick 12,006 | First bite | Energy lost across four bites | Energy credited to attacker |
| --- | ---: | ---: | ---: |
| Natural wash | 10.598 | 32.109 | 31.949 |
| Cleaner pays, material stays on fang | 7.792 | 24.457 | 24.335 |

The paid control restored the surface loads immediately after each wash. The same cost rule applied on every attempt. Total costs agreed within a billionth of an energy unit. On the intact trajectory the victim lost **31% more** energy to bites. The cleaner also paid for washing.

To isolate dye, we repeated the first bite after fixing contact geometry. Replacing only the washed fang’s dye load of 0.257137 with the control’s 0.400864 cut the withdrawal from 10.597796 to 7.791945. The opposite substitution in the control raised it from 7.791963 to 10.597820. The fang had no mucus at that contact. This identifies a direct effect on that bite, without having to interpret later population differences.

In **Ecosystem → Watch cleaning**, look for **Fang bit its cleaner**. The button names the attacker and the victim. Red inward marks show where the washed fang took energy from its cleaner. Select either label to see the last bite and the wash that preceded it under **Living grips**. The camera stays with both animals. The mark requires the same two physical cells within 24 ticks. A wound on another limb does not count. Both cells must survive to be displayed. A marker alone cannot tell you how large the bite would have been without the wash.

## Two chloroplasts

![In Archipelago 1331 both chloroplasts removed dye from each other on the same tick.](images/reciprocal-wash.jpg)

In 1331 at tick 12,068, #4231 washed chloroplast 11 on #4312. At 12,338, its same chloroplast 9 attached to a different cell, chloroplast 3. Both removed dye. **Washed each other** requires a successful wash in both directions between the same two cells on the same tick.

We replayed that second contact twice, keeping each cell’s payment but making one direction ineffective at a time. Each comparison began with the same recipient reserve at its next opportunity to harvest light.

| Recipient | First light intake | With the other cell’s wash ineffective | Its own cleaning cost through 12,500 in the intact run |
| --- | ---: | ---: | ---: |
| #4231 cell 9 | 0.201710 | 0.200801 | 0.741 |
| #4312 cell 3 | 0.277773 | 0.277139 | 0.761 |

The first differences were small. Gross light through tick 12,500 was 28.37 versus 26.64 for #4231’s cell and 46.32 versus 41.92 for #4312’s. Later contacts and expenses also changed. Both adults survived the 500-tick observation and neither had a new child admitted. The immediate gain to both cells leaves open whether washing pays for itself over generations.

## How often did this happen?

We used two 12× Archipelagos under rules 158. The counts below require both animals present at 12,000, no grip between them at load and no overlap in fully assigned ancestral shares including pollen parents. Opportunities are distinct pairs with physical cell contact through tick 15,000. First encounter means the first observed continuous attachment in the window.

| Pairs | 1330 | 1331 |
| --- | ---: | ---: |
| Physical contact | 782 | 282 |
| Attached | 249 | 115 |
| Cleaned during the first encounter | 13 | 14 |
| Cleaned during any encounter | 19 | 14 |
| Cleaned both ways in the first encounter | 0 | 0 |
| Cleaned both ways at any point | 0 | 3 |

The last two rows allow different cells and times. The viewer’s same-tick marker has a stricter definition. This screen excludes many nearby relatives. It also misses animals born after the window opened.

For tissue replays we chose the earliest eligible washes through 12,500 with the two cells already present at 12,000. The reciprocal return and the dye swap were follow-ups. The other primary observation in 1331 was neuron 10 on #3625 washing jet 5 on #2761. At equal reserve the next impulse rose from 2.49010 to 2.50160. A child of #3625 used the same inherited strength on a chloroplast to wash a grandchild of #2761. Both 1331 examples involve the same two ancestral groups. Of 32 residents in the cleaner’s group with that coefficient, ten encountered the other group, eight attached and four cleaned during first encounters. Shared anatomy and repeated local opportunity can produce this pattern.

## Repeating a particular wash

Use [the same world generation procedure](WASH-AND-FLOW.md) with seed 1330 or 1331. Start with fresh output directories and a WebGPU-capable Chrome. Input the number of ticks from a save to the stroke, then the cleaner’s ID and cell and the recipient’s ID and cell. Cell numbers start at one. Both cells must already exist one tick before the wash. The recorder follows cell identity across changes in array position.

```sh
node scripts/wash-at.mjs artifacts/islands1330/tick-12000.ngz 6 4059 6 3675 12 artifacts/fang
node scripts/grip-function.mjs artifacts/fang 100 100 artifacts/bites inert-all
node scripts/wash-at.mjs artifacts/islands1331/tick-12000.ngz 338 4231 9 4312 3 artifacts/light
node scripts/grip-function.mjs artifacts/light 163 163 artifacts/intake inert-all
```

Reverse the last two ID and cell pairs with fresh directories to measure the other direction. The trial repeats the intact measurements, then leaves the selected direction’s loads in place after each payment between those animals. Later strokes on other cells between the same animals can also be affected. The report separates surviving earlier joint children from new admissions. It cannot reconstruct children that died before the starting save.
