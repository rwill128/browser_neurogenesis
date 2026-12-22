# Can a growing tip build its own support?

![The eye on #4271 grows a second connection to a neighboring neuron](images/closing-eye.jpg)

At tick 12,929 in Archipelago 1333, the eye at the end of this arm could reach another neuron, 8.31 units away. In a private replay it spent 3.47 energy on the mint spring. The violet neuron beneath it expired at 15,620. The eye kept sensing for the remaining 340 ticks of observation. Without the spring, that same loss took three other cells with it. The result was the same when the body paid for material alone.

There was a cost to where the eye ended up. In ordinary growth the eye spent 257 ticks attached to other creatures and took in 23.12 energy through grips. With the material charge alone that was 239 ticks and 22.61 energy. With the added spring the eye never gripped. All three animals lived through 15,960. The organ's sensory activity says nothing about whether the animal used the information well.

The renderer followed the same branch from tick 12,810 through 13,010. The three recordings have identical tip observations in the first 119 frames. All 82 frames from maturity onward match the independent numerical replay exactly for each of the three cell centers and the presence of the spring.

## How often is there room?

First observe untreated worlds for 3,000 ticks from 12,000. Among one-stem tips finishing by 12,600, 203 had an open path at maturity within nine units. These include new animals and repeated opportunities. By 15,000, 25 had detached, 84 had lost their owner and 94 remained. Only a fraction of potential chords address an observed loss.

Then restart each world three times. Each animal alive at 12,000 gets up to one purchase in the first 600 ticks. A tip can connect only to another cell directly linked to its root. Choose the nearest reachable neighbor with a clear path and check the same pair again after motion, collisions, births and reef correction. Charge the ordinary growth price per edge and unit length with the body's size multiplier. The material arms retain half the price as tissue divided between the two cells. A passive spring takes its rest length from the final separation. No lookup of tissue age, future loss, role or lineage influences the choice.

## Four independent 12× worlds

Each entry reads **ordinary growth / material alone / material plus spring**. Count all opening animals, including deaths and animals without an opportunity. Shed cells exclude the cells that expired and count only events after offers ended. Children are unique admissions conceived after the fork, with successful reproduction counted by tick 15,000. Pending seeds and surviving young have further opportunities beyond that time.

| Seed and rules | Opening | Alive at 15,000 | Cells shed | Children | Children that reproduced |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1330 · 158 | 1,595 | 729 / 717 / 723 | 1,465 / 1,440 / 1,412 | 1,129 / 1,135 / 1,110 | 330 / 331 / 337 |
| 1331 · 158 | 1,311 | 459 / 440 / 436 | 698 / 695 / 670 | 949 / 933 / 958 | 292 / 276 / 290 |
| 1332 · 159 | 1,775 | 651 / 649 / 660 | 1,271 / 1,298 / 1,313 | 1,250 / 1,310 / 1,305 | 317 / 362 / 366 |
| 1333 · 160 | 1,548 | 588 / 609 / 587 | 1,118 / 1,127 / 1,122 | 822 / 814 / 818 | 239 / 250 / 246 |

The same cell, root and neighbor qualified in the same animal on the same tick in all three arms for 35, 21, 44 and 25 cases. Four of these supported tips outlived the original root while their owners lived. No matched tip did so in either comparison. Only 62 supported tips remained at the end, against 62 and 59. A chord can preserve a branch, but these trials give little reason to expect that buying every possible chord consistently improves survival. Matching after other purchases can select different encounters. Each row shares one starting history.

## Changing one animal

In 1333, #4449's repulsor spent 737 ticks attached by that tip in the ordinary run, 499 with the charge alone and zero with a spring. No energy passed through those grips. #4449 died at 14,008 and 14,045 in the first two runs. The supported animal was still alive with 14 cells at 15,000.

In 1332, #4203 lost its fang with its root at 14,085 in ordinary growth and at 14,188 with the charge alone. Both animals lived to the end. Adding a spring to this individual alone led to death at 13,858. In the broader intervention the same supported fang outlived its root. A repeat matched all prior records. Of 334.70 prey energy, only 7.92 came after the root disappeared at tick 14,568. The retained fang took in prey energy on 25 of its next 374 updates, then separated at 14,942. Its impressive total would overstate the benefit of keeping it. Another supported eye on #2921 sensed on 841 ticks after losing its root.

## Reproduce

Use a fresh output path per arm set. The instruments require Chrome with WebGPU. Resume full saves from the indicated rules. None of the interventions enter a saved world.

```sh
node scripts/mature-tips.mjs tick-12000.ngz 3000 natural.json
node scripts/test-tip-support.mjs tick-12000.ngz 600 3000 trials
node scripts/support-outcomes.mjs trials
node scripts/test-tip-support.mjs tick-12800.ngz 129 3160 eye 4271
node scripts/record-basin.mjs --resume tick-12800.ngz --start 10 --tip support --mature 12929 --follow 4271 --camera follow --span 48 --ticks-per-frame 1 --fps 15 --seconds 13.4 --width 1024 --height 768 --out eye.mp4 --metadata eye.json
```

The site trials use 1333 tick 12,000 with 34 offer ticks for #4449 and 1332 tick 12,000 with 35 offer ticks for #4203. A specified ID restricts the intervention to that animal and the final offer tick. Use original, cost and support for the three film settings. The [earlier split experiments](BODY-SPLIT.md) added a free link immediately before an observed loss.
