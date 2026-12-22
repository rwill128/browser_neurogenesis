# What happened when the same animals met again?

![The arrow runs from a chloroplast on the orange animal into a repulsor on the green one. Another grip carries no energy.](images/return-visit.jpg)

In a 12× Archipelago, #2722 [washed a chloroplast on #2822](WASH-RESPONSE.md). They separated at tick 6,218. Nearly 3,000 ticks later they touched again. They attached 12 times between ticks 9,169 and 9,505 for a total of 164 ticks. Neither animal washed the other again.

| Source | Destination | Energy sent | Ticks with this connection |
| --- | --- | ---: | ---: |
| #2722 neuron 2 | #2822 eye 2 | 0.53361 | 19 |
| #2722 repulsor 13 | #2822 eye 2 | 0.35385 | 12 |
| #2822 chloroplast 6 | #2722 repulsor 13 | 2.16798 | 70 |

The original wash went from jet 9 to chloroplast 5. Neither cell took part in the later grips. The repulsor first sent and later received energy on different connections. Other grips held the bodies together without transferring energy.

We repeated the intact 600 ticks from 9,000 and compared two interventions on this pair. Closing their pores shortened attachment from 164 to 144 ticks and increased the final distance between their centers from 31.90 to 44.42. Preventing attachment left the centers just 13.83 apart. Both adults survived every replay without another child being admitted. The bodies and surrounding water kept moving in all cases. A delayed transfer alone cannot establish repayment.

## Follow them through a release

Open **Organism → Living grips → Recent encounters**. Choose **Follow both** beside a living partner. You can inspect either animal by clicking its label. The colors stay with the same IDs when you switch sides. **No grip** means they are still in view but have no living grip with each other at this tick. The camera follows both until you stop tracking, leave the view or lose one of them.

When one route carries energy, the labels identify the two cells. A second connection with closed pores does not obscure them. Several flowing connections get aggregate labels and separate arrows. The cell numbers refer to this tick. They can change as other cells fall off.

A **Cell plan** entry names the animal that supplied a position in the selected animal’s inherited plan. It uses the record of which positions were copied at fertilization. The label can be absent on new growth, ambiguous positions or older recordings. It does not mean the cell’s properties were inherited unchanged.

## The jet appeared in two children

