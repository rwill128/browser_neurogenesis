# Arm patterns in Tidelands

Checkpoint 463 introduces rules 182 for fresh worlds. Existing checkpoints continue under their own rules. The Ecosystem finder works on older recordings that include arm addresses and weapon state.

## What to watch

Start a fresh 8× Tidelands world with seed 1321. Under **Ecosystem → Find an organism**, try **Repeated thorns** or **Matching arm tissues**. Early examples include #32 with a mouth and a thorn on each of eight arms, #583 with six chloroplasts and six thorns, and #336 with an eye and a thorn on each of three forks.

The finder looks at the live joints. A match needs at least two arms connected through the first two positions. Matching tissues requires an identical sequence from the hub outward. Repeated thorns can have different supporting tissue. A plus sign joins two prongs of a fork. The inspector separately counts how many inherited sites share instructions, even if some of those cells are now gone. Matching appearance alone cannot establish genetic linkage.

## What is inherited

The earlier generator distributed a fixed supply of individual organs over a repeating frame. If it drew one thorn, that thorn could appear at only one tip. A new frame chooses each position once, then copies its tissue to the corresponding position on every arm. The two tips of a fork use different positions. Repetition works for mirrored arms and rotations of order two through eight.

- About 78% of founders attempt a new frame. The rest draw from earlier loose patterns or irregular scaffolds. The 24-cell limit, placement checks and physical joints still apply. A founder can start with a single site released from an otherwise shared plan.
- Each new frame reserves one repeated row for chloroplasts or mouths. Tip draws include extra weapon choices, with equal chances of fang and thorn for the linked weapons. This makes a range of anatomical possibilities visible early. No rule monitors or maintains their frequency later. A repeated motor or intake row can occupy every slot where an eye might have gone. No eye or propulsion organ is guaranteed on these frames.
- The absolute frame address identifies the arm and position. The sign carries handedness. At each position, sites marked `organRepeat` share tissue identity, grip capability, sensory target, activation interval, weapon reach, angle, venom, thorn state and neural width. A mirror reverses the local weapon angle. Shared changes are drawn once per group. Each cell keeps its own control identity, response, reserve, coating, injuries and physical state.
- A mutation can release a site, rejoin a group or recruit a row from one individual site. An incoming pollen tract that changes one linked organ can separate it without rewriting its siblings. New arm copies and matching rows of buds can inherit linkage. Independent sprouts do not inherit an unrelated material address. Repeated joints favor a shared change in length or bend. Individual changes and losses remain possible.
- Inheritance reports coordinated changes using the same parental sites and organ identities. The historical cell-mix counter retains its previous meaning. A fang becoming a thorn can appear in the description without changing that counter.

## Evidence from ordinary runs

Chrome WebGPU with three helpers, adaptive rhythms and no interventions. The birth comparisons use the parent and child at admission, exclude pollen crosses and require the same organ locus and position in both generations. A released site can still look identical for a while.

At tick 4,049 in 4× Tidelands seed 502223776, #215 produced #242. All five middle repulsors became mouths. At tick 4,929, parent #201 had two repulsors at the end of each of four arms. In #271 the same prong of every fork became a fang while the other prong remained a repulsor. Across 24,000 ticks, 615 direct births could be compared with living parents. There were 82 coordinated changes of tissue, 22 decreases and six increases in the number of linked sites on retained rows. These counts measure changes, not adaptive advantage.

The stricter visual measure below requires matching tissue at every addressed position on the measured arms, a hub and two inner links on each, at least three hub radii of reach at the second cell, and at most 15% normalized RMS deviation from a common rotation or reflection. Other growth is outside the fit. The plate selects examples across arm counts, whereas the census includes the entire living population. Thorn counts require a common thorn position on all measured arms and do not require the pose threshold.

| Rules | Scale | Seed | Tick | Living | Matching tissues and pose | Repeated thorns |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 181 | 8× | 1321 | 0 | 704 | 0 | 26 |
| 182 | 8× | 1321 | 0 | 704 | 475 | 77 |
| 182 | 8× | 1321 | 600 | 403 | 252 | 46 |
| 182 | 8× | 1321 | 2,400 | 199 | 101 | 23 |
| 182 | 8× | 1321 | 6,000 | 258 | 73 | 13 |
| 182 | 4× | 1321 | 12,000 | 154 | 51 | 2 |
| 182 | 4× | 1321 | 24,000 | 159 | 26 | 0 |
| 182 | 4× | 502223776 | 12,000 | 114 | 19 | 0 |
| 182 | 4× | 502223776 | 24,000 | 284 | 16 | 0 |

At 6,000 ticks in 8×, 68 of 212 living descendants passed the strict test. By 24,000 ticks in both 4× runs, all survivors were descendants. Neither run still had a full repeated thorn row under this measure. The corresponding counts for at least one genetically linked row of any tissue were 42 and 128. A later study should distinguish competition among families from damage, loss of linkage, and one-sided changes to the inherited frame. A successful example at birth does not answer the persistence question.

## Cost and verification

In a short headless 8× comparison against checkpoint 462 on Apple Metal, with 100 warmup ticks followed by 240 measured ticks, mean living tissue rose from about 6,932 to 7,954 cells. Throughput fell from 68.7 to 65.1 ticks/s. The 95th percentile tick rose from 18.0 to 19.0 ms. Population and tissue exposure differ, so this is a workload comparison. A separate 4× run with 500-tick health checks completed 10,000 ticks with 278 births, 286 deaths, generation seven, and zero physics or unclassified removals.

World files saved at ticks 4,049, 4,929 and 13,000 reloaded and advanced in WebGPU. Both birth examples were also inspected through the browser file picker. The trial observer now separates loose food delivered by a filter web from direct mouth contacts, preventing a false energy mismatch in trials on these anatomies. Feeding physics is unchanged.

## Reproduce

Use Chrome with WebGPU and the repository's Playwright setup. The first command draws the two birth comparisons. The second records whole-population measurements and selected living poses. Repeat with seed 502223776, or use scale 8 and ticks 0,600,2400,6000. Change the rules to 181 to see older starts.

```sh
node scripts/study-symmetry.mjs --rules 182 --scale 4 --seed 502223776 --birth-pair --ticks 4049,4929 --out artifacts/arms463/family
node scripts/study-symmetry.mjs --rules 182 --scale 4 --seed 1321 --ticks 0,2400,6000,12000,24000 --out artifacts/arms463/live4
node scripts/bench-creature-workers.mjs --observe --rules 182 --scale 4 --seed 1321 --ticks 10000 --block 500
```
