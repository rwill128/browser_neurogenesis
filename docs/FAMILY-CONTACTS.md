# When two parents meet again

![A seven-cell offspring in the upper left and its parents in contact. A fang has pierced the cell that washed it.](images/gripping-parents.jpg)

In Archipelago 1330 the orange animal supplied pollen. The green one formed the seed at tick 10,732. Their child #4596 sprouted at 11,080. The parents had no grip at pollination. At least three later grips appear in their recent histories, ending at 11,870, 11,957 and 11,997. None of the three transferred energy or removed surface material.

After eight ticks apart, they attached again at 12,006. A green chloroplast began cleaning an orange fang. Their seven-cell child had already been alive for 926 ticks. At tick 12,068, pictured here, [the fang bit the very cell that washed it](WASHED-FANG.md). The inset shows their child elsewhere in the same world at the same instant and a different magnification.

In an intact 6,000-tick continuation from 12,005, the child lived another 3,022 ticks. It formed a seed with pollen from #2988. We saw no sprout from that seed before the cutoff. The two adults produced four more offspring with no new joint child. None of those four reproduced within this window. Earlier children of just one parent are outside that count. For example #4059 already had another child, #4847, with three recorded offspring by tick 15,000.

## Find a family

In **Ecosystem → Find an organism → Living grips**, try the following searches.

- **Gripping a co-parent** finds adults currently attached to the other parent of a living child. Each adult counts once, even with several children or grips.
- **Cleaning a co-parent now** follows the cell's owner paying for an actual wash on that same partner this tick.
- **Parents gripping each other now** starts at a living child. Choose **Watch parents** to follow their grip together. Select either parent or a sibling on the family card to follow that individual.

A portrait uses current anatomy. Parents are identified by the child's seed and pollen records. A pair that switched roles has separate labels for each direction. The sprouting date comes from the child's absolute age. Selecting a child can reveal the date of seed formation. **Parents attached at pollination** answers a separate question. For instance, #5058's seed formed at 11,887, the oldest remaining parental grip began at 11,958 and the child sprouted at 12,053.

The duration beside Watch parents measures the longest currently intact physical grip. Changing which cells hold on can extend an encounter beyond any one grip. A reunion note needs evidence of a previous encounter and a complete gap in attachment. A missing note leaves earlier history unknown. On release the family leaves the live finder. A recent wash or associated bite can keep the card available briefly for inspection.

## Do parents seek one another?

These are exploratory counts from two independently seeded 12× Archipelagos. We took all living children with both parents alive at tick 12,000 and counted each pair once. Of 178 pairs in 1330 and 205 in 1331, ten and five respectively were already attached. We set those aside and followed the rest through 15,000. A child alive at the opening might have died by the time the adults met. Adults without a shared living child can still have had a child earlier.

| Seed | Contacts between | Distinct pairs touching | Gripped | Passed energy | Washed |
| --- | --- | ---: | ---: | ---: | ---: |
| 1330 | Co-parents | 43 | 13 | 7 | 2 |
| 1330 | The same 82 adults and other residents | 329 | 99 | 50 | 6 |
| 1331 | Co-parents | 41 | 10 | 3 | 0 |
| 1331 | The same 77 adults and other residents | 451 | 82 | 38 | 7 |

We also averaged each adult's rates separately so frequent contacts had less weight. Among the 78 adults in 1330 with both kinds of contact, 31.4% of co-parent contacts and 29.4% of other contacts led to a grip. For 73 comparable adults in 1331 the rates were 25.3% and 25.5%. Dropping one individual could change the sign of the difference in both worlds.

Did co-parents have more opportunity to touch? We compared each parent to one other possible partner of the same focal animal. We matched the recorded close relationship, ancestry overlap, prior grip record and whether both were in the same region. The candidate needed between half and twice as many cells, and the ratio of the two initial surface gaps, each increased by one world unit, had to fall between 1/1.1 and 1.1. With equal weight per adult, co-parents touched more often in both samples (15.0% versus 11.7% in 1330 and 13.1% versus 9.0% in 1331). Prior history is incomplete. Nearby relatives may share habitat, movement and reproductive success. These comparisons give no clear evidence of partner recognition. Both washes ran one way and occurred in a single world.

