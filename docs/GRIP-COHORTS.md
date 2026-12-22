# Who gets washed?

A cell can spend energy cleaning the cell it grips. The other animal can supply energy through open pores, spend its own energy washing back, or do neither. In **Field guide → See how cleaning works**, a chloroplast washes a mouth that starts feeding again. A [jet surrounded by violet dye](WASH-RECOVERY.md) remained too coated to fire. The real question is how often a useful encounter recurs.

## Find a wash in a large world

In **Abundance → Living grips**, choose **Washed** and then **Watch nearest wash**. The map uses the animal's center, including across a wrapped edge. The camera switches to the two animals on the active link. Pause before jumping to keep that tick visible. A cell can wash a partner even if the partner initiated the grip. The cleaner pays. The inspector lists the tracked partner first when it has a wash on record.

**Gripped** counts everyone attached to a living partner. **Sent** counts donors and **Washed** counts cleaners this tick. A creature sending on several links counts once. A creature doing both counts once in each group. The four numbers cover the marked 200 × 200 square. The text below gives the selected count across the whole world. Dim patches show other occupied areas. This measures current activity and can miss short events between displayed frames.

| Tick in 24× Archipelago 1341 | Alive | Gripped | Sent | Washed | Nearest cleaner and recipient from world center |
| ---: | ---: | ---: | ---: | ---: | --- |
| 6,000 | 2,946 | 911 | 204 | 12 | #8379 → #7599 |
| 9,000 | 4,436 | 1,429 | 334 | 23 | #12637 → #13488 |
| 12,000 | 6,318 | 2,071 | 437 | 52 | #17748 → #17351 |

The last jump found a neuron washing dye and mucus off a fang. Its activity rose from 98.8% to 99.8%. This says nothing about who gained from the next encounter. The counts in Chrome matched independent sets of living IDs from the saved worlds and transfer logs. Computing the map plus sparse marks from saved centers took 2.22–2.31 ms at the median and 3.25–3.52 ms at the 95th percentile in Node, across 100 rebuilds per snapshot after 20 warmups. This excludes drawing, camera motion and simulation work. The map requires living grips (rules 155 or newer) and builds only on demand.

## How often do offspring even meet a parent?

We watched every birth in three WebGPU Archipelagos with adaptive rhythms, rules 168 and three helpers. A meeting here requires a physical grip. The numbers omit births too close to the end to observe the next 600 ticks. Individuals that died earlier in that window still count.

| Scale and seed | Observed ticks | New offspring with full follow-up | Gripped a parent within 600 ticks | Later births awaiting follow-up |
| --- | --- | ---: | ---: | ---: |
| 12× 1338 | 18,001–30,000 | 8,628 | 397 (4.6%) | 424 |
| 12× 1339 | 18,001–30,000 | 4,367 | 499 (11.4%) | 268 |
| 24× 1341 | 601–6,000 | 3,144 | 481 (15.3%) | 630 |

The last world was still colonizing islands. Its population fell from 6,336 to 1,192 at tick 1,800 and rose to 2,946 by 6,000. At that point 911 individuals were attached, 12 were paying to clean, and 31 were receiving energy directly into a motor. Between 3,000 and 6,000 ticks the number of occupied 200 × 200 squares rose only from 453 to 459. Just 280 squares were occupied at both snapshots. They contained 1,142 animals at the start and 2,231 at the end. These are fixed bins of body centers with a partial row at the edge. The Abundance map uses overlapping windows. Differences between worlds cannot be attributed to scale alone.

## Does having one's own offspring on the other side matter?

We looked at each pair's first grip, including older offspring, and required 600 ticks of follow-up starting on the first held tick. We excluded pairs that had already gripped before the observation window. The following counts compare a birth parent with its offspring against a different older animal gripping a younger one with no recorded common ancestor within two generations. Pollen donors have a separate comparison in the report. A positive wash requires actual removal and expenditure. Each entry counts pairs with at least one action from older to younger.

| Seed | Matches | Energy on first tick | Wash on first tick | Energy in 600 ticks | Wash in 600 ticks |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1338 | 325 | 40 vs 50 | 11 vs 12 | 77 vs 93 | 22 vs 28 |
| 1339 | 262 | 27 vs 30 | 13 vs 10 | 52 vs 55 | 27 vs 23 |
| 1341 | 117 | 16 vs 18 | 4 vs 0 | 28 vs 32 | 4 vs 3 |

The wash comparison changes direction. In 1339, using **the same adult** with a different younger partner produced 4 washes for its offspring versus 12 for the others across 130 matches over 600 ticks. Restricting the primary comparison to one pair per birth-parent line left just 14 matches in that world. There is little evidence for a general preference for offspring. Long attachments, repeated encounters, related anatomy and proximity all affect these counts.

Matches require the same two recorded regions in order and the same 600-tick block at first grip. Each partner's birth time must be within 600 ticks of its counterpart and the larger inherited cell count can be at most twice the smaller. A chronological greedy match minimizes time and size differences and never reuses an individual across matches in that contrast. The separate exposure comparison also matches on observed duration, number of cell contacts and opportunity for both sides to clean through the end of that first block. Those can themselves change with washing. All comparisons condition on successful attachment. None measures which nearby animals were passed over.

## Across generations

A parent that once received a wash sometimes washed a child of its own. In 1339 that happened in 5 of 14 eligible first encounters after an earlier parental wash, compared with 6 of 173 after a parental grip without a recorded earlier wash. Two of the latter received a wash earlier in the same 600-tick block. Excluding ambiguous cases left only **one** family with siblings on both sides of this comparison. There was also only one such family in each other world. An inherited surface shared by siblings, a repeated local exposure, or a change in the set of available partners can all create apparent continuity. These observations cannot show whether being washed teaches an animal to wash.

## Repeat the observations

Use Node with Playwright Core and a hardware WebGPU browser. Use new paths for each world.

```sh
node --test node-harness/tests/{claspHistory,gripCohort}.test.mjs
for seed in 1338 1339 1341
do
  scale=12 start=18000 end=30000
  if [ "$seed" = 1341 ]; then scale=24 start=600 end=6000; fi
  d=artifacts/cohort-$seed
  mkdir -p "$d"
  node scripts/clasp-evolution.mjs "$d/start" "$scale" "$seed" "$start" 3000 --rules=168 --history > "$d/start.log"
  save="$d/start/tick-$start.ngz"
  node scripts/continue-clasp-history.mjs "$d/start.log" "$save" "$d/next" "$end" 3000
  node scripts/grip-cohort.mjs "$start" "$end" "$d/next" --open="$save"
done
node scripts/grip-cohort.mjs --check 24000 30000 artifacts/cohort-1338/next artifacts/cohort-1339/next
```

Use `--json` for matched IDs, directions, sibling checks, repeated payments, birth routes and transfer digests. History receipts cover the opening and closing saves and the exact log prefix through each save. The three original runs predate event digests. All their transfer streams were checked against pair totals, directions, first and last wash times and distinct wash tick counts. Those aggregates cannot verify a change of cell ID at identical cost. New continuations include the digest of the uncompressed event stream in each logged block. The reader checks this separately and reports coverage. A fresh 600-tick continuation from 18,000 in 1339 reproduced all 54,441 transfers and 3,982 washing payments byte for byte. The new save also retained ownership of 117 drifting fragments at that boundary.
