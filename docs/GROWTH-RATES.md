# When does a faster growth instruction actually matter?

![Three living generations at tick 6,000 and four later siblings at tick 12,000](images/growth-family.png)

In **Organism → Development → Growth sites**, track a site to see the cells it built and its chance per funded attempt at the animal's current age. When a parent is still alive, the button shows that parent's multiplier and how much the child's differs. Select it to follow the same instruction on the parent. Pollen can supply the whole growth program, even when the other parent also carries a copy of the instruction. Missing or ambiguous matches have no comparison.

In this 12× Archipelago, #1930, #2028 and #2320 each began with seven cells. The multiplier at their shared site fell twice, from 1 to 0.933 to 0.875. Yet the youngest had the most cells when sampled. Four later siblings inherited the exact same multiplier from #2028 and grew different tissue. The plates use actual cell positions, radii and joints at the indicated ticks. Colors identify tissue, and rings identify surviving cells built by this site.

## What changed in rules 163

A surviving growth instruction can now change its own multiplier at birth independently of the age schedule. Growth still works through the existing interpreter. When a site gets a turn and meets the energy threshold, its chance is the age-specific base times the multiplier, capped at one. A successful roll only proposes a build. The body still has to fit and pay for it. New and duplicated sites keep their initial factors for their first generation. An inherited site may mutate even if it never grew anything.

At 80% mutation, each eligible site has a 9.6% chance to multiply its rate by `4 ** (0.2 * (u - v))` with independent uniform draws. Exchanging the draws gives the reciprocal step. The log change is centered at zero away from the existing bounds of 0.1× and 4×. Clipping near a bound introduces inward drift. The arithmetic mean rises slightly at 1×. A dedicated birth stream leaves all other draws alone. Fertilized embryos mutate once, at conception. Old saves retain their rules and older recordings omit the rate detail.

## Three matched expression trials

Before enabling heritable changes we forked each 12× world for 3,000 ticks. One reachable site per eligible resident was chosen by a fixed rank of seed, individual and address. Halts and missing or ambiguous addresses were excluded. Animals that never reached the site stayed in the denominator. Only the selected resident's current growth roll changed. Its DNA, all other sites and any copies passed to children were left intact. A whole cohort changed at once, so neighbors could affect each other.

| World and interval | Residents enrolled | Mature cells retained, half / original / double | Parents with a reproducing child, half / original / double |
| --- | ---: | ---: | ---: |
| 1333 · R160 · 45,000–48,000 | 821 | 386 / 654 / 988 | 115 / 111 / 100 |
| 1336 · R162 · 9,000–12,000 | 920 | 330 / 561 / 881 | 187 / 179 / 195 |
| 1337 · R162 · 9,000–12,000 | 861 | 384 / 672 / 996 | 167 / 186 / 152 |

Cells count only new, mature tissue from the selected site still present at the endpoint. Reproduction requires a new contribution after the fork, followed by an admitted offspring that itself produced admitted young. The contribution clock is birth, seed formation or pollen release as appropriate. Both parents can count. Each untreated endpoint matched the uncompressed reference checkpoint byte for byte. The opening roster matched across all three arms in each world. More mature tissue appeared in every faster arm. The reproduction counts moved in both directions. These are short, interdependent observations.

## Did a natural mutation change a decision?

Two new R163 worlds ran with adaptive rhythms, hardware WebGPU and three workers. We observed every new admission from tick 3,000 through 9,000, retaining the program of each observed supplier even after death. At each funded attempt we compared the **same random draw** with the current chance and the chance using the supplier's multiplier. This holds the child's own age, energy, stage and other traits fixed. Both runs reproduced their original final checkpoint exactly.

| 12× Archipelago | 1336 | 1337 |
| --- | ---: | ---: |
| New admissions | 2,052 | 1,934 |
| Supplier unavailable | 0 | 1 |
| Inherited site matches | 1,777 | 1,620 |
| Multiplier changed | 161 | 168 |
| Changed site had a funded attempt | 85 | 105 |
| Funded attempts at changed sites | 47,754 | 38,097 |
| Sites with at least one different decision | 5 | 9 |
| First difference enabled a proposal | 5 | 7 |
| That proposal bought material | 4 | 6 |
| That proposal failed placement | 1 | 1 |
| First difference prevented a proposal | 0 | 2 |

