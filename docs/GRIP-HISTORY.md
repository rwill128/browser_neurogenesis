# What survives a grip?

In Archipelago 1325, an animal and two of its children cleaned three different jets while energy flowed back through the same inherited swimmer cell. The jets started all three grips. Three grandchildren inherited that swimmer and made physical contact with it, yet none attached with it before dying.

## Following partners in a world

Start a new world and choose **Ecosystem → Watch grip**. Open **Organism → Living grips → Recent encounters**. After the animals separate, select the other ID to see its side if it is still alive. A dead partner remains in the record. The finder’s three **Lifetime** choices include separated creatures. They test gross transfers in each direction and whether a cleaner ever received energy from the animal it cleaned during the same encounter.

An encounter lasts while the same two individuals have at least one grip. Switching cells or gaining another grip does not restart it. A full tick apart does. Simultaneous partners count once toward time attached and separately toward encounters. The inspector shows the four latest encounters and keeps lifetime totals through the individual's last observation. Children begin with no observations. Loading a pre-156 world preserves the old rules and its existing information.

The bars separate energy received, energy sent and energy spent cleaning. Cleaning cost is twice the concentration removed times the cleaned cell's squared radius. It comes out of the cleaner's own reserves. Lifetime flow comparisons ignore cleaning costs. A cleaner can receive energy and still be a net donor. The finder allows cleaning and receipt at different ticks of the same encounter. The inheritance study below requires both on the **same tick**.

## Two independent 8× Archipelagos

Both runs used R155 with adaptive rhythms, WebGPU and three water helpers. Counts cover ticks 12,001–24,000, merging repeated meetings of the same two IDs within each world. Both directions can be on different cells or during different meetings.

| World | Pairs attached | Transferred | Both ways | Cleaned | Gross energy | Living at 24,000 | Max generation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1324 | 3,915 | 858 | 284 | 261 | 33,370 | 685 | 18 |
| 1325 | 658 | 391 | 99 | 71 | 8,730 | 463 | 20 |

At tick 12,000 I prioritized active pairs with both cleaning and receipt, then cleaning, then the most total transfer on still-active links. In 1325 only one of four conducting pairs qualified. Siblings #930 and #1003 stayed together another 111 ticks. A chloroplast on #930 cleaned a jet on #1003. Over the next 1,800 ticks #930 received 1.02 energy and sent 0.15 back. With cleaning disabled both siblings lived two ticks longer. Neither had a new child credited in any branch of this short trial.

## A seed that outlived both parents

In 1324 none of the 15 conducting pairs was cleaning. The largest transfer involved #1077 and #1320, both descended from #973. One shared seed was already present at tick 9,000, sprouting at 9,185 before the first grip at 9,283. The pair then held for 4,458 ticks. #1077 sent 206.95 energy and received 676.69.

At tick 12,703, #1320 used #1077's pollen to form their second shared seed. Its reserves fell from 1,799.87 to 1,011.69. In one tick the direction changed from #1320 sending 0.125 to receiving 1.065. The seed landed at 12,768. It sprouted as #2705 after both parents died. This child later reproduced twice.

The same pollen release at tick 12,662 occurred in three branches. Only the pair’s energy exchange was blocked in the two controls. Death is the first tick absent. The last two columns count all children admitted after each intervention through tick 21,000, then the subset with children of their own. Both seed and pollen parents get credit even after death. Each cell lists #1077 then #1320.

| Start | Exchange | Death ticks | Second joint seed | Children | Reproducing children |
| --- | --- | --- | --- | --- | --- |
| 9,000 | Open | 14,415 / 16,458 | 17,284 | 4 / 5 | 3 / 4 |
| 9,000 | Closed | 15,563 / 16,458 | Did not sprout | 1 / 3 | 1 / 3 |
| 12,000 | Open | 14,415 / 16,458 | 17,284 | 3 / 2 | 2 / 1 |
| 12,000 | Closed | 13,277 / 20,420 | 14,821 | 7 / 2 | 3 / 0 |

