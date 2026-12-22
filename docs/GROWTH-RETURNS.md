# When can an earlier instruction build again?

In new worlds, go to **Ecosystem → Find an organism → Development → Final site points to an earlier site**. Select a match to open its program. The highlighted step has the next turn. An arrow back points to the site the program will revisit. A match identifies an inherited possibility. Some animals never get there.

![At tick 9,000, animal 3601 is partway through a 74-try visit without enough energy to roll](images/growth-return.jpg)

## How the return works

Previously, a growth instruction at the end of the program kept getting another turn. In two 12× Archipelagos under rules 163, 103 animals alive at tick 18,000 had a single pass through earlier growth instructions followed by a repeating final one. They made 122 earlier attempts and 202,237 final attempts. The earlier sites made zero purchases. The final ones made 239. Other programs could already have explicit jumps, waits and longer visits.

In rules 165 a final growth instruction can inherit the name of an earlier one. It still gets a full visit. It returns after its first paid build or when it uses up that visit's existing allowance. The next site waits its turn. Low energy, a missed roll or blocked placement still spends a try. Maturation, cooldown, the cell limit and waiting for the stroke's starting age hold the cursor without spending a try. Repeating sites share the same growth opportunities that the last site once had to itself.

There is no return in the starting population. The mutation uses its own birth draw. At the standard 80% mutation setting a surviving, named final site has a 9.6% chance to try a different destination. It can choose among other unique named sites in the consecutive run of growth instructions immediately before it. If it already carries a return, dropping the preference is also an option. If there is no alternative, nothing changes. Newly inserted, unnamed sites cannot acquire a new destination during this step. A duplicate can carry its source's existing preference.

The address stays attached to its instruction through copying and pollination. Inserting a growth instruction between the two adds it to the repeated sequence. Removing the destination, making it ambiguous, interrupting the run with another kind of instruction or moving the returning site away from the end silences the preference. A silent preference can survive. Old worlds continue to use their existing rules. Saves preserve a partially spent visit, including a visit at the last site.

## One decision, two lives

![The same draw and support pair build a mouth on the left and a fang on the right](images/growth-decision.jpg)

I restored 12× Archipelago 1337 at tick 15,000 under rules 163. I selected #6020 after seeing it change tissue in a group experiment. In this separate test I replaced only its scheduled instruction at 15,003. No genes were edited. Each replay continued through 18,000 with the whole world active. The ordinary replay and a timing control that revisited the site one tick earlier both matched the exact original final world.

At 15,003 the animal was 1,452 ticks old with 72.36% reserves. A draw of 0.001284 fell below both probabilities. Site 2 built a mouth for 13.72 energy. When site 1 took that turn instead, the same supports held a fang costing 29.62. Both cells matured at 15,054.

| Outcome through tick 18,000 | Site 2, ordinary | Site 1 for one turn |
| --- | ---: | ---: |
| Intake by this cell | 82.21 plankton + 90.08 remains | 0.76 from seeds |
| Purchases by this animal after the fork | 9 | 3 |
| Adult at the endpoint | Alive, 24 cells | Died at 16,273 |
| Children conceived afterwards and born | 2 | 3 |
| Of these, living at the endpoint | 1 | 3 |
| Of these, already parents | 0 | 0 |

In the fang replay, #6020 released pollen at 15,875, fertilization occurred at 15,876 and #8057 sprouted at 17,219, after the donor died. Another seed had been fertilized at 14,779. Its child #7047 emerged in the fang replay and reproduced. I excluded that earlier conception from both offspring rows.

The same #6020 fang took in 127.21 energy when the whole cohort's programs were changed, including 80.29 from prey. It took none from prey in the single-decision test. Both the subsequent program and the surrounding animals could differ between these interventions. Neither result is a general estimate of what a fang is worth.

## Who pays for the extra turns?

I enrolled residents at 15,000 before stepping either restored world. Each had two adjacent final growth sites, a one-try earlier site, unique names, no jumps or halts and no partly spent visit in that pair. Of the 75 enrolled, 73 had passed the earlier site. I kept all 75 in the comparison, including those who died. The treatment changed only these residents' interpreter choices. Their offspring received the ordinary genomes.