Each first divergence is specific to changing one multiplier. Later decisions may have faced a different body or environment in an alternate world. We cannot tell from the roll alone whether a prevented proposal would have fit, or whether buying a cell benefited the animal.

## An unchanged outcome and a delayed seed

![A dormant embryo inherits the faster rate and later builds three pairs of cells](images/seed-carrier.png)

The offspring #2179 had a 21.55% higher multiplier than #1807. Replaying it at its parent's multiplier from birth through tick 9,000 changed none of 278 funded decisions. All five payments, all 91 recorded poses and both observed offspring matched. The endpoint of the ordinary replay matched the original save. Comparing their different bodies alone would have been misleading.

The embryo that later became #5328 already existed at tick 6,000. It was still dormant at 9,000 and 12,000. It sprouted on attempt 388, after both parents were gone. It kept the faster multiplier and built three mirrored pairs. Its own direct child kept the seven-cell frame but had no growth instruction. The treatment ended at tick 9,000, so the later germination is an observation of the original world only.

## Was the new rate used again?

We also compared six saves per world, from tick 3,000 through tick 18,000. Each row below counts instructions on sampled offspring. One animal can carry several instructions. The program donor can be known from a preserved gamete. A transmission requires a unique match on that parent's plan.

| Observation | 1336 | 1337 |
| --- | ---: | ---: |
| Same address inherited | 5,607 | 4,281 |
| Faster / slower | 275 / 280 | 221 / 220 |
| Changed rate passed unchanged to another sampled generation | 243 | 180 |
| Both generations paid for growth at this rate | 70 | 61 |
| Of those, first payment seen before transmission | 33 | 24 |

The R162 comparisons found zero changes at 10,912 inherited addresses. In R163, 758 of 2,646 inherited addresses checked in fertilized offspring also appeared in the other parent with a different rate. Reconstructing the mutation draw from pollen release reproduced all 2,646 values. The sampled animals share relatives, neighbors, hazards and resources. These counts demonstrate transmission and use. They cannot establish a reproductive advantage.

## Two siblings, two different decisions

In seed 1337, parent #2161 supplied a multiplier of 0.88039 at site-1198-0. For each sibling I restored the saved world and substituted the parental rate only when that animal used that instruction. Its inherited program and its descendants' genes were left intact. The ordinary replays matched the saved endpoints at ticks 6,000 and 9,000.

- #2306 inherited 0.81753. The lower probability passed over a proposal at tick 5,401. At 5,861 a thorn grew. The parental rate bought an eye, a mouth and a neuron at 5,401 instead.
- #2576 inherited 1.0875. At ticks 7,140 and 7,547 it paid for five new cells in total. It produced two children and died at 7,792. With the parental rate it stayed at seven cells, produced two children and was still alive at tick 9,000.

These siblings were chosen because the multiplier crossed a decision boundary. A changed build also changes future encounters. Neither outcome estimates an average effect of changing the rate.

## Reproduce the trials

Use a new output directory for each world and an installation with Chrome and WebGPU. The controls take actual world saves. Keep the mutation control constant for checking pollen draws. The census samples living bodies and pollen records every 3,000 ticks. It misses some short-lived offspring and is distinct from the continuous roll study.

```sh
node scripts/clasp-evolution.mjs a 12 1337 18000 3000 --rules=163 > a.log
node scripts/site-census.mjs --check-pollen --examples a/tick-*.ngz > census.json
node scripts/growth-rolls.mjs a/tick-3000.ngz 9000 a/tick-9000.ngz rolls.json
node scripts/build-review.mjs --webgpu --out growth.ngv a/tick-6000.ngz a/tick-9000.ngz
node scripts/clasp-evolution.mjs b 12 1337 12000 3000 --rules=162 > b.log
node scripts/site-replay.mjs b/tick-9000.ngz 3000 ordinary ordinary.json b/tick-12000.ngz
node scripts/site-replay.mjs b/tick-9000.ngz 3000 half half.json
node scripts/site-replay.mjs b/tick-9000.ngz 3000 double double.json
node scripts/summarize-sites.mjs ordinary.json half.json double.json --examples > summary.json
```