At the early start, the first shared seed accounts for one child on each side of every comparison. At the late start, counting only distinct children conceived after the intervention gives three with exchange and five without. The late control’s second joint seed sprouted sooner and died without offspring. Both late runs had two living grandchildren at 21,000. A live offspring counter missed all seven of #1077’s late-control children.

## Inheritance and the opportunity to meet

In 1324 over ticks 15,001–24,000, 22 individuals cleaned and received from the same partner on the same tick. Of 22 children admitted after their parent's first such observation, six carried an exact copy of the working sites at birth. Three of those gripped with the sites. None repeated both actions by tick 24,000. This comparison excludes novel growth positions and ambiguous inheritance. A child can inherit a developmental program that becomes visible later.

In 1325 over ticks 18,001–27,000, the collision solver registered 2,799 distinct pairs with disk contact. Excluding pairs already attached at load left 2,788. Of those, 536 attached and 29 showed cleaning plus receipt in at least one direction on the same tick. This denominator includes nonadhesive tissue and brief swept contacts. A hit can occur when a site is already busy.

Of the 22 subsequent children of 28 cleaners in that window, 13 inherited the exact working sites, 11 had disk contact there and four gripped with them. Five of 22 repeated on matching loci, two with all seven contact traits unchanged. Both exact matches came from one family. At birth the position, actual tissue type, grip anatomy, parent of origin and contact traits must agree for an exact match. The observer separately tests which sites actually did the work.

| Cleaner | Jet partner | First tick | Simultaneous ticks | Received | Cleaning cost |
| --- | --- | ---: | ---: | ---: | ---: |
| #2454 | #2345 | 19,695 | 7 | 0.382 | 0.013 |
| #2607 | #2760 | 22,306 | 24 | 1.547 | 0.203 |
| #2828 | #2146 | 22,484 | 50 | 22.933 | 0.230 |

The inherited swimmer is cell 9 at locus `locus/699/8`. Each jet is cell 1 at `locus/699/0`. The swimmer’s adhesion alone is too weak to initiate attachment. Even #2146, which has a different ancestral root and no recorded recent overlap with #2828, carries a jet from that same genetic origin. A different root does not establish unrelatedness. A fourth cleaner, #3038, inherited a weaker cleaning trait at this site and repeated the combination for 112 ticks.

### What happened when either service was blocked?

I restored a save before each pair's first grip. Each treatment changed only that pair. The entire world continued through tick 27,000. Each entry gives **ticks alive / children admitted / children that reproduced**. A plus sign denotes a survivor at the end. For #2607 this counts children after tick 22,290, excluding one older child. Shorter observation time makes later reproduction harder to observe.

| Subject | Start | Original | No transfer | No cleaning |
| --- | ---: | --- | --- | --- |
| #2454 | 19,680 | 4,462 / 6 / 5 | 2,829 / 1 / 0 | 3,707 / 1 / 1 |
| #2345 | 19,680 | 2,029 / 0 / 0 | 1,860 / 0 / 0 | 1,738 / 0 / 0 |
| #2607 | 22,290 | 4,710+ / 1 / 0 | 4,174 / 2 / 2 | 4,020 / 2 / 2 |
| #2760 | 22,290 | 4,536 / 2 / 1 | 4,090 / 2 / 2 | 4,710+ / 3 / 2 |
| #2828 | 22,290 | 3,448 / 2 / 0 | 2,286 / 3 / 0 | 2,169 / 3 / 0 |
| #2146 | 22,290 | 1,022 / 0 / 0 | 1,022 / 0 / 0 | 1,022 / 0 / 0 |

Both original partners lived longer in the first case. Neither intervention changed #2146’s survival or observed offspring. #2607 lived longer in the original but only its comparison branches had a subsequent child reproduce by the endpoint. These are selected cases from a single family. Small changes can alter later collisions, seed placement and encounters throughout the world. They show that the interaction can recur across generations. We cannot infer that it evolved for mutual benefit.

