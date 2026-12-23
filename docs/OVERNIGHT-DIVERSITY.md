# What survived to generation 197?

In a 4× Tidelands checkpoint at tick 524,628, **2,402 of 3,903 animals inherited three cells including at least two chloroplasts**. A total of 3,013 inherited exactly three cells, the smallest viable plan. Another way a body can look small is losing tissue. Here 396 animals were down to one or two living cells. The plans themselves had converged.

The checkpoint used Adaptive rhythms, regional climate, rules 187, normal sunlight and food, 65% current and 75% mutation. The six regions differed, but a majority in each had minimum-size plans. The census measures current residence. Neighbors and siblings need not be independent observations.

| Region | Living | Three-cell plan | Three with ≥2 chloroplasts | Intact spinal plan |
| --- | ---: | ---: | ---: | ---: |
| Open channel 1 | 649 | 520 | 429 | 0 |
| Sheltered bay 2 | 1,057 | 711 | 509 | 2 |
| Deep basin 3 | 394 | 245 | 164 | 0 |
| Deep basin 4 | 172 | 148 | 75 | 11 |
| Open channel 5 | 925 | 779 | 671 | 0 |
| Open channel 6 | 706 | 610 | 554 | 17 |

## Surviving and reproducing

Over ticks 522,825 to 524,625, light accounted for 86.44% of recorded gross gains, eating 13.39% and predation 0.17%. This includes gains by animals that died during the interval. These three counters omit transfers such as gifts through grips.

In an unchanged WebGPU continuation, we followed 777 births from the first 900 ticks through age 1,800 or death. Of these, 556 inherited three cells. The table pools direct births and germinations. A recorded child counts either parent's contribution during life. Dormant seeds and children admitted after a parent's death can change long-term success.

| Inherited chloroplasts in a three-cell plan | Newborns | Alive at 1,800 | Recorded at least one child |
| --- | ---: | ---: | ---: |
| 0 or 1 | 141 | 62 (44.0%) | 14 (9.9%) |
| 2 or 3 | 415 | 279 (67.2%) | 47 (11.3%) |

The early survival difference was larger than the difference in early reproduction. Region, parent, age of the colony and other tissues can all matter. Even among direct births alone, 37 of 99 in the first group survived and 189 of 291 in the second did.

Over the entire 2,700 ticks, 19,416 direct three-cell embryos from three-cell plans reached the placement check. Of those, 1,675 found at least one opening and 1,050 were placed. Among 1,163 four-cell embryos from three-cell plans, 75 found an opening and 39 were placed. The counts include failed broods and repeated attempts by the same adult. Each embryo counts once even when tested at several positions. Local nutrient payment and material costs can still prevent birth at an open position.

We could isolate a single extra terminal cell and link in 548 four-cell embryos. Of 511 that never fit, **20** would have fit somewhere tried if we omitted just that tip, leaving every retained cell at the same coordinates. This extra query reserved no space and spent nothing. It measures a geometric penalty at those positions. It cannot tell us if a smaller embryo would have paid for the site.

Only 14 direct three-to-four births occurred in the follow-up window. Thirteen received 117 energy, 29.25% of four-cell capacity versus 39% of three-cell capacity. Six survived to 1,800 and one had a child. Keep the grant unchanged pending better evidence. See [the earlier crowded-bay study](BODY-DIVERSITY.md) for the risks of tying grants to child size.

## A path back from a reduced body

3,862 plans carried segment markers but had fewer than three centers. Only 30 had a complete axis of at least three consecutive centers, starting at section one and connected by spinal joints. The old branch mutation preserves preexisting patterns, so even a remnant prevented it from starting a new axis. Duplicating a middle section already required an intact run of three. Losing the last marker could still reopen the original branch route.

With rules 189, a mutation that tries to move a section boundary and finds no usable neighbor can extend one or two surviving centers along an unbranched physical chain. Two surviving centers preserve their relative order. A single center allows either orientation. The edit retains cell positions, tissue types, control identities, group relationships between centers and spring materials. It leaves existing paired limbs, repeating limb rows, radial plans, branches and cycles alone. The usual muscle development, room tests, costs and later mutations still apply. No cell is added by this edit. A joint without bending resistance can remain passive. When the same loci form a spine in a direct child, birth history reports it.

### What mutation alone could build

From the original world, 2,065 organisms had three-cell, two-link plans with one or two centers. In two runs each contributed one child for each of 24 generations. The same random seed was supplied per slot and generation in each run. The constructor and structural checks ran. No one had to find space, feed, mate or survive. All 99,120 transmissions passed viability. Rules 188 change founder placement only.

| Outcome over 24 generations | Saved rules | Rules 189 |
| --- | ---: | ---: |
| Ever had a complete axis | 0 | 602 |
| Ever reached four or more centers on a complete axis | 0 | 185 |
| Ever had a complete axis with an attached left and right limb at the same section | 0 | 81 |
| Still had a complete axis at generation 24 | 0 | 504 |

A preliminary 256-line sample produced 63, 17, 8 and 49 respectively under rules 189. The larger run uses the entire eligible population and a different mapping of random seeds to lines. These are developmental opportunities. The study imposes equal reproduction, so it cannot establish an advantage in the wild.

### What happened under competition

Both WebGPU trials started at the saved tick. The experimental page enabled the new mutation in memory. The original file and its rules were unchanged. Each trial ran 2,700 ticks with the ordinary simulation and three helpers. The paths diverge as soon as an edit changes a draw or an interaction.

| At tick 527,328 | Saved rules | New mutation enabled |
| --- | ---: | ---: |
| Living | 3,513 | 3,516 |
| Three-cell plans | 2,713 (77.2%) | 2,727 (77.6%) |
| Three-cell plans with ≥2 chloroplasts | 2,200 (62.6%) | 2,210 (62.9%) |
| Complete spinal plans | 33 | 47 |
| Living animals with at least one spinal muscle | 25 | 33 |
| Direct births with a new complete spine from one or two centers | 0 | 16 |
| Births including germinations | 2,229 | 2,184 |
| Removals for physics instability | 0 | 0 |

In the experimental continuation, 16 direct offspring of reduced parents had a complete axis. Twelve used a muscle above the viewer's effort threshold. Fourteen still inherited just three cells. One passed a working axis to a direct child. The follow-up through this route only counts direct births with an unbroken series of complete spinal plans. Offspring born late had little time to reproduce.

The first question for longer runs is whether animals using extra tissue can invade a crowded patch and sustain descendants through a resource cycle. Compare birth, survival and descendants at equal ages in the same habitat. Track energy by source, tissue geometry and local competition. Keep the possibility that a compact form wins. This short comparison establishes no lasting increase in ecological diversity.

## Repeat locally

Use a compressed R187 or R188 adaptive checkpoint. The census and constructor test run offline. Run the other three commands one at a time with hardware WebGPU, Chrome and playwright-core. Use a fresh filename for each report.

```sh
node node-harness/ecosystemCensus.mjs "$SAVE" > census.json
node scripts/neutral-spines.mjs "$SAVE" 24 10000 > plans.json
node scripts/audit-size-selection.mjs "$SAVE" births.json 900 1800
node scripts/audit-spine-recruitment.mjs "$SAVE" control 2700 > control.jsonl
node scripts/audit-spine-recruitment.mjs "$SAVE" recruit 2700 > recruit.jsonl
```