![The inherited jet on #3110 clears the last dye from chloroplast 8 on #2814.](images/cleaning-child.jpg)

At tick 6,744, #2722 had a direct child, #3110. Another, #3519, followed at 7,600. Both grew the same jet at position `locus/1041/8`. The organ, gripper status and seven contact traits matched their parent’s, including cleaning strength 0.414836. They had quite different opportunities to use it.

* By 9,000, #3519 had spent 757 ticks attached to other animals. Its jet had collided with another body but had never formed a grip.
* At 7,821 and 7,822, #3110 used its jet to wash #2814’s chloroplast 8. At 7,913 and 7,914, #2814’s chloroplast 10 washed chloroplast 11 on #3110. These were separate visits. Both animals have #1041 in their ancestry.

A different child illustrates why the source of each cell matters. #3732 had the same chloroplast position as its seed parent #2822. The pollen donor #1936 also had it and supplied the frame. The seed parent supplied only the neighboring position. Following the label alone would have assigned the wrong parent.

## Did both gain energy?

For #3110 and #2814 the answer was yes over **160 ticks**. We started before the first wash at 7,820 and replayed until 7,980. The pair spent eight ticks attached. Less than 0.001 energy crossed the pores in either replay. Both intact continuations gave identical measurements.

| Energy at tick 7,980 | Both can wash | Neither can wash the other | Difference |
| --- | ---: | ---: | ---: |
| #3110 | 1,093.953 | 1,093.675 | +0.278 |
| #2814 | 1,187.099 | 1,186.358 | +0.740 |

To check the mechanism, we let the cleaner pay but left the coating on the recipient in one direction at a time. The first comparison started at 7,820 and the reverse at 7,912. We excluded the opening tick because harvesting precedes washing. The chloroplast on #2814 harvested 56.280 versus 55.481 light energy. The chloroplast on #3110 harvested 22.217 versus 21.873. Leaving residual dye caused extra attempts under the same payment rule. Both animals received more light once their cells were washed. Neither had a new child during those 160 ticks. This leaves long-term benefit and the importance of shared ancestry open.

## How often did children use the same patch?

We followed all 1,497 births in 1332 from 6,000 to 9,000. There were 155 animals that paid for at least one wash. Of 22,921 individual washes, 16,421 took place without the cleaner receiving any energy through any grip with that partner on the same tick. None involved two cells washing each other simultaneously.

The first column counts distinct children admitted after at least one parent was seen washing. The next requires direct birth or fertilization after the parent’s observed wash. For the last four rows we check the timing on the exact inherited patch. A successful transmission requires matching the expressed cell, its unique position, source, role, gripper status and all seven surface properties at admission. This misses sites that develop later.

| Children observed | Later admission | Later conception |
| --- | ---: | ---: |
| All | 118 | 98 |
| Matching patch present at birth | 67 | 57 |
| The patch touched another body | 36 | 30 |
| The patch formed a grip | 20 | 18 |
| The patch washed another cell | 4 | 3 |

One of the four, #2791, had been conceived at 5,792 before we observed the parent washing at 6,001. The three in the later conception group all produced offspring within the window. Longer-lived animals have more chances both to wash and to reproduce. These observations do not establish a reproductive advantage.

In a second intact replay we also recorded pollen release. Requiring the donor to have used the site before releasing pollen reduced the 98 to 95 and left the other four counts unchanged. The report calls these two timing checks `conceivedAfterWash` and `recipeAfterWash`. The second is omitted when release dates are unavailable.

## Can a patch choose between neighbors?

We measured every attached cell with positive cleaning capacity, including both sides of a grip, cells that could not pay and cells with nothing to remove. We followed each physical cell through reindexing. Repeated touches on one animal count as a single partner.

A second calculation held those same opening conditions fixed. One hypothetical response reduced secretion in proportion to dye on the target. Another reduced it in proportion to the dye-free fraction. For each response and each patch we fitted a constant output that spent the same total under the same limits on reserves, load, area and recognition. We summed the differences by partner and took half the sum of absolute differences to count each redirected unit once.

The last two columns give energy shifted between partners compared with each response’s own constant. The responses also reduce total spending. This calculation cannot predict later chemistry, changed movement, or whether any shift would help. The simulator still uses the original surface rules.

| World, ticks 12,001–15,000 | Attached patches | Washed at least one animal | Washed multiple animals | Original cost | Favor bare | Favor dyed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1330, rules 158 | 1,439 | 216 | 19 | 273.28 | 0.457 | 1.213 |
| 1331, rules 158 | 729 | 94 | 13 | 217.62 | 0.189 | 0.223 |
| 1332, rules 159 | 2,024 | 349 | 54 | 345.04 | 0.846 | 1.056 |

Across all three 12× worlds, 1,179,206 of 1,243,687 observations of attached patches found no surface load. Another 1,941 had no available activity, match or payment. The other 62,540 washes cost 835.93 energy. At matched cost the bare and dyed responses redirected 1.49 and 2.49 energy, respectively, or 0.18% and 0.30% of the original cost. These observations include long series on the same surface. They are not independent trials. In all three cases the decompressed world at 15,000 matched the original archive byte for byte.

## Repeat the study

Use WebGPU-capable Chrome and fresh output directories. For 1330 and 1331 use [the earlier 12× archives](WASH-AND-FLOW.md). In the commands below, cell numbers in the viewer and named captures start at one. The raw site arrays use zero-based indices.

```sh
node scripts/clasp-evolution.mjs artifacts/islands1332 12 1332 18000 3000 --rules=159
node scripts/grip-pedigree.mjs artifacts/islands1332/tick-6000.ngz 3000 artifacts/jet-family.raw.json > artifacts/jet-family.json
node scripts/wash-sites.mjs artifacts/islands1332/tick-12000.ngz 3000 artifacts/patches1332 --save
node scripts/wash-at.mjs artifacts/islands1332/tick-6000.ngz 1821 3110 9 2814 8 artifacts/offspring
node scripts/grip-function.mjs artifacts/offspring 160 160 artifacts/offspring-trials inert-all unclean
node scripts/wash-at.mjs artifacts/offspring/before.ngz 93 2814 10 3110 11 artifacts/return
node scripts/grip-function.mjs artifacts/return 68 68 artifacts/return-trials inert-all unclean
node scripts/record-basin.mjs --resume artifacts/offspring/before.ngz --camera follow --follow 3110 --partner 2814 --span 50 --fps 12 --ticks-per-frame 1 --seconds 10 --width 1152 --height 864 --out artifacts/offspring.mp4
node scripts/record-basin.mjs --resume artifacts/islands1332/tick-9000.ngz --start 158 --camera follow --follow 2722 --partner 2822 --span 61 --fps 23 --ticks-per-frame 1 --seconds 12 --width 1152 --height 864 --out artifacts/return.mp4
```

The pedigree report separates all washes in `cleaning` from the original observations requiring a simultaneous energy receipt. Rerun `node scripts/wash-sites.mjs --report RAW.json` to inspect the estimate for each patch with multiple paying opportunities. The recorded rows give tick, index of the opposite site, potential cost, cost cap, dye, recognition, total bound material and measured debit.
