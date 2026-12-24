# Can a predator cross deep water and raise offspring on another island?

One animal completed the sequence in three 4× Tidelands worlds. It had one child on the far bank, fed on its own grandchild and then had another child. The two animals that had earned most of their energy from prey when they entered deep water both died offshore.

Each world ran from tick 0 to 36,000 with adaptive rhythms, rules 199, Chrome hardware WebGPU and three additional workers. All three started with 176 animals. No interventions, restocking or rules changes were made. Of 10,167 animals, 599 took some energy from live prey during the observation period.

| World seed | Animals observed | Alive at end | Ate live prey | Deep trips | Reached another bank | Arrivals with local offspring | Ate prey there then reproduced |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1321 | 2,776 | 421 | 259 | 738 | 21 | 2 | 0 |
| 1322 | 4,326 | 684 | 176 | 636 | 63 | 14 | 1 |
| 1323 | 3,065 | 786 | 164 | 907 | 0 | 0 | 0 |
| Total | 10,167 | 1,891 | 599 | 2,281 | 84 | 16 | 1 |

The 84 crossings came from 75 animals. Requiring at least 30 consecutive ticks on the source, in deep water and on the destination leaves 61 crossings, including the one success. The three worlds varied considerably. Trips by relatives and repeat travelers are correlated.

## What happened to animals that had already eaten live prey?

Before leaving their feeding ground, 101 animals had taken at least one meal from a living victim. They made 115 deep trips. On 76 trips they died before reaching a major bank, on 31 they returned home, on two they reached a different bank and six were still offshore at the cutoff.

Counting prey taken en route up to and including the first deep tick raises the count to 127 trips by 112 animals. Only twice did live prey exceed the sum of light and loose food at deep entry. Both animals died offshore. One of them, #1054 in seed 1321, took about 250 more energy from prey while offshore and lasted another 2,516 ticks.

| Seed and traveler | Last source exit | Reached another bank | Longest deep interval | Cells at deep entry → arrival | Reserves at deep entry → arrival |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1321 #1072 | 19,440 | 21,918 | 2,317 | 17 → 2 | 971 → 44 |
| 1322 #1119 | 13,791 | 16,943 | 2,470 | 13 → 13 | 994 → 426 |
| 1322 #2675 | 27,154 | 27,904 | 673 | 16 → 16 | 648 → 349 |

Animal #1072 fed on two victims during the deep stretch. It took no more prey after arrival and ran out of energy at 23,215. Animal #1119 took its first prey after departure, before reaching deep water. It survived to 18,755. Neither had offspring on the destination bank.

## The family on bank 1

In seed 1322, #2675 was a tenth-generation omnivore. It took 31.2 energy from #2650 on bank 2. It crossed with five fangs, five mouths and six photosynthetic cells. It had no jet or swimmer cells. A replay shows a physical grip between #2675 and #2753 on 432 of the 750 ticks from departure to arrival. The traveler took 14.0 energy from #2753 along the way. The other animal ran out of energy at tick 27,919. The record alone cannot establish why they moved together or whether the bites caused the death.

| Tick | Event |
| ---: | --- |
| 26,604 | #2675 had a child, #2856, before leaving. |
| 27,904 | #2675 reached bank 1 with all 16 cells. |
| 28,934 | #2856 had a child, #3227, just outside the bank. |
| 29,314 | #2675 had its first child on bank 1, #3284. |
| 29,908–29,959 | #2675 drew 25.7 energy from #3227 on bank 1. Both animals survived this encounter. |
| 30,509 | #2675 had another child on bank 1, #3482. |
| 31,701 | #2675 died of old age. |
| 32,432–32,454 | #3482 drew 28.4 energy from the same victim, #3227. |
| 36,000 | Eight of #2675’s 15 descendants were alive, five on bank 1. |

At the last sample before death, #2675 had taken 71 energy from prey, 128 from food and 5,320 from light. Prey supplied 1.3% of that total. The timing tells us which event came first. It cannot tell us whether the animal needed a bite to reproduce.