## Does simultaneous exchange help both adults?

A separate [prospective sample](WASH-AND-FLOW.md) selected the first eligible pair in each world to pass energy in both directions on one tick. We restored the last state before their first observed collision and ran 6,000 ticks in each condition. The trials began at 12,005 for #3898 and #4102 in 1330 and 12,903 for #3844 and #4586 in 1331. Each change applied through every later encounter. Collisions and strikes stayed active.

| Seed | Change | Ticks alive in ID order | Children admitted | Living at cutoff | Had children of their own |
| --- | --- | ---: | ---: | ---: | ---: |
| 1330 | Intact | 1,015 / 4,547 | 3 | 0 | 2 |
| 1330 | Close their pores to each other | 1,527 / 4,547 | 4 | 1 | 1 |
| 1330 | Close another pair's pores | 956 / 4,547 | 6 | 4 | 2 |
| 1330 | Prevent their grip | 4,056 / 4,547 | 3 | 2 | 2 |
| 1331 | Intact | 2,765 / 5,948 | 2 | 2 | 0 |
| 1331 | Close their pores to each other | 2,765 / ≥6,000 | 4 | 1 | 0 |
| 1331 | Close another pair's pores | 2,765 / 5,948 | 2 | 1 | 1 |
| 1331 | Prevent their grip | 2,765 / 3,278 | 5 | 2 | 3 |

Children of either adult enter once when a birth or sprout succeeds. Earlier children are excluded. An unsprouted seed may still establish later. Later arrivals have less time to reproduce. In 1331, #4586 already had a fertilized seed pending before contact. It remained pending at the cutoff in all three arms that allowed attachment.

Preventing the grip prolonged #3898's survival and shortened #4586's. Suppressing exchange elsewhere (#2973 with #4369, or #3788 with #3813) also changed the focal offspring counts. Those comparison pairs moved different amounts of energy and lived in different circumstances. The changes show how readily worlds diverge. Two examples cannot establish a general advantage to exchanging energy, or isolate the effect of one tick of exchange.

## Reproduce the observations

Use [the large-world commands](WASH-AND-FLOW.md) with rules 158. Repeat the first three commands for 1331 using fresh directories. The census now retains the complete opening roster and reports the co-parent counts even when some parents never meet.

```sh
node scripts/clasp-evolution.mjs artifacts/islands1330 12 1330 18000 3000 --rules=158
node scripts/grip-census.mjs artifacts/islands1330/tick-12000.ngz 3000 artifacts/window1330 artifacts/islands1330/tick-15000.ngz
node scripts/grip-controls.mjs artifacts/window1330 6000 900 artifacts/outcomes1330 --opposing
node scripts/record-basin.mjs --resume artifacts/islands1330/tick-12000.ngz \
  --camera follow --follow 4059 --partner 3675 --family-child 4596 --span 64 \
  --ticks-per-frame 1 --seconds 8 --fps 12 --width 1152 --height 864 \
  --out artifacts/reunion.mp4 --metadata artifacts/reunion.json
```

The second camera requires a living child of the named parents at load. It follows that individual through the same simulation and reports death without switching subjects. All 96 original sample records, including both parents' exchanges and wounds, matched the same build with the second camera off.

We compared 96,783 finder decisions on 32,261 organism records from 20 frames to independent solver observations, including 241 detailed inspections. Ten additional out-of-order reopens and a live Chrome run through the release also passed. A 113-tick rerun of all four exchange conditions matched every measured link in the same part of the long trial.

In four 12× single-worker viewer trials under concurrent load, the previous, current, current and previous builds ran at 8.18, 8.77, 8.60 and 8.66 ticks/s. The ranges overlap. A separate 8× run with three helpers and WebGPU gave 19.08 ticks/s and 60 displayed frames/s. This measures a different world and cannot establish the gain from parallel execution.