The **block** gives the earlier site up to 512 consecutive tries after the first terminal call. **Spaced** alternates those opportunities with the final site. Both end on the first earlier purchase or exhaustion of the extra tries. **Repeated** keeps alternating indefinitely. These trials compare timing and displacement. The inherited rule also lets the final visit keep its own allowance.

| Seed and treatment | Earlier / final purchases | Mature new cells still present | Residents alive | New children | Parents with a reproducing child |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1336 ordinary | 0 / 31 | 35 | 17 of 37 | 18 | 6 |
| 1336 block | 4 / 25 | 34 | 15 of 37 | 18 | 3 |
| 1336 spaced | 6 / 22 | 32 | 16 of 37 | 27 | 5 |
| 1336 repeated | 16 / 10 | 29 | 15 of 37 | 30 | 6 |
| 1337 ordinary | 0 / 80 | 59 | 10 of 38 | 24 | 6 |
| 1337 block | 16 / 56 | 44 | 9 of 38 | 23 | 4 |
| 1337 spaced | 10 / 48 | 45 | 12 of 38 | 26 | 9 |
| 1337 repeated | 19 / 43 | 49 | 11 of 38 | 31 | 5 |

Cells are from the two observed sites only. New children count unique admissions from later direct births, fertilizations and pollen releases. A child may link to two enrolled parents. Young animals and dormant seeds remain at the cutoff. In 1337, 22 residents shared the same pair of site names. They accounted for 58 of the 59 surviving mature cells in the ordinary run. These worlds give two histories with shared neighborhoods, ancestry and opportunities. They provide little evidence about long-term selection.

## Four new archipelagos

I ran four 12× worlds from tick zero to 18,000 with adaptive rhythms, WebGPU and three helper workers per replay. The counter follows the **first actual redirect** in each lifetime. I count only payments on a later tick at the named destination. A purchase during the initial pass does not qualify. Animals that died before a census still count in the event log.

| Seed | Animals that returned | Later builders at the destination | Their destination purchases | Built there again | Living at 18,000 | Living with active route | Cells from both ends still present |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1336 | 15 | 1 | 1 | 0 | 2,831 | 9 | 0 |
| 1337 | 10 | 2 | 3 | 1 | 2,267 | 5 | 1 |
| 1338 | 45 | 16 | 41 | 9 | 2,519 | 20 | 2 |
| 1339 | 60 | 21 | 36 | 9 | 1,211 | 35 | 4 |

The last column only requires material at both ends. Both can build on a first pass. The event counts are better evidence of an actual return. In 1339, 53 of the 56 carriers of an active route sampled at 3,000-tick intervals inherited an existing address. Relatives can dominate the totals. Persistence over 18,000 ticks leaves the long-term advantage of larger bodies unresolved.

In 1337, #3638 bought an emitter and attractor in a replay using the previous interpreter. At tick 9,370 its draw of 0.001278 passed the final site's 0.001696 chance. The new interpreter visited the earlier site at the same energy level with the same draw, missing its 0.001192 chance. Restoring only #3638's old route reproduced the earlier purchase log and 600 ticks of sampled population totals. This comparison checks the interpretation of the draw. I did not compare every state byte of these two interventions.

## A growth program carried by pollen

![Numbered rows separate the three living builds in Site 1 at tick 15,000](images/growth-builds.jpg)

In 1339, #2228 grew a mouth that collected 40.56 units from plankton and 18.10 from remains. It added an emitter, then three functioning jets. It had already released the pollen that later contributed its program to #3078. The offspring received a different frame from #1694 and had 18 tries on the earlier site, up from one in #2228.

| Tick | Body of #3078 |
| ---: | --- |
| 9,883 | Germinated with 14 cells |
| 10,876 | Site 1 paid for a thorn and an emitter |
| 10,985 | Site 1 paid for a chloroplast and two eyes |
| 11,258 | Site 1 paid for a fang and a repulsor |
| 13,229 | Site 2 paid for another fang |
| 15,000 | All 22 cells were present. Four offspring had entered the world. |
| 18,000 | Only the last fang remained. |