Animal #3482 had three children and took energy from four victims by the cutoff. Two of its children also took prey. For #3902, prey supplied 13.1% of measured intake from two victims outside #2675’s descendants. It had no offspring yet. Its sibling #4026 took 4.3 energy from #3584 and had #4311 on bank 1. The branch persisted, with considerable variation in diet.

## A different way to colonize a bank

In seed 1322, #193, its child #323 and siblings #295 and #333 stayed connected through a network of grips for every tick from the first departure at 5,417 through the last arrival at 6,592. None took live prey. On bank 1, #323 released pollen at 7,502. Animal #333 received it at 7,928. Their seed sprouted as #998 at 11,339, after both parents had died. That branch left five descendants, all dead by tick 36,000. Physical contact and reproduction are observable here. Cooperation and a survival advantage from gripping remain open questions.

## How the survey counts a crossing

- The main comparison uses the simulator’s [reference banks](../sim-server/public/observatory/referenceBanks.mjs). These are connected areas of at least 40,000 square world units on the opening nutrient and light map. The labels stay fixed while the habitat changes. Dry land and food-rich shallows can belong to the same bank.
- Track the center of each living animal every tick. Start a trip on leaving a bank. Require at least one tick outside major banks at 82% depth or greater, using the live bed. End at the first bank reached, death or the cutoff. A return to the original bank closes the trip. Offspring start their own histories at birth or germination.
- Count only positive energy transfers from living victims. Log both the attacker's center and the contact tile. The center has to be on the destination after arrival during the first uninterrupted stay. For #2675 the contact tile and victim were also on that bank. No traveler took energy from a new victim already present there the tick before arrival and then had local offspring.
- Direct offspring must be born on the destination. For seeds, require a local contribution by the traveler after arrival and germination there by the cutoff. Credit pollen at release and the seed parent at fertilization. Count a later birth only if the contribution occurs strictly after the first local prey transfer. Allowing later visits produced the same one success.
- Counting smaller resource patches yields 136 crossings. Counting coastal zones within one nominal eye reach of land yields 191. Both give the same single success. Requiring passage from dry ground to different dry ground through deep water gives three crossings and zero successes. A shallow move by #1398 involved a meal and two births within one major feeding ground.

## Repeating the observations

Use Node, Chrome with hardware WebGPU and `playwright-core` available to the server. Choose new output directories. The recorder writes observation chunks every 1,500 ticks and complete saves every 12,000 ticks and at the end. Each chunk reconciles population totals and every prey transfer against world counters.

```sh
mkdir -p artifacts/island-hunts
for seed in 1321 1322 1323; do
  node scripts/survey-island-hunts.mjs "artifacts/island-hunts/$seed" "$seed" 4 36000 199
done
node scripts/report-island-hunts.mjs artifacts/island-hunts/132? > artifacts/island-hunts/survey.jsonl
node --test node-harness/tests/islandHunts.test.mjs
```

The report includes individual journeys and families under `geography.banks`, `patches`, `coasts` and `land`. Use `beforeDeparture` for prior feeding and `prior` for feeding by the first deep tick. `cross` counts deep trips to a different destination. The loose-food and light totals in family reports use the last recorded sample, at most 59 ticks before the last living tick.

Use IDs and times from the run being inspected. The following commands correspond to the recorded seed 1322 histories.

```sh
node scripts/replay-island-hunt.mjs artifacts/island-hunts/1322 artifacts/island-hunts/family.gz 24000 34500 2675 2856 3227 3284
node scripts/replay-island-hunt.mjs artifacts/island-hunts/1322 artifacts/island-hunts/encounter.gz 24000 31050 2675 2856 3227 3284 2753 2650 3482
node scripts/replay-island-hunt.mjs artifacts/island-hunts/1322 artifacts/island-hunts/group.gz 0 8100 193 323 295 333 551 560 624 625
```

The replay records physical grip links each tick and body meshes every 15 ticks plus events. It checks positions, cell counts, depth, reserves and intake against the original observations. One attempt diverged at tick 2,280 and was rejected. The retained recordings matched all 1,044 sampled states for the group, 630 for the family and 825 for the closer look at all three victims. The survey counts come directly from the original worlds.