## Reproduce the comparisons

The following commands use separate Chrome sessions and fresh output directories. The evolution script retains R155 as its default to match the original experiments. Add `--rules=156` for new worlds with history. The cohort script accepts a **duration**, while the evolution script accepts an **end tick**. The seed column for a child distinguishes an existing embryo at the fork from one fertilized later. The original `kids` counter still measures only live credit. Use `admitted`, `children` and `reproducing` for follow-up. A seed missing at the end without a recorded sprout has unknown cause of loss.

```sh
node scripts/clasp-evolution.mjs run1324 8 1324 24000 3000 > run1324.jsonl
node scripts/clasp-evolution.mjs run1325 8 1325 24000 3000 > run1325.jsonl
node scripts/grip-pedigree.mjs run1324/tick-15000.ngz 9000 a.raw.json > a.json
node scripts/grip-pedigree.mjs run1325/tick-18000.ngz 9000 b.raw.json > b.json
node scripts/grip-pedigree.mjs --report b.raw.json > checked.json
node scripts/clasp-evolution.mjs parent 8 1325 19680 40000 run1325/tick-18000.ngz > parent.jsonl
node scripts/clasp-evolution.mjs children 8 1325 22290 40000 run1325/tick-21000.ngz > children.jsonl
for mode in normal closed unclean
do
  node scripts/clasp-cohort.mjs parent/tick-19680.ngz 7320 2454 2345 "$mode" > "parent-$mode.json"
  node scripts/clasp-cohort.mjs children/tick-22290.ngz 4710 2607 2760 "$mode" > "first-$mode.json"
  node scripts/clasp-cohort.mjs children/tick-22290.ngz 4710 2828 2146 "$mode" > "second-$mode.json"
done
for start in 9000 12000
do
  for mode in normal closed
  do
    node scripts/clasp-cohort.mjs "run1324/tick-$start.ngz" "$((21000-start))" 1077 1320 "$mode" > "pollen-$start-$mode.json"
  done
done
node scripts/record-basin.mjs --resume run1324/tick-12000.ngz --start 615 --camera follow --follow 1077 --partner 1320 --span 76 --ticks-per-frame 1 --fps 20 --seconds 11 --width 1200 --height 780 --metadata shared.json --out shared.mp4
```

Each of the 220 frames of the shared seed clip matched the original replay's grip records. The camera labels the most recent joint seed produced during filming while it remains present. All three family clips reproduced the simultaneous tick counts and energy receipts. The original three R155 family replays each ended with 511 living, 2,769 births and 2,962 deaths. These checks do not compare every hidden state.

## Compatibility and cost

New histories are sparse. Only actual grip links update them and neither behavior nor inheritance reads them. A selected organism or recording carries up to four encounters. Ordinary unselected snapshots carry one. The solver retains all concurrent partners to avoid restarting a fifth uninterrupted encounter. In a 4× tick-8,400 WebGPU save, all 275 histories matched through the background bridge and recording. The history array alone took 24,397 JSON bytes for the live roster versus 48,036 for the recording.

R155 and R156 agreed every 600 ticks through tick 8,400 of 4× seed 1322 on population, births, deaths, generation, body sizes, active grips, events, examples, pair totals, debris and maximum reserve error. Resuming 156 at 4,800 reproduced the next census and grip outputs. The experimental debris tracker starts empty on restore and cannot identify older pieces. An independent CPU mid-grip save test also compares full digests before and after 48 further steps.

A short 8× browser benchmark with WebGPU and three helpers measured 52.39 ticks/s, 60.07 frames/s and 18.55 ms p95 frame time from ticks 8–315. Run `node scripts/bench-viewer.mjs --steady --habitat archipelago --scale 8 --speed 4 --ticks 300 --parallel --port 8754` with the local launcher running. This startup sample cannot establish a sustained speedup. The test suite passed 3,091 tests with 31 skipped. The separate WebGPU run passed 41 with five skipped.
