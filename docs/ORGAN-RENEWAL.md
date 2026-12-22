# A chloroplast held the arm together

[Watch the two replays of #2074](chloroplast-2074.html) in a browser. **New weapons** jumps to the first new tissue after the earlier split. Gold marks the one cell whose working strength differed.

In a new world choose **Find an organism → Body plan → Cells exceeding the body’s renewal limit**. The finder requires measured work above what the whole-body setting could have paid for by that age. It can take several thousand ticks to see the first match. On a multicellular match, use **If one cell expired → Beyond base** to cycle the sites. **Strongest** and **Weakest** compare inherited settings. **Mark in water** shows which neighbors would be shed right now. A one-cell match opens **Cell renewal** instead.

![Archipelago 1338 at tick 9,000. The gold-ringed chloroplast in #2074 has already outlasted the greatest renewal its body setting could provide. Eight cells depend on it in this pose.](images/renewal-2074.jpg)

## What changed in rules 167

The body sets a base strength between zero and one. Each organ inherits a signed adjustment between −1 and 1. Halfway along the range a site can use any strength. Near either end the change is smaller. The expression is `base + min(base, 1 − base) × adjustment`. A cell at full renewal still accumulates at least a third of a tick of wear per step. Age advances normally. The old local energy, reclaimable material and maintenance costs still apply. A site can have a high setting yet never spend anything.

All founders start with zero adjustments. Direct offspring and fertilized seeds use a separate mutation stream. At ordinary Archipelago settings each organ has about a 2.67% chance of a change attempt per birth. A signed uniform adjustment has width ±0.48 in 90% of attempts and ±2 otherwise, clipped at the endpoints. The value follows copied organ tracts in either parental direction. New outgrowths copy the supporting cell, and their mirrored partners start with the same adjustment. A new site without a recipe starts neutral. No organ has a predetermined advantage. The adjustment carries no information about future loss or spring topology. Existing worlds use their original rules.

## Why let upkeep vary by organ?

In four 12× worlds under rules 165, 183 organisms at tick 15,000 had a cell near expiry whose loss would disconnect at least two others and an equal-age comparison cell. We replayed 3,000 ticks in three ways. We shifted up to 0.2 strength from the comparison cell to the joint, reversed that shift, or left both alone. The shift ended on the first loss. All eligible bodies in one world received the same intervention. The sum of strengths was fixed, while actual payments could differ.

| Opening cohort | Ordinary | Toward the joint | Away from the joint |
| --- | ---: | ---: | ---: |
| Ticks with every original at-risk cell still attached after the step | 130,903 | 145,623 | 121,052 |
| Pushes by those cells | 19,934 | 23,303 | 18,713 |
| Animals alive at 18,000 | 49 | 42 | 51 |
| Distinct children conceived and admitted during the trial | 88 | 83 | 84 |
| Of those, reproduced by the end | 29 | 23 | 26 |
| Opening animals with such a reproducing child | 26 | 19 | 24 |

Giving the joint more upkeep kept the complete set attached longer in 144 animals, less long in 22, and made no difference in 17 compared with ordinary upkeep. Individual shifts are correlated within each world. Only 28 animals pushed more water with the affected limbs, 13 pushed less and 142 tied. Seed 1337 supplied 480 of the 519 extra energy taken in by those limbs. Children have unequal time to reproduce. Results for #3252 in the [isolated trial](MAINTENANCE-CHOICES.md) differ from the simultaneous trial because neighboring animals also changed.

## What arose in two new 12× worlds

We saved every 3,000 ticks through 18,000 with adaptive rhythms, parallel water and WebGPU. The analysis joins each germline site to its actual supplier. It separates frozen pollen, newly created positions and unknown ancestry. Postnatal outgrowths are outside this germline count.

| Measure | 1338 | 1339 |
| --- | ---: | ---: |
| Admitted offspring | 7,052 | 3,996 |
| Seen alive in at least one save | 5,263 | 2,830 |
| Of those, carrying at least one nonzero adjustment | 3,626 | 2,218 |
| Pollen-supplied sites matching a nonzero parental value | 810 | 536 |
| Sites with measured renewal above the base ceiling | 717 | 753 |
| Sites observed working in the supplier before transfer and later in its offspring | 46 | 38 |
| Living animals at the end | 2,104 | 1,079 |
| Living animals with at least one site past the maximum base lifetime at the end | 9 | 5 |

In 1338, #1741 released pollen at 2,475. A seed formed at 2,597 and sprouted as #1875 at 2,953. At swimmer site `locus/119/4`, #1746 supplied a neutral frame. The imported organ retained #1741’s +0.322888 adjustment. Expression rose from 34.2% to 45.2%. Replaying the separate mutation stream reproduced all 21,288 crossed positions with known prior values across both worlds.

Snapshot sampling misses short lives and cannot establish selection. Among carriers with another save 3,000 ticks after first observation, 1,233 of 2,482 were still alive in 1338 and 684 of 1,582 in 1339. Neutral animals in the same windows survived in 724 of 1,406 and 223 of 522 cases. These animals differ in age, anatomy, ancestry and habitat.

## What one changed organ did

In 1338 we restarted before any work by each focal cell, once with the inherited setting and once with just that cell using the body base. All other cells still expressed their own settings, including later offspring. Both unmodified continuations reproduced the independently saved world through the complete measurement window.

* **A mouth on #1688, ticks 3,000–9,000.** Higher renewal added 0.210 food energy over 130 contact ticks. Both runs lost the mouth at 6,771 when it became disconnected. The body spent 27.311 versus 26.365 on renewal across all cells. Death came at 8,589 versus 8,676. Each run admitted two children in the window and one of those children reproduced.
* **Chloroplast 3 on #2074, ticks 6,000–12,000.** Extra strength kept this cell until 9,248 instead of 8,990. Its own gross light income was 1,178.70 versus 1,072.96 and renewal cost 3.42 versus 1.48. Capacity limits can discard light. At 9,044 a thorn grew on the intact arm. In the other world a fang appeared elsewhere. The same subsequent split at 9,262 left six versus eight cells. Both animals finished with two. Ten versus seven new conceptions reached admission, and two of each group had offspring by 12,000. Another child in each replay came from a pre-existing seed.

The first comparison shows why longer cell life need not improve intake. The second shows how one aging cell can change the locations available to the same growth program. Different encounters and the time left to reproduce prevent a general fitness conclusion.

## Reproduction and checks

Use separate output directories and retain the ordinary saves. Commands below run from the repository root. Change SEED and DIR for each world.

```sh
node scripts/clasp-evolution.mjs DIR 12 SEED 18000 3000 --rules=167 --history > history.log
node scripts/renewal-bias.mjs --check-seeds DIR/tick-*.ngz
node scripts/renewal-site.mjs DIR/tick-6000.ngz DIR/tick-12000.ngz 2074 locus/491/2 6000 inherited joint-inherited.json --record
node scripts/renewal-site.mjs DIR/tick-6000.ngz DIR/tick-12000.ngz 2074 locus/491/2 6000 base joint-base.json --record
node scripts/organ-replay.mjs . comparison.html
```

The last three commands use seed 1338. The displayed extract includes every tick from 8,840 through 9,350. It follows a surviving emitter, retaining positions relative to that cell to 0.01 units. Events and connections are recorded. The drawings omit surrounding organisms. An independent 12-frame viewer recording of 9,000–9,900 continued to the same full checkpoint at 12,000, digest `b0e83ec338a4d5e79f4392ec65c38744f054135b5fa103f2b2472aeda47a01d7`.

For the four-world comparison use `scripts/renewal-choices.mjs` on rules 165 seeds 1336–39, then `node scripts/renewalCohort.mjs 1000 DIR1 DIR2 DIR3 DIR4`. Worlds 1337–39 matched the raw saved reference. In 1336 an older first-meal reporting field differed. Resaving the reference with the corrected reader, advancing without the observer and replaying with it all gave digest `b77c096fe1d244f1c9ec38cd9806e24b8b59deb882483a047e97489d97328aad`.

In two reversed-order parallel Chrome runs, rules 166 seed 1338 reached identical complete saves at tick 12,240 with both builds. After 60 warmup ticks the 180-tick means were 77.64 vs 78.02 ms and 71.85 vs 72.31 ms for old vs new. On rules 167 after 80 warmup ticks at 15,000, 240 steps took 36.68 ms each in 1339 (10,461 cells, 41.38 ms p95) and 80.68 ms each in 1338 (19,522 cells, 86.50 ms p95). Both used three workers. Other Chrome experiments were active. These timings exclude rendering and cannot isolate the cost of gene expression.
