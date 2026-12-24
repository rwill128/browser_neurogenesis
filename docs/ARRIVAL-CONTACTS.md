# Where does a hunt break down after a crossing?

The most common failure was getting a fang close enough to another animal’s cells. Of 23 visits with a collision or grip while the traveler had a feeding fang, **20 ended without a single foreign cell coming within the fang’s maximum reach**. All 20 involved a single fang on a larger body. None of those travelers had previously taken energy from live prey.

The four travelers with prior prey income had very different experiences. One found no new neighbor. One struck a link. One fed on a resident just before crossing the boundary, then repeatedly failed to penetrate its coating. One fed only on its own grandchild after arrival.

![Two strikes against the same animal, followed by another pair whose cells touch away from the projecting tooth](arrival-contacts.svg)

The drawings show two animals at a time, using recorded cell positions, radii, joints and projected fang tips at the end of the indicated tick. The first two figures give intake on that tick. The third covers the entire stay. The scales differ. Colors identify the two animals and the traveler's fangs. Coating thickness comes from the strike records and is omitted from the drawings.

## The 84 arrivals

These are the original [island survey](ISLAND-HUNTS.md) crossings between large feeding grounds in 4× Tidelands. World 1321 contributed 21 visits and world 1322 contributed 63. World 1323 had no deep crossings to another bank. Each visit starts when the traveler's center reaches the destination and ends at first exit, death or tick 36,000. Count interactions strictly after the arrival tick, even when a tooth reaches ahead of the center.

| Observation during a visit | Visits | Distinct animals |
| --- | ---: | ---: |
| Completed a deep crossing | 84 | 75 |
| Had a feeding fang for at least one subsequent tick | 39 | 31 |
| Another animal came within 52 units of a cell while armed | 35 | 29 |
| Collided or gripped while armed | 23 | 21 |
| A foreign cell entered a fang’s maximum reach | 3 | 3 |
| A projected fang touched a foreign cell | 2 | 2 |
| Drew energy from a foreign cell | 1 | 1 |

At the arrival tick 41 visits had a true fang. Two visits lasted only that tick. The other 39 included 43,355 ticks with fangs present. On 19 of the 23 visits with physical contact while armed, the traveler contacted an animal already on that bank the tick before arrival. The remaining contacts included other travelers and animals born later. Proximity alone says nothing about perception or pursuit.

The same pattern holds for longer stays. In 20 visits with at least 600 ticks of fang tissue, 14 involved a collision or grip while armed. Only two came within maximum fang reach and one yielded any energy.

All 20 out-of-reach visits came from 18 animals in seed 1322. Fourteen of those 18 were #1258 or one of its descendants through either parent. The count describes the ecology of this particular channel. Repeated visits and related animals make poor independent tests of a universal constraint.

## Four travelers that had already eaten prey

**#1072 in seed 1321 ran out of opportunities.** During an earlier return home it had 17 cells and drew 55.8 energy from resident #1188. It later reached a different bank with just two cells and 43.5 energy. Its one remaining fang projected for 94 ticks. At tick 22,013 it lost its support and only the fang cell remained. The only nearby animal was #1500, which it had already bitten at sea. Their closest cell surfaces were 9.08 units apart. For its last 1,157 ticks nothing came within 52 units.

**#1119 in seed 1322 made sustained contact without reaching a cell.** It drew 197.4 energy from #750 during transit. On the destination bank it collided with or gripped #1600 for 1,151 distinct ticks. It still had a fang on 613 of those ticks. In 327 ticks during the stay a cell was within the maximum radius of an active projecting fang, yet the actual tip never intersected a cell. A strike reached a connecting link at tick 17,461. Those strikes can damage a body and yield no food. The traveler lost its last fang during the stay.

**#912 in seed 1322 fed at the edge.** This fourth case first took prey after entering deep water. It drew 40.49 energy from #840 at ticks 15,125–15,134. The attacking fang and victim were already on bank 1. The traveler's center entered at 15,156. The survey counted the meal in transit. After entry, seven of 26 fang contacts with #840 lacked usable mechanical work. The other 19 wore the coating and none penetrated. The same strikes would have drawn a combined 8.95 energy against exposed tissue, evaluating each strike in isolation. The traveler also touched #1111 without landing a fang. It left at 15,269 and never reproduced.