By tick 12,000, the new chloroplast had collected 244.03 units of light energy. The first eye saw a target on 889 ticks and the second on 930. These include immature ticks. The first pollen contribution to a child preceded all four purchases. #3389, born directly at 11,279, later built a swimmer and an eye and had three offspring by 15,000. Another child, #3864, made 378 redirects through tick 18,000 without paying for a build.

The cards now show living tissues by build. The number beside a group is the payment number **within that site**. Track opens the full list. An absent group can mean that cells were lost or never completed. I checked five sample times in the detached viewer. A separate film of #3078 used the ordinary renderer and three consecutive 3,000-tick replays. Each matched its entire decompressed reference save at the next checkpoint.

In 1338, #1845 grew two repulsors and two eyes for 72.28 units. It never had another funded attempt and died at tick 5,944. Through 6,000, I found no child or dormant seed linked to it. Pollen can still arrive later.

## Two archive boundary cases

In 1338 a new fang on #1711 touched its own tissue at tick 3,300 before the first feeding reset. The pass opened an empty receipt and left the foreign contact sensor unset. Loading now accepts exactly this state on a newly attached fang under rules that permit self-contact. It preserves the zero receipt without inventing food or external contact.

At age 360, #1950 paid 4.728917488192565 units for a spring. The path recorded the final balance while the first meals chart had already sampled it. The two charts now settle together. For older files under rules 161–165 the reader can reconcile a discrepancy if a surviving support of the right length explains the exact debit at a possible body size within the growth budget. It cannot recover a purchase whose only physical evidence is gone. All other checks still apply. Resuming the untouched 3,300 file and the earlier 3,000 file produced identical uncompressed saves at 3,600 and 3,900. Reopening the original 3,600 and 3,900 files also yielded those exact bytes.

## Reproduction

Run the pilot once per seed with a fresh output directory. The detailed observer requires a matching final checkpoint and fails if any uncompressed byte differs. It tracks admitted offspring and seed and pollen contributions separately. Offspring already present at the starting tick may appear again across windows. Deduplicate by ID and use the contribution tick when judging what preceded a birth.

```sh
W=artifacts/return-1339
node scripts/clasp-evolution.mjs "$W" 12 1339 18000 3000 --rules=165 > "$W.log"
node scripts/return-sites.mjs --limit=35 "$W"/tick-*.ngz > "$W-census.json"
node scripts/visits/return-work.mjs "$W/tick-9000.ngz" "$W/tick-12000.ngz" "$W-work.json"
node scripts/visits/verify-work.mjs "$W-work.json" "$W.log"
node scripts/build-review.mjs --webgpu --out "$W.ngv" "$W"/tick-{6000,9000,12000,15000,18000}.ngz
```

For the earlier timing experiment, use the rules 163 saves from [the rate study](GROWTH-RATES.md). Repeat for both seeds with a new directory for each. The single change to #6020 applies to seed 1337.

```sh
D=artifacts/choices-1337
W=artifacts/grips395/pilot-1337
mkdir "$D"
node scripts/visits/replay-visits.mjs "$W/tick-15000.ngz" 3000 ordinary "$D/ordinary.json" "$W/tick-18000.ngz"
for treatment in burst spaced return
do
  node scripts/visits/replay-visits.mjs "$W/tick-15000.ngz" 3000 "$treatment" "$D/$treatment.json" "$D/ordinary.json"
done
node scripts/visits/replay-visits.mjs "$W/tick-15000.ngz" 3000 once "$D/once.json" "$D/ordinary.json" 512 6020 15003
node scripts/visits/visit-report.mjs artifacts/choices-1336 artifacts/choices-1337
```

The growth observer keeps object identities inside a run. The separate scavenging observer only knows the origin of fragments shed since its own start, which is recorded in `debris.trackedAfter`. Fragments already drifting at restore can still be eaten.
