# Who benefits when a jet washes a chloroplast?

![Ten washes by a jet cleared dye from a neighbor’s chloroplast. The white arc is on the small cell at the center of the grip.](images/jet-wash.jpg)

In **Ecosystem → Watch cleaning**, pause and select either animal. Open **Organism → Living grips**. The white arc on the washed cell and the bars in the inspector show how much of its activity was available immediately after the last wash. An active chloroplast still needs light. An active fang still has to hit something.

A cleaning patch is a property of the surface of a cell. A jet can have one even while its usual job is propulsion. During a living grip, the patch automatically spends local energy to strip a fraction of the dye, mucus, toxin and venom stuck to the cell it touches. It leaves inherited defenses and stored venom intact. Either side can do this, even if it has no neurons. Energy can also cross through pores. Those are two separate processes.

**Before wash** and **After wash** bracket just the removal of material. **At start** goes back to the first wash in an uninterrupted series on the same physical cells. The cost below the bars covers the whole series and names the payer. A skipped tick, a different cell, or starting observation partway through a grip starts a fresh count. Changes in supply, wear and fresh dye between strokes can affect the reading. Older recordings without these measurements omit the bars.

## A neighbor got the extra light

In a new 12× Archipelago, seed 1332, we watched ticks 6,001 to 6,500. We saw 853 pairs without a grip at load make physical cell contact, including animals born during observation. Of 277 pairs that attached, 13 cleaned during their first observed attachment. No eligible wash brought a completely inactive cell back above zero. We took the largest immediate gain as planned. This is an unusually effective example.

At tick 6,208, jet 9 on #2722 washed chloroplast 5 on #2822. The first wash took activity from 75.52% to 78.60%. The tenth took it from 99.52% to 100%. All three replays below had ten ticks of attachment, no energy crossing the grip and no births by either adult. Light is gross energy harvested by that one cell in the 79 ticks after the first wash. Physical work on the opening tick had already happened.

| Change from the same save at 6,207 | Cost to #2722 | Light for cell 5 | #2722 energy at 6,287 | #2822 energy at 6,287 |
| --- | ---: | ---: | ---: | ---: |
| Ordinary cleaning | 0.4971 | 20.2921 | 862.720 | 866.258 |
| Pay for the wash, leave the dye on | 0.5671 | 15.7935 | 862.662 | 861.760 |
| Neither animal washes the other | 0 | 15.7935 | 863.213 | 861.758 |

The recipient gained about 4.5 energy. The cleaner finished about 0.49 below its no-wash replay. The ineffective patch kept encountering dye and paid more under the same charging rule. A direct benefit to the recipient does not by itself establish mutual benefit.

## Does it matter when secretion is strongest?

We changed the output of one physical patch in **experimental replays only**. One response multiplied output by the fraction of bound dye on the other surface, clipped to 0–1. A second used the remaining fraction. We also ran a fixed strength for each, chosen by expenditure alone. The site used the same rule on every partner. Attachment and pore matching happened first. Neither identity nor future injury entered the response.

For [the fang that bit its cleaner](WASHED-FANG.md) in 1330 we fitted expenditure only through tick 12,065, before the first bite. Each constant matched the corresponding variable expense within 0.000001 energy.

| Output of #4059’s patch | Cost up to first bite | Energy withdrawn by first bite | First bite with fitted constant |
| --- | ---: | ---: | ---: |
| Original | 0.384690 | 10.5978 | — |
| More on a bare surface | 0.236448 | 9.5280 | 9.5169 |
| More on a dyed surface | 0.153308 | 8.9020 | 8.9105 |

Simply washing less explained almost all the difference here. Neither timing comparison changed the first bite by as much as 0.2%. Later bites followed further payments outside the fitting window. In 1331, changing the wash also changed later opportunities. For one direction #4312 paid 0.1803 with a dye response and 0.2042 with a constant fitted from the original contacts. Treat that comparison as unmatched.