**#2675 in seed 1322 repeatedly touched a local animal.** It collided with resident #2706 on 1,426 ticks. A cell was within maximum reach of an active projecting fang on 1,007 ticks, but the actual tip never reached one. Its encounters with its grandchild #3227 included 233 strikes against links, 45 fang contacts with cells and 44 payments totaling 25.68 energy. It also gained 3,762 energy from light during the stay.

## What the replay measures

- Each tick the collision solver reports swept cell and joint contacts. Active grips count independently. The union counts each pair at most once per tick. A projecting tooth can also reach across a gap. The recorder checks for both kinds of interaction separately.
- Just before the fang pass, measure the closest gap between living cell surfaces across periodic boundaries. A 52-unit buffer is a common distance for comparison. Actual eyes, occlusion and controller decisions are separate questions.
- Exclude thorns, detached parts and self contacts from feeding. The generous maximum search radius is 2.2 times fang radius plus the other cell's radius. Check whether the socket is active and projects, then use the actual oriented rounded tip against each disk in isolation. That last test ignores intervening surfaces. A miss can reflect angle, support or insufficient extension. It cannot identify which genetic change would help.
- The original solver reports withheld bites, link and filter strikes, cell contacts, positive work, armor, embedded pulls and payments. No foreign strike was withheld by kin recognition during these stays. Of 71 fang contacts with cells, eight did no usable work, 19 were blocked and 44 paid. Every block was against #840 and every payment was from #3227. Repeated strikes against one opponent are a single encounter for many ecological purposes.
- The bare-tissue estimate holds instantaneous motion, available energy, local reserves and receiver capacity fixed. Removing armor for the entire stay could change every later contact. No simulation rules or live worlds were changed.
- Six replays from the opening worlds and 12,000- and 24,000-tick saves covered 109,397 post-arrival animal-ticks. All 2,861 original samples during these visits agreed on position, cell count, reserves and cumulative food, prey and sunlight to within 0.00001. The event totals also reconcile by victim. The separate pose recording matched all 1,121 checks. Several parallel replay attempts diverged and were discarded. The original survey sampled every change of tile, deep status or prey intake and at least every 60 ticks. Sub-tick poses cannot be independently checked against those logs.

A useful next test would measure the distance from the gripping surface to the nearest usable fang during contact. Compare the same bodies under small inherited changes to joint orientation and local bending, tracking both successful transfers and injuries to their own limbs. The observations give little reason to change the energy value of every bite.

## Reproduce from the original survey directories

Use the [survey setup](ISLAND-HUNTS.md#repeating-the-observations). The commands below write to new directories. Each replay fails on a missing tick, hardware fallback, census mismatch or mismatch with the tracked animal samples. Keep only complete matching runs. IDs and event times below are specific to the recorded worlds.

```sh
set -e
p=artifacts/arrival-contacts
mkdir -p "$p"
for seed in 1321 1322; do
  run="artifacts/island-hunts/$seed"
  for tick in 0 12000 24000; do
    node scripts/replay-arrival-contacts.mjs "$run" "$p/$seed-$tick" "$tick" "$((tick+12000))"
  done
  node scripts/report-arrival-contacts.mjs "$run" "$p/$seed-0" "$p/$seed-12000" "$p/$seed-24000" > "$p/$seed.json"
done
node scripts/replay-island-hunt.mjs artifacts/island-hunts/1322 "$p/landfall.gz" 12000 18754 912 840 1111 1119 1600
node scripts/draw-arrival-contacts.mjs "$p/landfall.gz" > "$p/arrival-contacts.svg"
node --test node-harness/tests/{arrivalContacts,islandHunts,fangPass,toothLoad,kinRecognition}.test.mjs
```

Each report contains all visits, visits with fangs, those with 600 or more armed ticks, prior prey eaters, boundary transfers and earlier returns by the same travelers. Within each visit, `ticks` counts distinct ticks and `counts` counts events or sums quantities. `pairs` separates the other animals and flags prior presence before arrival, previous victims and descendants. `poses` records changes in tick, fang count, active count, projecting count and cell count.
