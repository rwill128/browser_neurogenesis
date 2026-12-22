# What did a parent and child get from cleaning each other?

![Two attached bodies. The record names #4689 as #4337’s child and shows which cell paid each way.](images/parent-and-child.jpg)

Use **Find an organism → Living grips → Parent and child washed each other**. Open **Organism → Living grips → Cleaning partners** and choose **Follow both**. Either a seed parent or a pollen parent can match. The animals must both be alive. The animal in the finder has a record of paying and receiving a wash with that same relative. Its partner might have cleaned four others since then and lost the older entry. The number of matches counts individual record holders. In the scene above, 13 matches represented seven living pairs.

Cleaning is a property of a cell's surface. While two bodies grip, a cell can spend energy removing dye, toxin, venom or mucus from the cell it touches. It has no access to the partner's identity or pedigree. A separate pair of pores can transfer energy. A grip still exerts force if neither service takes place. [See an inactive mouth start eating again](SURFACE-CHEMISTRY.md) or [a fang restore a jet](WASH-PARTNERS.md).

## Four connections between the same animals

In Archipelago 1339 at 12×, #4337 gave birth to #4689 at tick 15,830. Their first grip was 349 ticks later. We recorded each cell link in a separate continuation, then compared the 329 links visible across 365 movie frames to that record. All matched. The recorded movie covers ticks 16,178–17,998 at five ticks per frame. The numerical replay covers every tick through 18,000.

| Ticks | Cells in contact | What happened |
| --- | --- | --- |
| 16,179–16,200 | Parent swimmer and child attractor | 0.141 energy flowed to the parent. Neither cell cleaned. |
| 16,309–16,541 | Two chloroplasts | The animals stayed connected for 233 ticks without a payment. |
| 16,746–18,000 | Parent chloroplast and child attractor | The child paid 3.684 energy for 99 washes of the parent. |
| 17,493–17,631 | Parent swimmer and child chloroplast | This second simultaneous connection allowed the parent to pay 0.219 energy for six washes of the child. |

The pair spent 1,510 distinct ticks attached. Counting every connected cell pair gives 1,649. Both directions of washing removed dye, at different places and times. There was no attack between the two animals during the observation.

## The cost of carrying a full store

We started each run at 16,178 with all the other creatures, currents and resources intact. We changed only the named pair. The ordinary replay produced the same uncompressed world at 18,000 as the independent uninterrupted run.

The closest comparison disabled cleaning alone. The same cells touched in the same order and at the same times. With cleaning, the parent harvested 51.46 more energy from light. Another 49.64 overflowed its storage. Only 1.82 extra made it past that limit. The parent finished at the same reserve in both copies. The child kept 4.78 more light energy after overflow and finished with 1.20 more in reserve. These are whole-body differences. Other activity and contacts also use reserves.

| What this pair could do | Cell links summed over ticks | Closing reserves, parent / child | New children, parent / child | Of those, how many reproduced |
| --- | ---: | ---: | ---: | ---: |
| All actions | 1,649 | 1,300 / 783 | 2 / 5 | 0 / 2 |
| Grip and exchange energy | 1,649 | 1,300 / 781 | 2 / 5 | 0 / 2 |
| Grip and wash | 1,510 | 1,066 / 701 | 3 / 5 | 0 / 2 |
| Grip alone | 1,510 | 1,027 / 900 | 3 / 4 | 0 / 2 |
| No mutual grip | 0 | 530 / 500 | 2 / 5 | 0 / 1 |

Both animals survived in all five runs. The child had two offspring that reproduced in the ordinary run. Their seeds were fertilized at 16,354 and 16,704, before the first wash at 16,746. None of the children formed after 16,746 in any arm reproduced by 18,000. They had less time to do so. Some arms still had dormant seeds. When we closed only the pores, the fourth connection disappeared even though the total time attached was unchanged. Later differences include changes in movement and subsequent encounters. This one family does not establish a reproductive advantage for washing or attaching.

## How much of the pattern is family?

At 18,000, 81 pairs had a two-way record on at least one surviving animal. Seven pairs were parent and child. Two more shared a parent. Those nine all descend through #1913. In a comparison restricted to living pairs from the same basin, with similar attached time, dates of first and last grip, number of 600-tick periods together and presence in the recent contact list, five of 59 matched two-way cases were close relatives (8.5%). The mean across their one-direction comparison groups was 8.2%. The comparison reuses individuals. It cannot establish kin preference.

A second pass recorded payments for the entire history, including animals that died or lost their records. Of 5,379 distinct pairs that gripped, 4,633 never washed, 632 washed in one direction and 114 washed in both. Of the 114, 58 had at least one occasion when the same cells washed each other simultaneously. Sixteen pairs were parent and child and three more shared a parent. The observer reproduced every 3,000-tick save through 18,000 byte for byte. Contact duration and the availability of two cleaning surfaces matter for interpreting those raw counts.

Matching on the complete histories gave a different estimate. For each two-way case we averaged all one-way pairs with half to twice the attached ticks and first and last grips within 600 ticks. Of 107 matched cases, 17 were close relatives (15.9%) against 10.9% in their comparisons. Requiring similar time with cleaning surfaces on both ends of a link gave 11 of 83 (13.3%) against 8.3%. A pair with no such link can still wash in both directions using different cells.

Eighteen of the 19 close two-way pairs descended entirely from #1055. Excluding that ancestry from cases and comparisons left just one close pair among 51 cases (2.0%) against 7.9% among comparisons. This check was chosen after seeing the family. The pattern depends heavily on one local population. Neither the matching nor the exclusion makes the contacts independent.

To give young animals equal time, we also examined the 39 pairs whose second direction appeared at least 3,000 ticks before the end. During the next 1,500 ticks, either member could contribute a child by any route. We counted each child once and excluded seeds already formed at the second wash direction. The 39 pairs contributed 61 distinct children. Of those, 30 had a child of their own within 1,500 ticks of birth. This measures reproduction after contact. A parent can also reproduce with someone else, and the observations alone cannot say what would have happened without washing.

## Reproduce the comparison

Run with Chrome, WebGPU, three simulation workers and fresh directories. The first command can continue through 30,000 to check later generations. In the log, each block's first region for an animal is its last settled region before the first grip of that block. In the original pilot, these region fields were missing. The regional comparison above used the endpoint roster.

```sh
base=artifacts/family-1339
node scripts/clasp-evolution.mjs "$base" 12 1339 18000 3000 --rules=166 --history > "$base.log"
node scripts/wash-history.mjs "$base.log" --through 18000 --exclude 1055
node scripts/clasp-evolution.mjs "$base-before" 12 1339 16178 16178 "$base/tick-15000.ngz" --rules=166 > "$base-before.log"
save="$base-before/tick-16178.ngz"
node scripts/record-basin.mjs --resume "$save" --camera follow --follow 4337 --partner 4689 --start 0 --span 118 --fps 20 --seconds 18.25 --ticks-per-frame 5 --width 1232 --height 876 --out "$base.mp4" --metadata "$base.json"
node scripts/wash-family.mjs "$save" "$base/tick-18000.ngz" 4337 4689 1822 "$base-controls" "$base.json" > "$base-report.json"
```

The four altered continuations produce observations only. Use `node scripts/wash-family.mjs --report "$base-controls" "$base.json"` to verify the film and rebuild the comparison from the five trial files.