In 1332 we adjusted the constants in additional whole-world replays to get both costs within 0.000001 of their targets. At a cost of 0.494693 the chloroplast harvested 20.2381 with the bare-surface response and 20.2422 with constant strength. At a cost of 0.101707 it harvested 16.7093 with the dyed-surface response and 16.7079 with constant strength. Both comparisons involved the same two cells throughout. A patch encountering several different neighbors could face a different tradeoff.

## What happened over 6,000 ticks?

These are separate whole-world continuations of the earlier encounters. Each intact run repeated exactly on the recorded measures. We count each child admitted during observation once across both adults, including pollen contributions. Reproduction means that child itself had at least one offspring admitted by the end. A plus sign means the adult survived to the observation limit.

| World and treatment | First adult alive, ticks | Second adult alive, ticks | Children admitted | Children that reproduced |
| --- | ---: | ---: | ---: | ---: |
| 1330, #4059 and #3675, intact | 4,249 | 4,133 | 4 | 0 |
| #4059 pays but fails to clean #3675 | 4,249 | 6,000+ | 9 | 3 |
| Neither washes the other | 4,249 | 5,634 | 2 | 1 |
| 1331, #4231 and #4312, intact | 6,000+ | 5,618 | 4 | 3 |
| #4231 pays but fails to clean #4312 | 6,000+ | 2,361 | 5 | 5 |
| #4312 pays but fails to clean #4231 | 6,000+ | 2,966 | 4 | 3 |
| Neither washes the other | 6,000+ | 5,618 | 4 | 3 |

In 1330 the earlier shared child #4596 reproduced in none of the three continuations. The table excludes earlier living children, including #4847 whose descendants we could not follow across treatments. Neither of the two earlier embryos germinated. Pollen already drifting at entry could still fertilize a seed later.

In 1331 both chloroplasts harvested extra light in the short replay. Removing both washes changed time attached from 157 to 938 ticks, but adult survival and the number of reproducing children were the same. Different children were born. [An intervention elsewhere](FAMILY-CONTACTS.md) can also change who reproduces. These few families cannot show whether cleaning is favored over generations.

## Repeat the observations

Use fresh output directories and Chrome with WebGPU. The full-world runs below include the original springs, water, neural controls and remote populations. The samples from 1330 and 1331 use rules 158 and the [named wash procedure](WASHED-FANG.md#repeating-a-particular-wash).

```sh
node scripts/clasp-evolution.mjs artifacts/islands1332 12 1332 18000 3000 --rules=159
node scripts/grip-exposure.mjs artifacts/islands1332/tick-6000.ngz 500 artifacts/jet
node scripts/grip-function.mjs artifacts/jet 80 80 artifacts/jet-work inert-all unclean
node scripts/wash-response.mjs artifacts/jet 80 artifacts/jet-fit --through 6217 --match-realized --refine 12
node scripts/record-basin.mjs --resume artifacts/jet/before.ngz --camera follow --follow 2722 --partner 2822 --span 46 --ticks-per-frame 1 --fps 6 --seconds 6 --width 1152 --height 864 --metadata artifacts/jet.json --out artifacts/jet.mp4
node scripts/wash-response.mjs artifacts/fang 95 artifacts/before-bite --through 12065 --match-realized
node scripts/grip-function.mjs artifacts/fang 6000 500 artifacts/fang-family inert-all unclean
node scripts/grip-function.mjs artifacts/light 6000 500 artifacts/light-family inert-all unclean
```

Reverse the two cell arguments in the 1331 capture for the opposite ineffective wash. The fitting script repeats the intact trial and checks the opening cells, local and body charges and actual material removed. By default it fits the predicted cost over the intact contacts. With `--match-realized` it aims for what the responding patch actually spent. With `--refine N` it replays up to N additional constant strengths. Read the cost residuals and trial history in `fit.json` before comparing outcomes. Changes in contact can make an exact match impossible.
